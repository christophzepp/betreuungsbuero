
(function(){
  'use strict';
  /* Fehlerbild 31.08.2026: Hier stand die Fassung '1.57.11' als eigene Zeichenkette - und von hier
     aus wanderte sie in state.version/state.appVersion, in jeden Eintrag des Fehlerprotokolls, in
     die Systemdiagnose und in den Supportbericht. Der Nutzer schickte also einen Bericht, der eine
     zwei Fassungen alte Programmversion nennt. Die Fassung hat genau eine Quelle: APP_VERSION im
     Kopf der Datei. */
  const APP_LABEL=(typeof APP_VERSION==='string'&&APP_VERSION)||'1.59.00',SCHEMA_VERSION=17,MAX_ERRORS=100;
  const p6={exportRunning:false,cancelRequested:false,startedAt:Date.now()};
  function ensure(){
    state.ui=state.ui||{};
    state.ui.systemErrors=Array.isArray(state.ui.systemErrors)?state.ui.systemErrors:[];
    state.ui.phase6MigrationLog=Array.isArray(state.ui.phase6MigrationLog)?state.ui.phase6MigrationLog:[];
    state.ui.phase6=state.ui.phase6||{};
  }
  function safeSave(){try{saveState()}catch(_e){}}
  function migrate(){
    ensure();const from=Number(state.dataSchemaVersion||state.schemaVersion||1),changes=[];
    state.ui.exportOptions=state.ui.exportOptions||{};
    Object.values(state.ui.exportOptions).forEach(o=>{
      if(!o||typeof o!=='object')return;
      const old=o.recipientType;
      if(old==='authority'||old==='choose')o.recipientType='export';
      if(old==='excel')o.recipientType='addressbook';
      if(old!==o.recipientType)changes.push(`Empfängerart ${old} → ${o.recipientType}`);
    });
    const hist=Array.isArray(state.ui.exportHistory)?state.ui.exportHistory:[];
    hist.forEach(e=>{
      if(!Array.isArray(e.confirmedChannels)){
        const one=e.confirmedChannel||e.channelConfirmed||'';e.confirmedChannels=one?[one]:[];
      }
      if(!Array.isArray(e.events))e.events=[];
    });
    state.version=APP_LABEL;state.appVersion=APP_LABEL;state.dataSchemaVersion=SCHEMA_VERSION;
    if(from<SCHEMA_VERSION||changes.length){state.ui.phase6MigrationLog.unshift({at:new Date().toISOString(),from,to:SCHEMA_VERSION,changes});state.ui.phase6MigrationLog=state.ui.phase6MigrationLog.slice(0,30)}
    safeSave();
  }
  function context(){return {document:typeof currentReport!=='undefined'?currentReport:'',url:location.href,browser:navigator.userAgent,appVersion:APP_LABEL,schemaVersion:SCHEMA_VERSION}}
  function logError(error,action='Anwendungsfehler',extra={}){
    ensure();const e=error instanceof Error?error:new Error(String(error||'Unbekannter Fehler'));
    const item={id:(crypto.randomUUID?crypto.randomUUID():'err-'+Date.now()),at:new Date().toISOString(),action,message:e.message||String(e),stack:e.stack||'',context:Object.assign(context(),extra)};
    state.ui.systemErrors.unshift(item);state.ui.systemErrors=state.ui.systemErrors.slice(0,MAX_ERRORS);safeSave();updateBadge();return item;
  }
  window.phase6LogError=logError;
  window.addEventListener('error',ev=>{if(ev?.error)logError(ev.error,'JavaScript-Laufzeitfehler',{file:ev.filename,line:ev.lineno,column:ev.colno})});
  window.addEventListener('unhandledrejection',ev=>logError(ev.reason||'Unbehandelte Promise-Ablehnung','Asynchroner Fehler'));
  function browserName(){const u=navigator.userAgent;if(/Edg\//.test(u))return'Edge';if(/Firefox\//.test(u))return'Firefox';if(/Chrome\//.test(u)&&!/Edg\//.test(u))return'Chrome';if(/Safari\//.test(u)&&!/Chrome\//.test(u))return'Safari';return navigator.userAgent}
  /* Dritte Spalte: WOFUER die Faehigkeit gebraucht wird. Ohne sie stand "Ordnerauswahl: nicht
     verfuegbar" als roter Punkt in jedem Safari-Fenster, obwohl im Online-Betrieb kein Mensch sie
     braucht - der Hinweis erschreckte, ohne etwas zu bedeuten. Vierter Eintrag: ob die Faehigkeit
     in der AKTUELLEN Betriebsart ueberhaupt zaehlt (sonst wird sie grau statt orange). */
  function supportRows(){
    const online=(window.__appMode==='online')&&!window.__adSnapshotId;
    const datei=!!window.__adSnapshotId;
    return [
      ['PDF-Bibliothek',typeof PDFLib!=='undefined','Alle PDF-Ausgaben',true],
      ['Excel-Bibliothek',typeof XLSX!=='undefined','Stammdaten- und Büroorganisations-Mappen',true],
      ['PDF-Vorschau',!!window.URL&&!!window.Blob,'Vorschau vor dem Versand',true],
      ['Zwischenablage',!!navigator.clipboard,'Supportbericht und Textbausteine kopieren',true],
      ['Lokaler Speicher',(()=>{try{localStorage.setItem('__p6','1');localStorage.removeItem('__p6');return true}catch(_){return false}})(),'Arbeitsstand und eigene Einstellungen',true],
      ['IndexedDB',!!window.indexedDB,'Zwischenablage großer Dateien (OCR, Anlagen)',true],
      ['Web Crypto',!!(window.crypto&&window.crypto.subtle),'Prüfsummen der Sicherungen, Kennwortschutz im Versand',true],
      ['WebSocket',typeof WebSocket!=='undefined','Echtzeit-Abgleich und Nutzerchat',online],
      ['Benachrichtigungen',typeof Notification!=='undefined','Hinweise bei neuen Nachrichten',online],
      ['Ordnerauswahl',!!window.showDirectoryPicker,'Ordner einlesen im Lokalbetrieb',!online||datei],
      ['Dateisystemzugriff',!!window.showOpenFilePicker,'Dateien einlesen im Lokalbetrieb',!online||datei]
    ];
  }
  /* --- Bausteine der Diagnose (Neufassung 31.08.2026) --------------------------------------
     Die alte Diagnose beschrieb eine Ein-Personen-Anwendung: Programmfassung, Browser,
     Adressverzeichnis, JSON/Excel-Stand. Sie kannte weder Betriebsarten noch Server, Postfaecher,
     Kalenderverbindungen, Banking, Personenregister oder Dokumentenspeicher - und behauptete im
     Online-Betrieb "JSON aktuell", obwohl dort der Server die Daten fuehrt. Die folgenden
     Bausteine beantworten stattdessen die Fragen, die im heutigen Betrieb wirklich gestellt
     werden: In welcher Betriebsart laufe ich, steht die Verbindung, was liegt im Bestand, welche
     Anbindungen sind eingerichtet, und sichert ueberhaupt noch jemand? */
  function betriebsart(){
    let c={};
    try{c=(window.__runtimeCapabilities&&window.__runtimeCapabilities())||{}}catch(_e){}
    const mode=c.mode||(window.__adSnapshotId?'fieldService':(window.__demoModus?'demo':(window.__appMode==='online'?'online':'local')));
    const namen={online:'Online-Betrieb (Server)',local:'Lokaler Betrieb (nur dieser Browser)',fieldService:'Außendienstdatei',demo:'Vorführung (Demo-Modus)'};
    return {schluessel:mode,text:namen[mode]||mode,recovery:!!c.recoveryMode};
  }
  function echtzeitZustand(){
    try{const z=window.__onlineRealtime&&window.__onlineRealtime.zustand&&window.__onlineRealtime.zustand();if(z)return z}catch(_e){}
    return null;
  }
  async function statusZahlen(){
    if(betriebsart().schluessel!=='online')return null;
    try{const r=await fetch('/api/einstellungen-status',{credentials:'same-origin'});if(!r.ok)return null;const d=await r.json();return (d&&d.status)||null}catch(_e){return null}
  }
  function lokaleZahlen(){
    const anz=v=>Array.isArray(v)?v.length:(v&&typeof v==='object'?Object.keys(v).length:0);
    const ausSpeicher=k=>{try{return anz(JSON.parse(localStorage.getItem(k)||'[]'))}catch(_e){return 0}};
    const bl=window.bueroLocal||{};
    /* "Ausgefuellte Dokumente" war irrefuehrend: auf einem leeren Arbeitsbereich zaehlte die
       Vorbefuellung aus den Stammdaten mit, und die Diagnose meldete 38 Dokumente, die niemand
       angefasst hatte. Gemessen wird jetzt mit reportCompletion() - derselben Groesse, die auch
       in der Seitenleiste als Prozentzahl steht. */
    let bibliothek=0,begonnen=0;
    try{
      const ids=Object.keys(state.reports||{});
      bibliothek=ids.length;
      begonnen=ids.filter(id=>{try{return Number(window.reportCompletion&&window.reportCompletion(id))>0}catch(_e){return false}}).length;
    }catch(_e){}
    return {
      termine:ausSpeicher('betreuungsbuero.calendarEvents.v1'),
      aufgaben:ausSpeicher('betreuungsbuero.todos.v1'),
      dokumente:ausSpeicher('betreuungsbuero.bueroDocs.v1'),
      adressen:ausSpeicher('betreuungsbuero.bueroAdress.v1'),
      rechnungen:anz(bl.invoiceEntries),
      personen:anz(bl.persons),
      archive:anz(state&&state.archives),
      bibliothek:bibliothek,
      begonnen:begonnen
    };
  }
  function zeilen(paare){
    return paare.filter(Boolean).map(([label,wert,cls])=>
      `<tr><td>${esc(label)}</td><td class="${cls||''}">${esc(wert==null?'—':String(wert))}</td></tr>`).join('');
  }
  function abschnitt(titel,inhalt){return `<div class="phase6-section"><h3>${esc(titel)}</h3>${inhalt}</div>`}
  function tabelle(paare,kopf){
    return `<table class="phase6-table"><thead><tr><th>${esc(kopf||'Bereich')}</th><th>Stand</th></tr></thead><tbody>${zeilen(paare)}</tbody></table>`;
  }
  function betriebAbschnitt(){
    const b=betriebsart(),ez=echtzeitZustand();
    const nutzer=window.__currentUser||null;
    const p=[];
    p.push(['Betriebsart',b.text,'phase6-ok']);
    /* Ob jemand am Telefon sitzt, aendert Bedienwege und Ansichten - im Support die zweite Frage
       nach der Betriebsart. Die Mobilhuelle setzt diese Klasse nur nach bestaetigter Telefon-
       Kennung, sie ist also eine verlaessliche Auskunft. */
    let mobil=false;
    try{mobil=!!(document.documentElement&&document.documentElement.classList.contains('mobile-online-active'))}catch(_e){}
    p.push(['Oberfläche',mobil?'Telefonansicht':'Schreibtischansicht','']);
    if(b.recovery)p.push(['Wiederherstellungsmodus','aktiv – Fach- und Schreibfunktionen gesperrt','phase6-bad']);
    if(b.schluessel==='online'){
      p.push(['Angemeldet als',nutzer?((nutzer.displayName||nutzer.name||nutzer.username||'')+(nutzer.isAdmin?' (Verwaltung)':'')):'unbekannt',nutzer?'phase6-ok':'phase6-warn']);
      const stufen={verbunden:['steht','phase6-ok'],verbindet:['baut auf','phase6-warn'],trennt:['wird getrennt','phase6-warn'],getrennt:['getrennt – Änderungen anderer erscheinen erst nach dem Neuladen','phase6-bad'],aus:['nicht aufgebaut','phase6-warn'],unbekannt:['unbekannt','phase6-warn']};
      const st=stufen[(ez&&ez.verbindung)||'aus'];
      p.push(['Echtzeit-Abgleich',st[0],st[1]]);
      if(ez&&ez.fall)p.push(['Geöffneter Fall am Server',ez.fall,'']);
      p.push(['Fenster-Kennung',(ez&&ez.fenster)||(window.__wsFensterId||'—'),'']);
    }else if(b.schluessel==='demo'){
      p.push(['Datenhaltung','Nur im Arbeitsspeicher – beim Abmelden verworfen','phase6-warn']);
    }else if(b.schluessel==='fieldService'){
      p.push(['Herkunft','Außendienstdatei mit Fallausschnitt','']);
      p.push(['Rückweg','Änderungen wandern beim Einlesen zurück ins Büro','']);
    }else{
      p.push(['Datenhaltung','Browser dieses Rechners (kein Server)','']);
      p.push(['Mehrbenutzerbetrieb','nicht verfügbar','']);
    }
    return abschnitt('Betrieb und Verbindung',tabelle(p,'Merkmal'));
  }
  function bestandAbschnitt(zahlen){
    const b=betriebsart();
    if(b.schluessel==='online'){
      if(!zahlen)return abschnitt('Datenbestand','<div class="phase6-error phase6-warn">Der Bestand konnte nicht abgerufen werden (keine Verbindung oder fehlende Rechte).</div>');
      const s=k=>zahlen[k]==null?null:zahlen[k];
      const p=[
        ['Fälle',s('faelle')],['Personen im Register',s('personen')],['Nutzerkonten',s('nutzer')],
        ['Dokumente im Speicher',s('dokumente')],['Termine',s('termine')],['Aufgaben',s('aufgaben')],
        ['Ausgangsrechnungen',s('rechnungen')],['Finanzbelege',s('belege')],
        ['Eigene Formulare',s('formulare')],['Einträge im Verarbeitungs-Log',s('audit')],
        ['Datenschutz-Nachweise (VVT und TOM)',s('datenschutz')]
      ];
      return abschnitt('Datenbestand',tabelle(p,'Bestand')
        +'<div class="phase6-error" style="margin-top:8px">Ein Strich bedeutet: für diesen Bestand fehlt das Leserecht – nicht, dass er leer ist.</div>');
    }
    const z=lokaleZahlen();
    return abschnitt('Datenbestand',tabelle([
      ['Dokumente in der Bibliothek',z.bibliothek],
      ['davon begonnen',z.begonnen,z.begonnen?'phase6-ok':''],
      ['Archivierte Fassungen',z.archive],
      ['Adressverzeichnis (büroweit)',z.adressen],['Büroweite Dokumente',z.dokumente],
      ['Termine',z.termine],['Aufgaben',z.aufgaben],
      ['Ausgangsrechnungen',z.rechnungen],['Personen',z.personen]
    ],'Bestand'));
  }
  function anbindungenAbschnitt(zahlen){
    const b=betriebsart();
    if(b.schluessel!=='online'){
      return abschnitt('Anbindungen',
        '<div class="phase6-error">Anbindungen an Postfächer, Kalender, Banking und KI werden zentral im Online-Betrieb eingerichtet. In dieser Betriebsart arbeitet die Anwendung ohne sie; die KI-Direktverbindung dieses Browsers steht unter „KI-Direktverbindung“.</div>');
    }
    if(!zahlen)return abschnitt('Anbindungen','<div class="phase6-error phase6-warn">Die Anbindungen konnten nicht abgerufen werden.</div>');
    const wert=(k,einheit)=>zahlen[k]==null?null:(zahlen[k]+' '+einheit);
    const p=[
      ['Postfächer',wert('mailkonten','eingerichtet')],
      ['Kalender-/Kontakteverbindungen',wert('kalenderverbindungen','eingerichtet')],
      ['Bankverbindungen',wert('bankverbindungen','eingerichtet')],
      ['KI-Anbieter',wert('ki','hinterlegt')],
      ['KI-Verbindung geprüft',zahlen.kiGeprueft==null?null:(zahlen.kiGeprueft?'ja':'noch nicht')],
      ['KI-Fernzugriff (MCP)',wert('mcp','Zugänge')],
      ['Browser-Erweiterung',wert('erweiterung','Zugänge')],
      ['Unterschriften',wert('unterschriften','hinterlegt')],
      ['Rollen',wert('rollen','angelegt')],
      ['Vertretungsregelungen',wert('vertretung','eingetragen')]
    ];
    return abschnitt('Anbindungen',tabelle(p,'Anbindung'));
  }
  function sicherungAbschnitt(zahlen){
    const b=betriebsart();
    ensure();
    const unsaved=!!(state.ui&&(state.ui.jsonDirty||(state.ui.phase94&&state.ui.phase94.jsonDirty)));
    const excelDirty=!!(state.ui&&(state.ui.excelDirty||(state.ui.phase94&&state.ui.phase94.excelDirty)));
    if(b.schluessel==='online'){
      const p=[['Führende Ablage','Server (Dokumentenspeicher und Datenbank)','phase6-ok']];
      const sich=zahlen&&zahlen.sicherung;
      if(sich){
        const ok=String(sich.status||'').toLowerCase()==='ok';
        p.push(['Sicherungs-Taktgeber',sich.status||'unbekannt',ok?'phase6-ok':'phase6-warn']);
        const stempel=v=>{try{return v?window.__formatOfficeTime(v):'—'}catch(_e){return String(v||'—')}};
        p.push(['Letzter Herzschlag',stempel(sich.herzschlag),'']);
        p.push(['Letzter Lauf',stempel(sich.letzterLauf),'']);
      }else if(zahlen){
        p.push(['Sicherungs-Taktgeber','nur für die Verwaltung sichtbar','']);
      }
      p.push(['Sicherung von Hand','Einstellungen → Datenadministration','']);
      return abschnitt('Sicherung',tabelle(p,'Merkmal'));
    }
    return abschnitt('Sicherung',tabelle([
      ['JSON-Sicherung',unsaved?'nicht aktuell – bitte neu schreiben':'aktuell',unsaved?'phase6-bad':'phase6-ok'],
      ['Excel-Mappen',excelDirty?'nicht aktuell – bitte neu schreiben':'aktuell',excelDirty?'phase6-bad':'phase6-ok'],
      ['Führende Ablage','Dateien auf diesem Rechner','']
    ],'Merkmal'));
  }
  function formulareAbschnitt(zahlen){
    let eigene=null;
    try{
      const k=window.__cfSammlung||null;
      if(k&&Array.isArray(k.formulare))eigene=k.formulare.length;
      else if(k&&Array.isArray(k.eintraege))eigene=k.eintraege.length;
    }catch(_e){}
    if(eigene==null&&zahlen&&zahlen.formulare!=null)eigene=zahlen.formulare;
    const hinweis=eigene==null
      ? '<div class="phase6-error">Eigene Formulare: keine Angabe (Formulareditor noch nicht geöffnet oder kein Leserecht).</div>'
      : `<div class="phase6-error ${eigene?'phase6-ok':''}">Eigene Formulare des Büros: ${eigene}</div>`;
    return `<div class="phase6-section"><h3>Vorlagen und Formulare</h3>${templateSummary()}<table class="phase6-table"><thead><tr><th>Dokument</th><th>Vorlagenstand</th><th>Seiten</th><th>Technik</th><th>Zuordnung</th><th>Status</th></tr></thead><tbody>${templateRows()}</tbody></table>${hinweis}</div>`;
  }
  /* Vorlagentabelle, Neufassung 31.08.2026.
     Vorher standen dort zwei Spalten, die niemandem halfen: "Mapping" zeigte eine Kurationsnummer
     (bei 60 von 69 Vorlagen schlicht "1"), und der Status meldete fuer 65 Vorlagen gleichlautend
     "Pruefung empfohlen" - eine Zeile, die keine Vorlage von einer anderen unterschied. Fuer die
     acht Vorlagen mit "Nicht bereit" fehlte umgekehrt das Entscheidende: der GRUND. Fuenf davon
     sind bewusst abgeloest (eine kuratierte Arbeitsfassung ersetzt den amtlichen Vordruck, bei der
     Vorsorgevollmacht traegt die Quelle 46 unbeschriftete Kontrollkaesten), drei warten wirklich
     noch auf ihre Zuordnung. Das sind zwei sehr verschiedene Aussagen und sahen gleich aus.

     Jetzt steht in der Spalte "Zuordnung", was die Anwendung selbst ausrechnet
     (officialTemplateDiagnostics je Vorlage, fuer alle 69 zusammen rund 4 ms): wie viele
     Formularfelder zugeordnet sind und wie viele offen bleiben. Das beantwortet die Frage, die
     hinter der Tabelle steht - fuellt dieser Vordruck vollstaendig? */
  function templateDiagnose(id){
    try{
      if(typeof window.officialTemplateDiagnostics!=='function')return null;
      const d=window.officialTemplateDiagnostics(id);
      return (d&&typeof d==='object')?d:null;
    }catch(_e){return null}
  }
  /* Zeilenquelle ist die DOKUMENTENLISTE, nicht mehr die Vorlagenliste (31.08.2026).
     Die Tabelle zeigte 69 amtliche Vordrucke - die Anwendung fuehrt aber 89 Dokumente. Die
     uebrigen 20 (Anschreiben, Freidokumente, Bueropost, Wohnungsbegehung) erzeugt das Programm
     selbst; sie fehlten damit vollstaendig, obwohl die Frage "ist mein Dokument in Ordnung?"
     fuer sie genauso gilt.
     Die Bezeichnung kommt jetzt aus REPORTS - dort steht der Name, den die Seitenleiste zeigt.
     Fuenf Namen der Vorlagenliste waren veraltet (z. B. "Betreuungsantrag CZ" statt
     "Betreuungsantrag Betreuer"), weil Umbenennungen nur im Dokument, nicht in der
     Vorlagen-Nutzlast nachgezogen wurden. Ueber REPORTS kann das nicht mehr auseinanderlaufen. */
  function templateZeilenQuelle(){
    const reg=typeof OFFICIAL_TEMPLATE_REGISTRY==='object'?OFFICIAL_TEMPLATE_REGISTRY:{};
    const berichte=(typeof REPORTS!=='undefined'&&Array.isArray(REPORTS))?REPORTS:[];
    const zeilen=berichte.map(r=>({id:r.id,titel:r.title||r.id,vorlage:reg[r.id]||null}));
    /* Vorlagen ohne zugehoeriges Dokument duerfen nicht still verschwinden. */
    for(const [id,t] of Object.entries(reg)){
      if(!zeilen.some(z=>z.id===id))zeilen.push({id,titel:t.title||id,vorlage:t,ohneDokument:true});
    }
    return zeilen;
  }
  /* "Nicht bereit" hiess bisher zweierlei: bewusst abgeloest ODER Zuordnung fehlt noch. Das erste
     ist eine Entscheidung, das zweite eine offene Aufgabe - sie gehoeren nicht in dieselbe rote
     Zeile. Der Exportschalter bleibt in beiden Faellen unveraendert; bei zwei der abgeloesten
     Vordrucke ist die eingebettete PDF sogar entfernt worden, ein Originalexport waere dort
     gegenstandslos. */
  function templateStatus(t){
    if(!t)return {text:'einsatzbereit',cls:'',hinweis:''};
    if(t.ready===false){
      const abgeloest=/abgelöst|Kontrollkästchen/i.test(String(t.note||''));
      return {text:abgeloest?'abgelöst':'Nicht bereit',cls:abgeloest?'':'phase6-bad',hinweis:String(t.note||'')};
    }
    if(t.tested)return {text:'geprüft',cls:'phase6-ok',hinweis:''};
    return {text:'einsatzbereit',cls:'',hinweis:'Sichtprüfung nicht dokumentiert'};
  }
  function templateRows(){
    const kurz=(text)=>{const v=String(text||'');if(v.length<=170)return v;const schnitt=v.slice(0,170);const luecke=schnitt.lastIndexOf(' ');return (luecke>120?schnitt.slice(0,luecke):schnitt)+' …';};
    const zeilen=templateZeilenQuelle();
    if(!zeilen.length)return '<tr><td colspan="6">Keine Dokumente registriert.</td></tr>';
    return zeilen.map(({id,titel,vorlage:t,ohneDokument})=>{
      if(!t){
        /* Vom Programm erzeugte Dokumente: Druckansicht und Briefkopf entstehen im Code, es gibt
           keinen amtlichen Vordruck, keine Seitenzahl und keine Feldzuordnung. */
        return `<tr><td>${esc(titel)}</td><td>–</td><td>–</td><td>erzeugt</td><td>–</td><td>einsatzbereit</td></tr>`;
      }
      const d=templateDiagnose(id);
      const offen=d&&Array.isArray(d.schemaUnmapped)?d.schemaUnmapped.length:null;
      const zugeordnet=d&&Number.isFinite(Number(d.mappedApp))?Number(d.mappedApp):null;
      let zuordnung='–',zCls='';
      if(offen===null&&zugeordnet===null){zuordnung='–';}
      else if(offen>0){zuordnung=offen+' Feld'+(offen===1?'':'er')+' offen';zCls='phase6-warn';}
      else {zuordnung='vollständig'+(zugeordnet?' ('+zugeordnet+')':'');zCls='phase6-ok';}
      const st=templateStatus(t);
      const zusatz=st.hinweis?('<br><small>'+esc(kurz(st.hinweis))+'</small>'):'';
      const name=esc(titel)+(ohneDokument?' <small>(nicht in der Dokumentenliste)</small>':'');
      return `<tr><td>${name}</td><td>${esc(t.version||'–')}</td><td>${Number(t.pages)||'–'}</td><td>${esc(t.mode||'–')}</td><td class="${zCls}">${zuordnung}</td><td class="${st.cls}">${st.text}${zusatz}</td></tr>`;
    }).join('');
  }
  function templateSummary(){
    const zeilen=templateZeilenQuelle();
    if(!zeilen.length)return '';
    const mitVordruck=zeilen.filter(z=>z.vorlage);
    const erzeugt=zeilen.length-mitVordruck.length;
    const abgeloest=mitVordruck.filter(z=>templateStatus(z.vorlage).text==='abgelöst').length;
    const nichtBereit=mitVordruck.filter(z=>templateStatus(z.vorlage).text==='Nicht bereit').length;
    const geprueft=mitVordruck.filter(z=>z.vorlage.tested).length;
    const offeneZuordnung=mitVordruck.filter(z=>{const d=templateDiagnose(z.id);return d&&Array.isArray(d.schemaUnmapped)&&d.schemaUnmapped.length>0}).length;
    return `<div class="phase6-error">${zeilen.length} Dokumente · ${mitVordruck.length} mit amtlichem Vordruck · ${erzeugt} vom Programm erzeugt`
      +(geprueft?` · ${geprueft} sichtgeprüft`:'')
      +(abgeloest?` · ${abgeloest} abgelöst (Originalexport bewusst stillgelegt)`:'')
      +(nichtBereit?` · ${nichtBereit} nicht bereit`:'')
      +(offeneZuordnung?` · ${offeneZuordnung} mit offenen Feldern`:'')+'</div>';
  }
  function esc(v){return String(v??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]))}
  function bytes(n){if(!Number.isFinite(n))return'–';const u=['B','KB','MB','GB'];let i=0;while(n>=1024&&i<u.length-1){n/=1024;i++}return `${n.toFixed(i?1:0)} ${u[i]}`}
  async function storageInfo(){try{if(navigator.storage?.estimate){const x=await navigator.storage.estimate();return `${bytes(x.usage||0)} von ${bytes(x.quota||0)}`}}catch(_e){}return'Nicht verfügbar'}
  function errorHTML(){ensure();if(!state.ui.systemErrors.length)return'<div class="phase6-error"><div class="phase6-error-msg phase6-ok">Keine protokollierten Fehler.</div></div>';return state.ui.systemErrors.slice(0,30).map(e=>`<div class="phase6-error"><div class="phase6-error-head"><strong>${esc(e.action)}</strong><span>${window.__formatOfficeTime(e.at)}</span></div><div class="phase6-error-msg">${esc(e.message)}</div><div class="phase6-error-context">Dokument: ${esc(e.context?.document||'–')} · Version: ${esc(e.context?.appVersion||'–')}</div></div>`).join('')}
  // Multi-User (Nutzerwunsch): zeigt je Einstellungsbereich, WORAUS die aktuell wirksamen Zugangsdaten
  // stammen (Admin-Vorgabe oder eigene Eingaben) - Quelle vom Server (/api/my-settings). Nur online.
  async function credentialSourcesSectionHTML(){
    if(window.__demoModus)return `<div class="phase6-section"><h3>Aktuell verwendete Zugangsdaten</h3><div class="phase6-error">Vorführung: Zugangsdaten folgen den eigenen Eingaben in diesem Browser-Tab und werden beim Abmelden verworfen.</div></div>`;
    if(window.__appMode!=='online')return `<div class="phase6-section"><h3>Aktuell verwendete Zugangsdaten</h3><div class="phase6-error">Lokal-Modus: Zugangsdaten folgen der Admin-Vorgabe bzw. den eigenen Eingaben in diesem Browser.</div></div>`;
    let data=null;try{const r=await fetch('/api/my-settings',{credentials:'same-origin'});if(r.ok)data=await r.json();}catch(_e){}
    const AREAS=[['ai','KI-Verbindung & API'],['send','Versandkonten (eBO/Fax)'],['mail','Mail-Versand'],['maps','Karten-API']];
    const rows=AREAS.map(([k,label])=>{
      const a=data&&data.areas&&data.areas[k];
      if(!a)return `<tr><td>${esc(label)}</td><td>—</td><td>—</td></tr>`;
      const src=a.source==='user'?'Eigene Eingaben':'Admin-Vorgabe';
      const cfg=a.effectiveConfigured?'konfiguriert':'— nicht gesetzt';
      const note=a.canOverride?'':' <span style="color:#8a97a3;font-weight:400">(nur Admin-Vorgabe erlaubt)</span>';
      return `<tr><td>${esc(label)}${note}</td><td class="${a.source==='user'?'phase6-ok':''}">${src}</td><td class="${a.effectiveConfigured?'phase6-ok':'phase6-warn'}">${cfg}</td></tr>`;
    }).join('');
    return `<div class="phase6-section"><h3>Aktuell verwendete Zugangsdaten</h3><table class="phase6-table"><thead><tr><th>Bereich</th><th>Quelle</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  }
  async function diagnosticBody(){
    ensure();
    const b=betriebsart();
    const zahlen=await statusZahlen();
    const credSection=await credentialSourcesSectionHTML();
    const storage=await storageInfo();
    const person=[state.caseData?.person?.firstName,state.caseData?.person?.lastName].filter(Boolean).join(' ')||'Kein Fall geöffnet';
    const az=state.caseData?.care?.fileNumber||'';
    const contacts=(window.phase5AddressBook?.contacts||state.ui?.addressBookCache?.contacts||state.caseData?.contacts||[]);
    const active=Array.isArray(contacts)?contacts.filter(c=>c.active!==false&&!c.ended).length:0;
    const unsaved=!!state.ui?.phase94?.jsonDirty||!!state.ui?.jsonDirty;
    const excelDirty=!!state.ui?.phase94?.excelDirty||!!state.ui?.excelDirty;
    /* Ablage-Karte: im Online-Betrieb fuehrt der Server die Daten - die alte Anzeige "JSON aktuell /
       Excel aktuell" beschrieb dort einen Zustand, den es gar nicht gibt, und beruhigte damit
       grundlos. Jetzt sagt die Karte je Betriebsart, WER die Daten haelt. */
    const ez=echtzeitZustand();
    const ablage=b.schluessel==='online'
      ? `<span class="phase6-ok">Server führt die Daten</span><br><span class="${ez&&ez.verbindung==='verbunden'?'phase6-ok':'phase6-warn'}">Echtzeit ${esc(ez?({verbunden:'verbunden',verbindet:'baut auf',trennt:'trennt',getrennt:'getrennt',aus:'aus',unbekannt:'unbekannt'})[ez.verbindung]||ez.verbindung:'aus')}</span>`
      : (b.schluessel==='demo'
        ? '<span class="phase6-warn">Vorführdaten im Arbeitsspeicher</span>'
        : `<span class="${unsaved?'phase6-bad':'phase6-ok'}">JSON ${unsaved?'nicht aktuell':'aktuell'}</span><br><span class="${excelDirty?'phase6-bad':'phase6-ok'}">Excel ${excelDirty?'nicht aktuell':'aktuell'}</span>`);
    const pruef=supportRows().map(([n,ok,zweck,zaehlt])=>{
      const cls=ok?'phase6-ok':(zaehlt?'phase6-warn':'');
      const text=ok?'verfügbar':(zaehlt?'nicht verfügbar / eingeschränkt':'nicht verfügbar (in dieser Betriebsart ohne Bedeutung)');
      return `<tr><td>${esc(n)}</td><td>${esc(zweck)}</td><td class="${cls}">${text}</td></tr>`;
    }).join('');
    return `<div class="phase6-grid">
      <div class="phase6-card"><strong>Programm</strong><span>Version ${APP_LABEL}<br>Datenschema ${SCHEMA_VERSION}<br><a href="https://github.com/christophzepp/betreuungsbuero" target="_blank" rel="noopener noreferrer">Quelltext (AGPL-3.0)</a></span></div>
      <div class="phase6-card"><strong>Betriebsart</strong><span>${esc(b.text)}${b.recovery?'<br><span class="phase6-bad">Wiederherstellungsmodus</span>':''}</span></div>
      <div class="phase6-card"><strong>Fall</strong><span>${esc(person)}<br>${esc(state.caseData?.care?.courtName||'Kein Gericht')}${az?'<br>Az. '+esc(az):''}</span></div>
      <div class="phase6-card"><strong>Browser</strong><span>${esc(browserName())}<br>${esc(navigator.platform||'')}</span></div>
      <div class="phase6-card"><strong>Ablage</strong><span>${ablage}</span></div>
      <div class="phase6-card"><strong>Browserspeicher</strong><span>${esc(storage)}</span></div>
    </div>
    <div class="phase6-toolbar"><button class="primary" onclick="phase6RefreshDiagnostics()">Neu prüfen</button><button onclick="phase6CopySupportReport()">Supportbericht kopieren</button><button onclick="phase6DownloadSupportReport()">Supportbericht herunterladen</button><button class="danger" onclick="phase6ClearErrors()">Fehlerprotokoll leeren</button></div>
    <div class="modal-scroll">
    ${betriebAbschnitt()}
    ${bestandAbschnitt(zahlen)}
    ${anbindungenAbschnitt(zahlen)}
    ${credSection}
    ${sicherungAbschnitt(zahlen)}
    <div class="phase6-section"><h3>Browser- und Funktionsprüfung</h3><table class="phase6-table"><thead><tr><th>Funktion</th><th>Wofür</th><th>Status</th></tr></thead><tbody>${pruef}</tbody></table></div>
    ${formulareAbschnitt(zahlen)}
    <div class="phase6-section"><h3>Datenmigrationen</h3><div class="phase6-error">${state.ui.phase6MigrationLog.length?state.ui.phase6MigrationLog.slice(0,10).map(m=>`${window.__formatOfficeTime(m.at)}: Schema ${m.from} → ${m.to}${m.changes?.length?' · '+m.changes.join(', '):''}`).join('<br>'):'Keine Migration erforderlich.'}</div></div>
    <div class="phase6-section"><h3>Adressverzeichnis</h3><div class="phase6-error ${active?'phase6-ok':''}">${active} aktive Einträge im geöffneten Fall</div></div>
    <div class="phase6-section"><h3>Fehlerprotokoll (${state.ui.systemErrors.length})</h3><div id="phase6ErrorList">${errorHTML()}</div></div></div>`;
  }
  window.showSystemDiagnostics=async function(){
    /* Einbettung ins einheitliche Einstellungsmenü: einDiagEinbettHost als Wirt, sonst Modal. */
    const wirt=document.getElementById('einDiagEinbettHost');
    if(wirt){wirt.innerHTML='<p>Diagnose wird erstellt …</p>';wirt.innerHTML=await diagnosticBody();return}
    /* Online abgeloest: aufgegangen im Bereich „Systemdiagnose". */
    if(!window.__adSnapshotId&&window.openEinstellungenApp)return window.openEinstellungenApp('diagnose');
    document.getElementById('modalTitle').textContent='Systemdiagnose und Qualitätssicherung';document.getElementById('modalBody').innerHTML='<p>Diagnose wird erstellt …</p>';document.getElementById('modal').classList.remove('hidden');
    document.getElementById('modalBody').innerHTML=await diagnosticBody();
  };
  window.phase6RefreshDiagnostics=showSystemDiagnostics;
  function reportText(){ensure();const reg=typeof OFFICIAL_TEMPLATE_REGISTRY==='object'?OFFICIAL_TEMPLATE_REGISTRY:{};/* Der Bericht nannte Fassung, Browser und Fall - und verschwieg die Betriebsart. Genau die entscheidet aber, wo die Daten liegen und welche Wege ueberhaupt in Frage kommen; ohne sie beginnt jede Rueckfrage mit "arbeiten Sie online oder lokal?". */const b=betriebsart(),ez=echtzeitZustand(),nutzer=window.__currentUser||null;return [`Betreuungsbüro Dokumentenserver – Supportbericht`,`Erstellt: ${new Date().toLocaleString('de-DE')}`,`Programmversion: ${APP_LABEL}`,`Datenschema: ${SCHEMA_VERSION}`,`Lizenz: AGPL-3.0-or-later · Quelltext: https://github.com/christophzepp/betreuungsbuero`,`Betriebsart: ${b.text}${b.recovery?' · Wiederherstellungsmodus aktiv':''}`,`Angemeldet: ${nutzer?((nutzer.displayName||nutzer.name||nutzer.username||'unbekannt')+(nutzer.isAdmin?' (Verwaltung)':'')):'—'}`,`Echtzeit-Abgleich: ${ez?ez.verbindung:'—'}`,`Browser: ${navigator.userAgent}`,`Fall: ${state.caseData?.person?.firstName||''} ${state.caseData?.person?.lastName||''}`,`Aktuelles Dokument: ${typeof currentReport!=='undefined'?currentReport:''}`,'','Vorlagen:',...Object.entries(reg).map(([id,t])=>`- ${t.title||id}, Stand ${t.version||'–'}, Mapping ${t.mappingVersion||'–'}, Status ${t.status||'–'}, getestet ${t.tested?'ja':'nein'}`),'','Fehler:',...(state.ui.systemErrors.length?state.ui.systemErrors.map(e=>`- ${e.at} | ${e.action} | ${e.message}`):['- keine'])].join('\n')}
  window.phase6CopySupportReport=async function(){const t=reportText();try{await navigator.clipboard.writeText(t);toast('Supportbericht wurde kopiert.')}catch(_){const a=document.createElement('textarea');a.value=t;document.body.appendChild(a);a.select();document.execCommand('copy');a.remove();toast('Supportbericht wurde kopiert.')}};
  window.phase6DownloadSupportReport=function(){const b=new Blob([reportText()],{type:'text/plain;charset=utf-8'}),a=document.createElement('a');a.href=URL.createObjectURL(b);a.download=`${new Date().toISOString().slice(0,10).replaceAll('-','')} Systemdiagnose.txt`;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),1000)};
  window.phase6ClearErrors=function(){if(!confirm('Fehlerprotokoll wirklich leeren?'))return;ensure();state.ui.systemErrors=[];safeSave();updateBadge();showSystemDiagnostics()};
  function updateBadge(){ensure();document.querySelectorAll('[data-phase6-badge]').forEach(b=>{const hasErrors=state.ui.systemErrors.length>0;b.textContent=hasErrors?'!':'✓';b.className=`ai-status-indicator ${hasErrors?'error':'verified'}`;b.title=hasErrors?'Die Systemdiagnose enthält Warnungen.':'Die Systemdiagnose enthält keine Warnungen.'})}
  function addMenu(){document.querySelectorAll('.sidebar-bottom').forEach(box=>{if(box.querySelector('[data-phase6-menu]'))return;const btn=document.createElement('button');btn.type='button';btn.dataset.phase6Menu='1';btn.className='phase6-menu-button';btn.onclick=showSystemDiagnostics;btn.innerHTML='<span style="display:flex;align-items:center;gap:9px"><span class="nav-icon-svg"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"></polyline></svg></span><span>Systemdiagnose</span></span> <span class="ai-status-indicator verified" data-phase6-badge>✓</span>';const addressbook=box.querySelector('[data-phase5-addressbook]');if(addressbook)addressbook.insertAdjacentElement('afterend',btn);else box.appendChild(btn)});updateBadge()}
  function showProgress(title,text){p6.cancelRequested=false;document.getElementById('phase6Progress')?.classList.add('hidden');try{window.__workToast&&window.__workToast.start('export',{title:title||'Export wird erstellt',message:text||'Bitte warten.',progress:.12});}catch(_e){}}
  function hideProgress(){document.getElementById('phase6Progress')?.classList.add('hidden');try{window.__workToast&&window.__workToast.success('export','Export abgeschlossen.',{title:'Export'})}catch(_e){}}
  document.getElementById('phase6CancelBtn')?.addEventListener('click',()=>{p6.cancelRequested=true;try{window.__workToast&&window.__workToast.update('export',{title:'Export',message:'Abbruch vorgemerkt. Der aktuelle Verarbeitungsschritt wird noch abgeschlossen.',progress:.65});}catch(_e){}});
  function wrapExport(){
    const original=window.runSelectedExport;if(typeof original!=='function'||original.__phase6Wrapped)return;
    const wrapped=async function(){
      if(p6.exportRunning){toast('Ein Export läuft bereits. Bitte warte, bis er abgeschlossen ist.');return}
      p6.exportRunning=true;showProgress('Export wird erstellt','Dokumente und Anlagen werden verarbeitet. Bitte den Tab geöffnet lassen.');
      let failed=false;
      try{await original.apply(this,arguments)}catch(e){failed=true;logError(e,'Export fehlgeschlagen',{mode:typeof activeExportMode!=='undefined'?activeExportMode:''});try{window.__workToast&&window.__workToast.error('export','Export fehlgeschlagen: '+(e?.message||e),{title:'Export'})}catch(_e){}toast('Export fehlgeschlagen: '+(e?.message||e),{type:'error'});throw e}finally{p6.exportRunning=false;if(!failed)setTimeout(hideProgress,120)}
    };wrapped.__phase6Wrapped=true;window.runSelectedExport=wrapped;try{runSelectedExport=wrapped}catch(_e){}
  }
  migrate();addMenu();wrapExport();
  // Nach dynamischem Wechsel zwischen Start- und Arbeitsbereich nur gezielt einmal nachrüsten.
  const oldOpenReport=window.openReport;if(typeof oldOpenReport==='function'&&!oldOpenReport.__phase6Wrapped){window.openReport=function(){const r=oldOpenReport.apply(this,arguments);setTimeout(addMenu,0);return r};window.openReport.__phase6Wrapped=true;try{openReport=window.openReport}catch(_e){}}
  console.info('Phase 6 v1.17 aktiv: Diagnose, Fehlerprotokoll, Migration, Vorlagenstatus und Exportschutz.');
})();
