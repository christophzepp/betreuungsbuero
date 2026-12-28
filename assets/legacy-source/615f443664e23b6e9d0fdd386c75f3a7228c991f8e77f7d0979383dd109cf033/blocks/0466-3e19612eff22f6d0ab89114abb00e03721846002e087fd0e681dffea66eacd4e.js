
/* Bürofinanzen - eine Ansicht mit fünf Reitern (Entwurf vom 01.08.2026, Stufe 1).
   Dieser Block baut NICHTS um. Er ruft die drei vorhandenen Öffner auf und legt eine
   Reiterleiste darüber, die nach jedem Neuaufbau des Dialogs wieder eingesetzt wird. */
(function(){
  'use strict';
  var REITER = [
    { id:'uebersicht',text:'Übersicht',        oeffne:function(){ ueberblickZeigen(); } },
    { id:'konten',   text:'Konten & Zahlungen', oeffne:function(){ window.openOfficeBankingModal(); } },
    { id:'buchungen',text:'Buchungen',          oeffne:function(){ detail('buchungen'); } },
    { id:'belege',   text:'Belege',             oeffne:function(){ detail('belege'); } },
    { id:'auszuege', text:'Kontoauszüge',       oeffne:function(){ detail('kontoauszuege'); } },
    { id:'planung',  text:'Planung',            oeffne:function(){ window.openFinanceModal(); } },
    /* V220 (25.08.2026): der siebte Reiter. Er ist neben der Uebersicht der EINZIGE mit eigenem
       Inhalt - alle anderen oeffnen eine vorhandene Ansicht. `darf` wird bei jedem Zeichnen neu
       gefragt und nicht einmal beim Laden ausgewertet: die Reiterliste entsteht, bevor die
       Sitzung ihre Rechte kennt (appLoginReady kommt spaeter). */
    { id:'controlling', text:'Controlling', darf:darfControlling,
      oeffne:function(){ controllingZeigen(); } }
  ];
  var aktiv = false, gewaehlt = 'konten', beobachter = null, dialogBeobachter = null;

  function detail(unter){
    window.openFinanceDetailModal();
    /* erst zeichnen lassen, dann den Unterreiter setzen - __financeDetailTab zeichnet neu. */
    if(typeof window.__financeDetailTab === 'function') window.__financeDetailTab(unter);
  }

  function stileEinmal(){
    if(document.getElementById('bf-stil')) return;
    var s = document.createElement('style');
    s.id = 'bf-stil';
    /* Eigene Klassen, damit nichts Bestehendes überschrieben wird. */
    s.textContent =
      '.bf-reiter{display:flex;gap:2px;flex-wrap:wrap;border-bottom:1px solid var(--line,#dde5ec);margin:0 0 14px}'
    + '.bf-reiter button{appearance:none;background:none;border:0;border-bottom:2px solid transparent;'
    + 'padding:9px 14px;margin-bottom:-1px;font:inherit;font-size:13.5px;font-weight:600;'
    + 'color:var(--muted,#5f7385);cursor:pointer;border-radius:6px 6px 0 0}'
    + '.bf-reiter button:hover{background:rgba(127,127,127,.12);color:inherit}'
    + '.bf-reiter button.bf-an{color:var(--accent,#2f6ca8);border-bottom-color:var(--accent,#2f6ca8)}'
    + '.bf-reiter button:focus-visible{outline:2px solid var(--accent,#2f6ca8);outline-offset:2px}'
    /* v210: Solange die obere Leiste steht, sind die inneren Unterreiter der Detailliste
       eine Dopplung. Sie werden nur ausgeblendet, nicht entfernt - fällt die Leiste aus,
       fällt auch die Marke weg und der alte Weg ist sofort wieder da. */
    + '.bf-schale .finance-detail-tabs{display:none}'
    /* Stufe 2, Punkt 1: die gemeinsame Filterleiste unter den Reitern. */
    + '.bf-filter{display:flex;gap:14px;flex-wrap:wrap;align-items:center;margin:0 0 14px}'
    + '.bf-filter label{display:inline-flex;align-items:center;gap:6px;font-size:12.5px;'
    + 'font-weight:600;color:var(--muted,#5f7385)}'
    + '.bf-filter select{font:inherit;font-size:12.5px;font-weight:500;padding:4px 6px;color:inherit;'
    + 'border:1px solid var(--line,#dde5ec);border-radius:6px;background:var(--card,#fff)}'
    /* Die Filter der einzelnen Reiter sind jetzt eine Dopplung. Wie bei den Unterreitern
       (v210) werden sie nur ausgeblendet, nicht entfernt: faellt die Leiste aus, faellt auch
       die Marke weg und der alte Weg ist sofort wieder da. Trifft ausschliesslich die
       Filter-Beschriftungen - die Knoepfe derselben Zeile bleiben stehen. */
    + '.bf-schale .finance-filter-row > label{display:none}'
    /* Stufe 2, Punkt 3: „Was liegt an" - drei Zahlen, je eine Zeile mit Weg dorthin. */
    + '.bf-ueberblick{display:flex;flex-direction:column;gap:10px;max-width:640px}'
    + '.bf-ueber-zeile{display:flex;align-items:center;gap:14px;padding:12px 14px;'
    + 'border:1px solid var(--line,#dde5ec);border-radius:10px;background:var(--card,#fff)}'
    + '.bf-ueber-zahl{font-size:22px;font-weight:700;min-width:2.2em;text-align:right;'
    + 'font-variant-numeric:tabular-nums;line-height:1.1}'
    + '.bf-ueber-text{flex:1;font-size:13.5px}'
    + '.bf-ueber-null{color:var(--muted,#5f7385);font-weight:600}'
    + '.bf-ueber-knopf{appearance:none;font:inherit;font-size:12.5px;font-weight:600;cursor:pointer;'
    + 'padding:6px 12px;border:1px solid var(--line,#dde5ec);border-radius:7px;'
    + 'background:transparent;color:var(--accent,#2f6ca8)}'
    + '.bf-ueber-knopf:hover{background:rgba(127,127,127,.12)}'
    + '.bf-ueber-fehler{color:#a3302a;font-size:12.5px}'
    /* Stufe 2, Punkt 5: Sammelmenue fuer die Ausgaben und ⋯ fuer die zerstoerenden Wege. */
    + '.bf-menue-gruppe{margin-left:auto;display:flex;gap:8px;align-items:center}'
    + '.bf-menue{position:relative}'
    + '.bf-menue > summary{list-style:none;cursor:pointer;font-size:12.5px;font-weight:600;'
    + 'padding:5px 10px;border:1px solid var(--line,#dde5ec);border-radius:7px;'
    + 'color:var(--accent,#2f6ca8)}'
    + '.bf-menue > summary::-webkit-details-marker{display:none}'
    + '.bf-menue[open] > summary{background:rgba(127,127,127,.12)}'
    + '.bf-menue-tafel{position:absolute;z-index:40;top:calc(100% + 4px);right:0;min-width:236px;'
    + 'display:flex;flex-direction:column;gap:2px;padding:6px;border:1px solid var(--line,#dde5ec);'
    + 'border-radius:9px;background:var(--card,#fff);box-shadow:0 8px 24px rgba(0,0,0,.16)}'
    + '.bf-menue-tafel button{appearance:none;border:0;background:none;font:inherit;font-size:12.5px;'
    + 'text-align:left;padding:7px 9px;border-radius:6px;cursor:pointer;color:inherit}'
    + '.bf-menue-tafel button:hover{background:rgba(127,127,127,.14)}'
    + '.bf-menue-warnung{color:#a3302a;font-weight:600}'
    + '.bf-menue-fuss{margin:5px 7px 2px;font-size:11px;line-height:1.35;color:var(--muted,#5f7385)}'
    /* Was jetzt im Sammelmenue steht, waere in der Reiterzeile eine Dopplung. Wie bei den
       Unterreitern (v210) nur ausgeblendet, nicht entfernt - faellt die Schale aus, faellt
       auch die Marke weg und der alte Weg ist sofort wieder da. Der rote Loesch-Knopf stand
       ausserdem direkt neben den Exporten; unter ⋯ steht er dort, wo er hingehoert. */
    + '.bf-schale .finance-filter-row > button[onclick*="Export"]{display:none}'
    + '.bf-schale .finance-filter-row > .btn.danger{display:none}'
    + '.bf-schale .finance-view .button-row > button[onclick*="Export"]{display:none}'

    /* ===== V212, Nutzerbefund vom 01.08.2026: „Das Menü wechselt wild in seiner Größe hin
       und her." Ursache: jeder Reiter brachte seine eigene Dialogbreite mit -
       .bk2 1560x950 (als einziger mit fester Hoehe), .finance-detail-view 1360 und
       .finance-view 1200. Beim Reiterwechsel sprang der Kasten also jedes Mal.
       Der Banken-Reiter ist der groesste; seine Geometrie gilt jetzt fuer alle sechs.
       Bewusst am Dialog, nicht an den Ansichten: ausserhalb der Schale behaelt jede
       Ansicht ihre eigene Breite. */
    /* Nachbesserung (Nutzerbefund 01.08.2026, 11:43): Die Breitenregeln der einzelnen
       Ansichten - .finance-view 1200, .finance-detail-view 1360 - haben DIESELBE
       Spezifitaet wie diese hier, stehen aber in <style>-Bloecken mitten im Koerper der
       Datei. Dieser Stil haengt zur Laufzeit am Kopf, steht also VOR ihnen, und bei
       Gleichstand gewinnt die spaetere. Nur der Ueberblick wurde deshalb breit - er hat
       gar keine eigene Ansichtsregel. Ausweg: eine Kennung mehr (#modalBody) und
       !important, wie es dieselbe Datei bei .sr-view und .phase4-history-toolbar auch tut.
       max-width muss ausdruecklich zurueckgenommen werden, sonst kappt es die Breite. */
    + '#modal .modal-box:has(#modalBody.bf-schale){width:min(1560px,97vw)!important;'
    + 'max-width:none!important;height:min(950px,95vh)!important;max-height:95vh!important}'
    /* Feste Hoehe heisst: der Koerper muss selbst rollen, sonst schneidet der Kasten ab. */
    + '#modal #modalBody.bf-schale{flex:1!important;min-height:0!important;overflow:auto!important}'
    /* Der eigene Roller der Planungsansicht wuerde daneben ein zweites Rollfeld ergeben. */
    + '.bf-schale .modal-scroll{overflow:visible;max-height:none}'
    /* Reiter und Filterleiste bleiben beim Rollen stehen - sonst rollt die Navigation weg. */
    + '.bf-schale > .bf-reiter{position:sticky;top:0;z-index:6;background:var(--card,#fff)}'
    + '.bf-schale > .bf-filter{position:sticky;top:41px;z-index:5;background:var(--card,#fff);'
    + 'padding:6px 0}'

    /* Dopplungen im Banken-Reiter: Konto und Zeitraum stehen seit Punkt 1 oben in der
       gemeinsamen Leiste und zusaetzlich im Kopf der Bankansicht (im Bild doppelt zu sehen).
       Nur die beiden Auswahlfelder des Kopfes gehen weg - „Umsätze abrufen" bleibt, das ist
       kein Filter, sondern eine Handlung. Die Abschnitts-Werkzeuge bleiben unberuehrt. */
    + '.bf-schale .bk2 .bk2-head .bk2-tools > select{display:none}'
    /* Die PDF/CSV-Knoepfe der Bankabschnitte stehen seit Punkt 5 im Sammelmenue. */
    + '.bf-schale .bk2 .bk2-tools > button[onclick*="download"]{display:none}'

    /* In der Planung fuehrten zwei Knoepfe an der Reiterleiste vorbei in andere Ansichten:
       der Dialog zeigte dann die Buchungsliste, waehrend die Reitermarkierung und das
       Export-Menue weiter „Planung" sagten. Beide Wege gibt es als Reiter. */
    + '.bf-schale .finance-view .button-row > button[onclick*="openFinanceDetailModal"],'
    + '.bf-schale .finance-view .button-row > button[onclick*="openOfficeBankingModal"]{display:none}'

    /* ===== V213, Nutzerbefund 01.08.2026: die Uebersicht war zu duenn und zu klein, der
       Export-Pfeil unfertig, und die Knoepfe hatten drei verschiedene Groessen. ===== */
    + '.bf-ueberblick{display:block;max-width:none}'
    + '.bf-ueber-kacheln{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));'
    + 'gap:12px;margin:0 0 20px}'
    + '.bf-ueber-kachel{border:1px solid var(--line,#dde5ec);border-radius:11px;padding:14px 16px;'
    + 'background:var(--card,#fff)}'
    + '.bf-ueber-kachel .k{margin:0 0 6px;font-size:12px;font-weight:600;color:var(--muted,#5f7385)}'
    + '.bf-ueber-kachel .w{margin:0;font-size:26px;font-weight:700;line-height:1.1;'
    + 'font-variant-numeric:tabular-nums}'
    + '.bf-ueber-kachel .w.pos{color:#1a7a3c}'
    + '.bf-ueber-kachel .w.neg{color:#a3302a}'
    + '.bf-ueber-kachel .h{margin:4px 0 0;font-size:11.5px;color:var(--muted,#5f7385)}'
    + '.bf-ueber-titel{margin:0 0 10px;font-size:13px;font-weight:700;color:var(--accent,#2f6ca8)}'
    + '.bf-ueber-raster{display:grid;grid-template-columns:repeat(auto-fit,minmax(340px,1fr));gap:10px}'

    /* Der Pfeil des Export-Menues. */
    + '.bf-pfeil{width:13px;height:13px;flex:0 0 auto;transition:transform .12s}'
    + '.bf-menue[open] .bf-pfeil{transform:rotate(180deg)}'
    + '.bf-aktion{appearance:none;border:1px solid var(--line,#dde5ec);background:transparent;'
    + 'color:var(--accent,#2f6ca8);cursor:pointer;font:inherit}'
    + '.bf-aktion:hover{background:rgba(127,127,127,.12)}'

    /* Einheitliches Bedienmass. Massstab ist .bk2-btn aus dem Banken-Baustein: 32px hoch,
       12,5px Schrift - das war schon da und ist von den drei Massen das ruhigste.
       Nur Groesse und Ausrichtung werden angeglichen, Farben und Rollen bleiben. */
    + '.bf-schale .btn,'
    + '.bf-schale label.btn,'
    + '.bf-schale .bk2 .bk2-btn,'
    + '.bf-schale .bf-menue > summary,'
    + '.bf-schale .bf-aktion,'
    + '.bf-schale .bf-ueber-knopf{min-height:32px;padding:6px 12px;font-size:12.5px;'
    + 'font-weight:600;line-height:1.25;border-radius:8px;display:inline-flex;align-items:center;'
    + 'justify-content:center;gap:6px;box-sizing:border-box;white-space:nowrap}'
    /* In Tabellenzeilen etwas knapper, sonst werden die Zeilen unnoetig hoch. */
    + '.bf-schale .finance-detail-table .btn{min-height:27px;padding:3px 9px;font-size:12px}'
    + '.bf-schale .finance-block table .btn{min-height:27px;padding:3px 9px;font-size:12px}'
    /* „Umsätze abrufen" steht jetzt oben neben dem Export. */
    + '.bf-schale .bk2 .bk2-head .bk2-tools > button[onclick*="sync"]{display:none}'

    /* ===== V214, Nutzerbefund 01.08.2026: die Uebersicht war weiter zu leer, und die
       Auswahlfelder standen 6px flacher als die Knoepfe daneben - V213 hatte nur die
       Knoepfe angeglichen, nicht die Felder. ===== */
    + '.bf-schale select{min-height:32px;height:32px;padding:0 8px;font-size:12.5px;'
    + 'line-height:1.2;border-radius:8px;box-sizing:border-box;vertical-align:middle}'
    + '.bf-schale .bk2 input[type=\'text\'],.bf-schale .bk2 input[type=\'search\'],'
    + '.bf-schale .bk2 input:not([type]){min-height:32px;height:32px;padding:0 10px;'
    + 'font-size:12.5px;border-radius:8px;box-sizing:border-box}'

    + '.bf-ueber-diagramme{display:grid;grid-template-columns:repeat(auto-fit,minmax(330px,1fr));gap:12px}'
    + '.bf-diagramm{border:1px solid var(--line,#dde5ec);border-radius:11px;padding:14px 16px;'
    + 'background:var(--card,#fff);min-width:0}'
    + '.bf-diagramm .k{margin:0 0 10px;font-size:12px;font-weight:600;color:var(--muted,#5f7385)}'
    + '.bf-leer{margin:0;font-size:12px;color:var(--muted,#5f7385);line-height:1.45}'
    + '.bf-legende{display:flex;gap:16px;margin:6px 0 0;font-size:11.5px;color:var(--muted,#5f7385)}'
    + '.bf-legende i{display:inline-block;width:9px;height:9px;border-radius:2px;margin-right:5px}'
    + '.bf-anteile{display:flex;flex-direction:column;gap:8px}'
    + '.bf-anteil{display:grid;grid-template-columns:minmax(0,1fr) 110px auto;gap:10px;'
    + 'align-items:center;font-size:12.5px}'
    + '.bf-anteil .t{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}'
    + '.bf-anteil .b{background:rgba(127,127,127,.16);border-radius:4px;height:9px;overflow:hidden}'
    + '.bf-anteil .b i{display:block;height:100%;border-radius:4px}'
    + '.bf-anteil .z{font-variant-numeric:tabular-nums;font-weight:600;text-align:right;'
    + 'white-space:nowrap}'
    /* V215: Die Verlaeufe klebten an der Arbeitsliste darueber. */
    + '.bf-ueber-bilder{margin-top:26px}'

    /* ===== V220: der siebte Reiter „Controlling". Er borgt sich Kacheln, Karten und Balken
       der Uebersicht und ergaenzt nur, was es dort nicht gibt: geteilte Kacheln mit einer
       eigenen Zeile fuer fehlende Angaben, eine Tabelle und einen Warnkasten. ===== */
    + '.bf-controlling{display:block}'
    + '.bf-ctl-kopf{margin:0 0 12px}'
    + '.bf-ctl-kopf .bf-ueber-titel{margin:0 0 3px}'
    + '.bf-ctl-hinweis{margin:0;font-size:12px;line-height:1.45;color:var(--muted,#5f7385)}'
    /* Der Hinweis auf eine unvollstaendige Auswertung steht bewusst UEBER den Zahlen und in
       Warnfarbe: eine halbe Auslastung, die wie eine ganze aussieht, ist schlimmer als keine. */
    + '.bf-ctl-warnbox{margin:0 0 16px;padding:10px 13px;border:1px solid #d8b45e;'
    + 'border-radius:9px;background:#fdf6e3;color:#7a5a12;font-size:12.5px;font-weight:600;'
    + 'line-height:1.45}'
    + '.bf-ctl-liste{list-style:none;margin:6px 0 0;padding:0;display:flex;flex-direction:column;gap:4px}'
    + '.bf-ctl-liste li{display:flex;justify-content:space-between;align-items:baseline;gap:12px;'
    + 'font-size:12.5px}'
    + '.bf-ctl-liste b{font-variant-numeric:tabular-nums;font-weight:700}'
    + '.bf-ctl-fehlt{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:9px 0 0;'
    + 'font-size:11.5px;color:var(--muted,#5f7385)}'
    + '.bf-ctl-fehlt.an{color:#a3302a;font-weight:700}'
    + '.bf-ctl-fehlt .bf-ueber-knopf{min-height:26px;padding:3px 9px;font-size:11.5px}'
    + '.bf-ctl-abschnitt{margin-top:24px}'
    + '.bf-ctl-tabwrap{overflow-x:auto;border:1px solid var(--line,#dde5ec);border-radius:11px;'
    + 'background:var(--card,#fff)}'
    + '.bf-ctl-tab{width:100%;border-collapse:collapse;font-size:12.5px}'
    + '.bf-ctl-tab th,.bf-ctl-tab td{padding:7px 12px;text-align:left;white-space:nowrap;'
    + 'border-bottom:1px solid var(--line,#dde5ec)}'
    + '.bf-ctl-tab thead th{font-size:11.5px;font-weight:700;color:var(--muted,#5f7385);'
    + 'background:rgba(127,127,127,.07)}'
    + '.bf-ctl-tab tbody tr:last-child td{border-bottom:0}'
    + '.bf-ctl-tab .num{text-align:right;font-variant-numeric:tabular-nums}'
    + '.bf-ctl-tab .weich{color:var(--muted,#5f7385);font-weight:400}'
    + '.bf-ctl-meld{max-width:680px;margin:8px 0 0;padding:16px 18px;border-radius:11px;'
    + 'border:1px solid var(--line,#dde5ec);background:var(--card,#fff)}'
    + '.bf-ctl-meld strong{display:block;margin:0 0 6px;font-size:14px}'
    + '.bf-ctl-meld p{margin:0;font-size:12.5px;line-height:1.5;color:var(--muted,#5f7385)}';
    document.head.appendChild(s);
  }

  function leisteHTML(){
    var h = '<div class="bf-reiter" role="tablist">';
    for(var i=0;i<REITER.length;i++){
      var r = REITER[i];
      /* Ein Reiter ohne Recht wird gar nicht erst gezeichnet - er waere sonst ein Knopf,
         der nur eine Absage holt. */
      if(r.darf && !r.darf()) continue;
      h += '<button type="button" role="tab" data-bf="' + r.id + '"'
        +  ' aria-selected="' + (r.id===gewaehlt ? 'true':'false') + '"'
        +  ' class="' + (r.id===gewaehlt ? 'bf-an':'') + '">' + r.text + '</button>';
    }
    return h + '</div>';
  }

  /* ---------- Punkt 1: gemeinsame Filterleiste ----------
     Sie gehoert in DIESEN Block, direkt unter die Reiter: dann steht sie immer an derselben
     Stelle und uebersteht das Neuzeichnen ueber denselben Beobachter. Gefiltert wird hier
     NICHTS - die Leiste liest den Stand der jeweiligen Seite und reicht die Auswahl an deren
     vorhandene Setzer durch. */
  var filterStand = null;   /* zuletzt gebautes Markup - siehe filterEinsetzen() */

  function bfText(s){ return window.esc ? window.esc(s==null?'':String(s)) : String(s==null?'':s); }
  function bfAttr(s){ return window.escAttr ? window.escAttr(s==null?'':String(s)) : String(s==null?'':s); }

  function filterFelder(){
    /* Punkt 3: Der Ueberblick zaehlt alles und filtert nichts. */
    if(gewaehlt === 'uebersicht') return [];
    /* V220: Das Controlling ebenso. Es wertet ALLE Faelle des Bueros aus - eine Auswahl oben
       wuerde eine Teilmenge suggerieren, die es hier bewusst nicht gibt. Bleibt es dabei, muss
       auch folgtDemFilter() weiter false sagen; beides gehoert zusammen. */
    if(gewaehlt === 'controlling') return [];
    /* V215/V216: Die Planung filtert nach Zeitraum. Sichtbar, sobald es ueberhaupt einmalige
       Posten gibt - undatierte bilden dabei den Zeitraum „ohne Datum". Nur wenn es gar keine
       einmaligen Posten gibt, bleibt das Feld weg; dann haette es wirklich nichts zu tun. */
    if(gewaehlt === 'planung'){
      var pf = (typeof window.__financePlanFilterState === 'function') ? window.__financePlanFilterState() : null;
      if(!pf) return [];
      var jahre = pf.jahre || [];
      if(!jahre.length && !pf.ohneDatum) return [];
      var werte = [{ wert:'alle', text:'Alle' }].concat(jahre.map(function(j){ return { wert:j, text:j }; }));
      if(pf.ohneDatum) werte.push({ wert:'ohne', text:'ohne Datum' });
      return [{ name:'planJahr', text:'Zeitraum', werte:werte, gewaehlt:pf.jahr || 'alle' }];
    }
    if(gewaehlt === 'konten'){
      var b = (typeof window.__bankFilter === 'function') ? window.__bankFilter() : null;
      if(!b) return [];
      var konten = [{ wert:'', text:'Alle Konten' }].concat((b.konten||[]).map(function(k){
        return { wert:k.iban, text:k.label };
      }));
      /* Offene Entscheidung vom 01.08.2026: ob „Jahr" auch fuer die Kontoumsaetze gelten soll,
         ist nicht beantwortet. Bis dahin behalten die Konten ihren eigenen Zeitraum und die
         Jahr-Auswahl bleibt hier weg - ein sichtbarer Filter, der nichts tut, waere schlimmer. */
      return [
        { name:'bankKonto',    text:'Konto',    werte:konten, gewaehlt:b.konto||'' },
        { name:'bankZeitraum', text:'Zeitraum', werte:(b.zeitraeume||[]).map(function(z){ return { wert:z.wert, text:z.label }; }), gewaehlt:b.zeitraum||'6m' }
      ];
    }
    var f = (typeof window.__financeFilterState === 'function') ? window.__financeFilterState() : null;
    if(!f) return [];
    var felder = [];
    /* Konto wirkt in den Buchungen (t.konto) und in den Kontoauszuegen (s.konto).
       Belege tragen KEIN Konto - dort wird das Feld deshalb nicht angeboten. */
    if(gewaehlt === 'buchungen' || gewaehlt === 'auszuege'){
      felder.push({ name:'finKonto', text:'Konto', werte:[
        { wert:'alle', text:'Alle' }, { wert:'geschaeftlich', text:'Geschäftlich' }, { wert:'privat', text:'Privat' }
      ], gewaehlt:f.konto||'alle' });
    }
    felder.push({ name:'finJahr', text:'Jahr',
      werte:[{ wert:'alle', text:'Alle' }].concat((f.jahre||[]).map(function(j){ return { wert:j, text:j }; })),
      gewaehlt:f.jahr||'alle' });
    /* Status nur in den Buchungen - Entwurf vom 01.08.2026. */
    if(gewaehlt === 'buchungen'){
      felder.push({ name:'finStatus', text:'Status', werte:[
        { wert:'alle', text:'Alle' }, { wert:'offen', text:'Offen' },
        { wert:'zugeordnet', text:'Zugeordnet' }, { wert:'privatverdacht', text:'Privatverdacht' }
      ], gewaehlt:f.status||'alle' });
    }
    return felder;
  }

  /* ---------- Punkt 5: Sammelmenue der Ausgaben und ⋯ fuer zerstoerende Wege ----------
     Es wird KEIN neuer Ausgeber gebaut. Das Menue ruft genau die, die es schon gibt, und
     zeigt je Reiter nur die, die auch erreichbar sind. */
  var offeneAusgaben = [], offeneWege = [], offeneAktionen = [];

  /* V213: Handlungen, die neben den Export gehoeren statt in ein Klappmenue. „Umsätze
     abrufen" ist der Hauptgriff der Konten-Seite und stand bisher unten im Kopf der
     Bankansicht - dort, wo ihn die gemeinsame Leiste ueberdeckt hat. */
  function aktionEintraege(){
    var b = window.__bank || {};
    if(gewaehlt === 'konten' && typeof b.sync === 'function')
      return [{ text:'Umsätze abrufen', tu:function(){ window.__bank.sync(); } }];
    return [];
  }

  function exportEintraege(){
    var b = window.__bank || {};
    var listen = {
      konten: [
        { text:'Umsätze (PDF)',                 kann:!!b.downloadUmsaetze,       tu:function(){ window.__bank.downloadUmsaetze('pdf'); } },
        { text:'Umsätze (CSV)',                 kann:!!b.downloadUmsaetze,       tu:function(){ window.__bank.downloadUmsaetze('csv'); } },
        { text:'Überweisungen (PDF)',           kann:!!b.downloadUeberweisungen, tu:function(){ window.__bank.downloadUeberweisungen('pdf'); } },
        { text:'Überweisungen (CSV)',           kann:!!b.downloadUeberweisungen, tu:function(){ window.__bank.downloadUeberweisungen('csv'); } },
        { text:'Intervall-Überweisungen (PDF)', kann:!!b.downloadIntervalle,     tu:function(){ window.__bank.downloadIntervalle('pdf'); } },
        { text:'Intervall-Überweisungen (CSV)', kann:!!b.downloadIntervalle,     tu:function(){ window.__bank.downloadIntervalle('csv'); } }
      ],
      buchungen: [
        { text:'Buchungsliste (PDF)',   kann:typeof window.__financeExportBookingListPdf==='function',  tu:function(){ window.__financeExportBookingListPdf(); } },
        { text:'Buchungsliste (Excel)', kann:typeof window.__financeExportBookingListXlsx==='function', tu:function(){ window.__financeExportBookingListXlsx(); } }
      ],
      belege: [
        { text:'Belegesammlung (PDF)',   kann:typeof window.__financeExportReceiptCollectionPdf==='function',  tu:function(){ window.__financeExportReceiptCollectionPdf(); } },
        { text:'Belegesammlung (Excel)', kann:typeof window.__financeExportReceiptCollectionXlsx==='function', tu:function(){ window.__financeExportReceiptCollectionXlsx(); } }
      ],
      planung: [
        { text:'Planung (Excel)', kann:typeof window.__financeExport==='function', tu:function(){ window.__financeExport(); } }
      ],
      /* V220: Das Controlling bringt seine beiden Ausgeber selbst mit - es gibt keine
         vorhandene Ansicht, deren Ausgabe man hier nur aufrufen koennte. Angeboten werden sie,
         sobald der Serverbetrieb laeuft; ob die Zahlen schon da sind, prueft ctlExport() beim
         Klick. Ein Menuepunkt, der je nach Ladezustand verschwindet, waere unruhiger als eine
         ehrliche Meldung. */
      controlling: [
        { text:'Controlling (PDF)',   kann:!ctlLokal(), tu:function(){ ctlExport('pdf');  } },
        { text:'Controlling (Excel)', kann:!ctlLokal(), tu:function(){ ctlExport('xlsx'); } }
      ]
    };
    return (listen[gewaehlt] || []).filter(function(e){ return e.kann; });
  }

  function wegEintraege(){
    var wahl = typeof window.__financeDeleteSelected === 'function';
    var listen = {
      buchungen: [
        { text:'Als privat markierte Buchungen löschen', kann:typeof window.__financeDeleteAllPrivateSuspects==='function', tu:function(){ window.__financeDeleteAllPrivateSuspects(); } },
        { text:'Ausgewählte Buchungen löschen',          kann:wahl, tu:function(){ window.__financeDeleteSelected('buchungen'); } }
      ],
      belege:   [{ text:'Ausgewählte Belege löschen',         kann:wahl, tu:function(){ window.__financeDeleteSelected('belege'); } }],
      auszuege: [{ text:'Ausgewählte Kontoauszüge löschen',   kann:wahl, tu:function(){ window.__financeDeleteSelected('kontoauszuege'); } }]
    };
    return (listen[gewaehlt] || []).filter(function(e){ return e.kann; });
  }

  /* Punkt 5, bewusst beantwortet: Die vorhandenen Ausgeber der drei Listenreiter bauen ihre
     Ausgabe aus GENAU der gefilterten Liste, die auch auf dem Schirm steht - anders als bei
     der Handkasse (v205), wo Exporte dem Jahresfilter ausdruecklich NICHT folgen. Das bleibt
     so, denn der Bauplan verlangt „es liefert, was der offene Reiter zeigt". Damit daraus
     niemand eine vollstaendige Liste ablieet, sagt es das Menue ausdruecklich. */
  function folgtDemFilter(){
    /* V220: Das Controlling hat keine Filterleiste (siehe filterFelder) und gibt darum IMMER
       alle Faelle aus. Ausdruecklich hier vermerkt, damit ein spaeter nachgeruesteter Filter
       nicht stillschweigend die Fusszeile des Menues zur Luege macht. */
    if(gewaehlt === 'controlling') return false;
    return gewaehlt === 'konten' || gewaehlt === 'buchungen' || gewaehlt === 'belege';
  }

  function menueHTML(){
    var aus = exportEintraege(), weg = wegEintraege(), akt = aktionEintraege();
    offeneAusgaben = aus; offeneWege = weg; offeneAktionen = akt;
    if(!aus.length && !weg.length && !akt.length) return '';
    var h = '<div class="bf-menue-gruppe">';
    for(var a=0;a<akt.length;a++)
      h += '<button type="button" class="bf-aktion" data-bf-tu="' + a + '">'
        +  bfText(akt[a].text) + '</button>';
    if(aus.length){
      /* Der Pfeil war ein Schriftzeichen (⌄) und sass je nach Schrift schief. Jetzt ein
         eigenes Zeichen, das sich beim Aufklappen dreht. */
      h += '<details class="bf-menue"><summary>Export'
        +  '<svg class="bf-pfeil" viewBox="0 0 24 24" fill="none" stroke="currentColor"'
        +  ' stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">'
        +  '<polyline points="6 9 12 15 18 9"></polyline></svg></summary>'
        +  '<div class="bf-menue-tafel">';
      for(var i=0;i<aus.length;i++)
        h += '<button type="button" data-bf-aus="' + i + '">' + bfText(aus[i].text) + '</button>';
      h += '<p class="bf-menue-fuss">' + (folgtDemFilter()
        ? 'Ausgegeben wird, was dieser Reiter gerade zeigt – der eingestellte Filter gilt mit.'
        : 'Ausgegeben werden alle Posten, unabhängig von der Ansicht.') + '</p>';
      h += '</div></details>';
    }
    if(weg.length){
      h += '<details class="bf-menue"><summary>⋯</summary><div class="bf-menue-tafel">';
      for(var j=0;j<weg.length;j++)
        h += '<button type="button" class="bf-menue-warnung" data-bf-weg="' + j + '">'
          +  bfText(weg[j].text) + '</button>';
      h += '</div></details>';
    }
    return h + '</div>';
  }

  function filterHTML(){
    var felder = filterFelder();
    var menues = menueHTML();
    if(!felder.length && !menues) return '';
    var h = '<div class="bf-filter">';
    for(var i=0;i<felder.length;i++){
      var fe = felder[i];
      h += '<label>' + bfText(fe.text) + ' <select data-bf-filter="' + bfAttr(fe.name) + '">';
      for(var j=0;j<fe.werte.length;j++){
        var w = fe.werte[j];
        h += '<option value="' + bfAttr(w.wert) + '"'
           + (String(w.wert) === String(fe.gewaehlt) ? ' selected' : '')
           + '>' + bfText(w.text) + '</option>';
      }
      h += '</select></label>';
    }
    return h + menues + '</div>';
  }

  function filterSetzen(name, wert){
    if(name === 'bankKonto'){    if(window.__bank && window.__bank.konto)    window.__bank.konto(wert);    return; }
    if(name === 'bankZeitraum'){ if(window.__bank && window.__bank.zeitraum) window.__bank.zeitraum(wert); return; }
    if(name === 'finKonto'  && typeof window.__financeFilterKonto  === 'function'){ window.__financeFilterKonto(wert);  return; }
    if(name === 'finJahr'   && typeof window.__financeFilterYear   === 'function'){ window.__financeFilterYear(wert);   return; }
    if(name === 'finStatus' && typeof window.__financeFilterStatus === 'function'){ window.__financeFilterStatus(wert); return; }
    if(name === 'planJahr' && typeof window.__financePlanFilterYear === 'function'){ window.__financePlanFilterYear(wert); return; }
  }

  function filterEinsetzen(koerper){
    var alt = koerper.querySelector(':scope > .bf-filter');
    var html = filterHTML();
    if(!html){ if(alt){ alt.remove(); filterStand = null; } return; }
    /* Unveraendert heisst: nicht anfassen. Jede Aenderung an #modalBody weckt den Beobachter,
       der wieder hier landet - ein bedingungsloses Ersetzen drehte sich endlos im Kreis. */
    if(alt && filterStand === html) return;
    var huelle = document.createElement('div');
    huelle.innerHTML = html;
    var neu = huelle.firstElementChild;
    neu.addEventListener('change', function(ev){
      var s = ev.target && ev.target.closest ? ev.target.closest('select[data-bf-filter]') : null;
      if(!s) return;
      filterSetzen(s.getAttribute('data-bf-filter'), s.value);
    });
    neu.addEventListener('click', function(ev){
      var z = ev.target && ev.target.closest
        ? ev.target.closest('button[data-bf-aus],button[data-bf-weg],button[data-bf-tu]') : null;
      if(!z) return;
      ev.preventDefault(); ev.stopPropagation();
      /* das zugehoerige <details> zuklappen - sonst bleibt die Tafel ueber der Liste stehen */
      var tafel = z.parentNode, klappe = tafel && tafel.parentNode;
      if(klappe && 'open' in klappe) klappe.open = false;
      var i = z.getAttribute('data-bf-aus');
      if(i !== null && offeneAusgaben[Number(i)]){ offeneAusgaben[Number(i)].tu(); return; }
      var j = z.getAttribute('data-bf-weg');
      if(j !== null && offeneWege[Number(j)]){ offeneWege[Number(j)].tu(); return; }
      var t = z.getAttribute('data-bf-tu');
      if(t !== null && offeneAktionen[Number(t)]) offeneAktionen[Number(t)].tu();
    });
    filterStand = html;
    if(alt){ koerper.replaceChild(neu, alt); return; }
    var reiter = koerper.querySelector(':scope > .bf-reiter');
    koerper.insertBefore(neu, reiter ? reiter.nextSibling : koerper.firstChild);
  }

  /* ---------- Punkt 3: „Was liegt an" ----------
     Drei Zahlen, je aus einer Liste, die ohnehin geladen wird. Gezaehlt wird NICHT hier,
     sondern in den beiden Modulen selbst (window.__financeOffenZaehlen / __bankOffenZaehlen) -
     dort, wo die Listen liegen. Diese Seite stellt sie nur dar. */
  /* V213: drei Kacheln mit den Zahlen, die man beim Aufschlagen sehen will, darunter die
     Arbeitsliste. Beides kommt aus den beiden Zaehlern - hier wird nur dargestellt. */
  var UEBER_KACHELN = [
    { feld:'saldo',         titel:'Bürokonten',          art:'geld', hinweis:'Summe der verbundenen Konten' },
    { feld:'planungBilanz', titel:'Monatliche Bilanz',   art:'geld', hinweis:'laufende Posten aus der Planung' },
    { feld:'umsatzAnzahl',  titel:'Umsätze im Zeitraum', art:'zahl', hinweis:'im eingestellten Zeitraum der Konten' }
  ];
  var UEBER_ZEILEN = [
    { feld:'belegeOhneBuchung',  text:'Belege ohne zugeordnete Buchung',             ziel:'belege'    },
    { feld:'buchungenOhneBeleg', text:'Buchungen ohne Beleg',                        ziel:'buchungen' },
    { feld:'auszuegeBereit',     text:'Kontoauszüge, die auf die KI-Analyse warten', ziel:'auszuege'  },
    { feld:'belegeOcrFehler',    text:'Belege mit fehlgeschlagener Texterkennung',   ziel:'belege'    },
    { feld:'privatMarkiert',     text:'Als privat markierte Buchungen',              ziel:'buchungen' },
    { feld:'zurFreigabe',        text:'Überweisungen zur Freigabe',                  ziel:'konten'    },
    { feld:'freigegeben',        text:'Freigegeben, noch nicht eingereicht',         ziel:'konten'    },
    { feld:'belegeUnvollstaendig',   text:'Belege ohne Aussteller oder Betrag',      ziel:'belege'    },
    { feld:'buchungenOhneGegenpart', text:'Buchungen ohne Empfänger/Sender',         ziel:'buchungen' },
    { feld:'auszuegeFehler',         text:'Kontoauszüge mit fehlgeschlagener Analyse', ziel:'auszuege' },
    { feld:'planungOhneGegenpart',   text:'Planungsposten ohne Empfänger/Sender',    ziel:'planung'   },
    { feld:'planungOhneDatum',       text:'Einmalige Posten ohne Datum',             ziel:'planung'   }
  ];
  var FINANZ_FELDER = ['belegeOhneBuchung','buchungenOhneBeleg','auszuegeBereit','belegeOcrFehler','privatMarkiert','planungBilanz',
    'belegeUnvollstaendig','buchungenOhneGegenpart','auszuegeFehler','planungOhneGegenpart','planungOhneDatum',
    'monate','buchungStatus','belegStand','topAusgaben'];
  var BANK_FELDER   = ['zurFreigabe','freigegeben','saldo','konten','umsatzAnzahl'];
  function bfGeld(v){
    if(typeof window.fmtEuro === 'function') return window.fmtEuro(v);
    return (Number(v)||0).toLocaleString('de-DE',{minimumFractionDigits:2,maximumFractionDigits:2}) + ' €';
  }

  /* ---------- V214: Statistiken und Verlaeufe ----------
     Eigene, kleine Zeichner: die des Banken-Bausteins liegen in dessen Block und ueberqueren
     die Blockgrenze nicht. Gezeichnet wird nur, was die Zaehler liefern. */
  var GRUEN = '#2f9e63', ROT = '#c2584e', BLAU = '#3f7cb3', GRAU = '#93a6b5';

  function bfLeer(text){ return '<p class="bf-leer">' + bfText(text) + '</p>'; }

  /* V220: zweiter, freiwilliger Beschriftungssatz. Ohne ihn verhaelt sich der Zeichner exakt
     wie bisher; das Controlling zeichnet damit Zu- und Abgaenge, ohne dass daneben ein zweiter
     Balkenzeichner mit denselben 30 Zeilen entsteht. */
  function bfSvgMonate(monate, beschriftung){
    var bs = beschriftung || {};
    var textEin  = bs.ein  || 'Einnahmen';
    var textAus  = bs.aus  || 'Ausgaben';
    var textBild = bs.bild || 'Einnahmen und Ausgaben je Monat';
    var textLeer = bs.leer || 'Noch keine Buchungen mit Datum - sobald welche da sind, steht hier der Verlauf.';
    if(!monate) return bfLeer('wird geholt …');
    if(!monate.length) return bfLeer(textLeer);
    var w = 520, hh = 150, pl = 10, pr = 10, pt = 12, pb = 22;
    var max = 1, i;
    for(i=0;i<monate.length;i++) max = Math.max(max, monate[i].ein, monate[i].aus);
    var bw = (w - pl - pr) / monate.length;
    var s = '';
    for(i=0;i<monate.length;i++){
      var m = monate[i], x = pl + i * bw;
      var he = (hh - pt - pb) * ((Number(m.ein)||0) / max);
      var ha = (hh - pt - pb) * ((Number(m.aus)||0) / max);
      s += '<rect x="' + (x + bw*0.16).toFixed(1) + '" y="' + ((hh-pb) - he).toFixed(1)
        +  '" width="' + (bw*0.30).toFixed(1) + '" height="' + Math.max(1, he).toFixed(1)
        +  '" rx="2" fill="' + GRUEN + '"></rect>';
      s += '<rect x="' + (x + bw*0.54).toFixed(1) + '" y="' + ((hh-pb) - ha).toFixed(1)
        +  '" width="' + (bw*0.30).toFixed(1) + '" height="' + Math.max(1, ha).toFixed(1)
        +  '" rx="2" fill="' + ROT + '"></rect>';
      s += '<text x="' + (x + bw/2).toFixed(1) + '" y="' + (hh-6)
        +  '" fill="#7b8fa0" font-size="10" text-anchor="middle">' + bfText(m.label) + '</text>';
    }
    return '<svg viewBox="0 0 ' + w + ' ' + hh + '" role="img"'
      +  ' aria-label="' + bfAttr(textBild) + '" style="width:100%;height:auto">'
      +  '<line x1="' + pl + '" y1="' + (hh-pb) + '" x2="' + (w-pr) + '" y2="' + (hh-pb)
      +  '" stroke="#dbe6ee"></line>' + s + '</svg>'
      +  '<p class="bf-legende"><span><i style="background:' + GRUEN + '"></i>' + bfText(textEin) + '</span>'
      +  '<span><i style="background:' + ROT + '"></i>' + bfText(textAus) + '</span></p>';
  }

  /* Waagerechte Anteilsbalken - fuer Verhaeltnisse lesbarer als ein Tortenstueck. */
  function bfAnteile(teile, leerText, alsGeld){
    if(!teile) return bfLeer('wird geholt …');
    var max = 0, i;
    for(i=0;i<teile.length;i++) max = Math.max(max, Number(teile[i].wert)||0);
    if(!max) return bfLeer(leerText);
    var h = '<div class="bf-anteile">';
    for(i=0;i<teile.length;i++){
      var t = teile[i], v = Number(t.wert)||0;
      h += '<div class="bf-anteil"><span class="t">' + bfText(t.text) + '</span>'
        +  '<span class="b"><i style="width:' + Math.round(v/max*100) + '%;background:'
        +  (t.farbe || BLAU) + '"></i></span>'
        +  '<span class="z">' + bfText(alsGeld ? bfGeld(v) : String(v)) + '</span></div>';
    }
    return h + '</div>';
  }

  function bfKarte(titel, inhalt){
    return '<div class="bf-diagramm"><p class="k">' + bfText(titel) + '</p>' + inhalt + '</div>';
  }

  function bfBilderHTML(stand){
    var bs = stand ? stand.buchungStatus : null;
    var be = stand ? stand.belegStand : null;
    var ta = stand ? stand.topAusgaben : null;
    return '<div class="bf-ueber-bilder"><p class="bf-ueber-titel">Zahlen und Verläufe</p>'
      + '<div class="bf-ueber-diagramme">'
      + bfKarte('Einnahmen und Ausgaben je Monat', bfSvgMonate(stand ? stand.monate : null))
      + bfKarte('Buchungen nach Stand', bfAnteile(bs ? [
          { text:'Offen',          wert:bs.offen,      farbe:'#d9a441' },
          { text:'Zugeordnet',     wert:bs.zugeordnet, farbe:GRUEN },
          { text:'Ignoriert',      wert:bs.ignoriert,  farbe:GRAU },
          { text:'Privatverdacht', wert:bs.privat,     farbe:ROT }
        ] : null, 'Noch keine Buchungen erfasst.'))
      + bfKarte('Belege', bfAnteile(be ? [
          { text:'Zugeordnet',              wert:be.zugeordnet, farbe:GRUEN },
          { text:'Ohne Buchung',            wert:be.offen,      farbe:'#d9a441' },
          { text:'Erkennung fehlgeschlagen',wert:be.fehler,     farbe:ROT }
        ] : null, 'Noch keine Belege hochgeladen.'))
      + bfKarte('Größte laufende Ausgaben (monatlich)', bfAnteile(ta ? ta.map(function(x){
          return { text:x.posten, wert:x.betrag, farbe:ROT };
        }) : null, 'In der Planung stehen noch keine laufenden Ausgaben.', true))
      + '</div></div>';
  }
  var ueberblickLauf = 0;

  function ueberblickHTML(stand){
    var h = '<div class="bf-ueber-kacheln">';
    for(var k=0;k<UEBER_KACHELN.length;k++){
      var ka = UEBER_KACHELN[k];
      var kw = stand ? stand[ka.feld] : undefined;
      var kt, kc = '';
      if(kw === undefined) kt = '…';
      else if(kw === null) kt = '—';
      else if(ka.art === 'geld'){ kt = bfGeld(kw); kc = Number(kw) < 0 ? ' neg' : (Number(kw) > 0 ? ' pos' : ''); }
      else kt = String(kw);
      h += '<div class="bf-ueber-kachel"><p class="k">' + bfText(ka.titel) + '</p>'
        +  '<p class="w' + kc + '">' + bfText(kt) + '</p>'
        +  '<p class="h">' + bfText(ka.hinweis) + '</p></div>';
    }
    h += '</div><p class="bf-ueber-titel">Was liegt an</p><div class="bf-ueber-raster">';
    for(var i=0;i<UEBER_ZEILEN.length;i++){
      var z = UEBER_ZEILEN[i];
      var wert = stand ? stand[z.feld] : undefined;
      /* Drei Zustaende, bewusst unterscheidbar: noch am Holen, nicht ermittelbar, Zahl.
         Eine „0" fuer „weiss ich nicht" waere die gefaehrlichste Anzeige von allen. */
      var zahl = (wert === undefined) ? '…' : (wert === null ? '—' : String(wert));
      var still = (wert === undefined || wert === null || wert === 0) ? ' bf-ueber-null' : '';
      h += '<div class="bf-ueber-zeile">'
        +  '<span class="bf-ueber-zahl' + still + '">' + zahl + '</span>'
        +  '<span class="bf-ueber-text">' + bfText(z.text)
        +  (wert === null ? ' <span class="bf-ueber-null">(nicht abrufbar)</span>' : '')
        +  '</span>'
        +  '<button type="button" class="bf-ueber-knopf" data-bf-ziel="' + bfAttr(z.ziel) + '">Ansehen</button>'
        +  '</div>';
    }
    h += '</div>';
    if(stand && stand.fehler){
      h += '<div class="bf-ueber-fehler">Beim Zählen ist etwas schiefgegangen: '
        +  bfText(stand.fehler) + '</div>';
    }
    h += bfBilderHTML(stand);
    return h;
  }

  function ueberblickZeigen(){
    var modal = document.getElementById('modal');
    if(modal) modal.classList.remove('hidden');
    var titel = document.getElementById('modalTitle');
    if(titel) titel.textContent = 'Bürofinanzen';
    var koerper = document.getElementById('modalBody');
    if(!koerper) return;
    var huelle = document.createElement('div');
    huelle.innerHTML = '<div class="bf-ueberblick">' + ueberblickHTML(null) + '</div>';
    var sicht = huelle.firstElementChild;
    sicht.addEventListener('click', function(ev){
      var b = ev.target && ev.target.closest ? ev.target.closest('button[data-bf-ziel]') : null;
      if(!b) return;
      ev.preventDefault(); ev.stopPropagation();
      waehle(b.getAttribute('data-bf-ziel'));
    });
    koerper.innerHTML = '';
    if(bfmMobile())bfmFrame(sicht,'uebersicht');else koerper.appendChild(sicht);
    ueberblickFuellen();
  }

  function ueberblickFuellen(){
    var lauf = ++ueberblickLauf;   /* ein spaeterer Aufruf gewinnt - keine alten Zahlen */
    var stand = {};
    function zeichnen(){
      if(lauf !== ueberblickLauf) return;
      var koerper = document.getElementById('modalBody');
      var sicht = koerper ? koerper.querySelector(':scope > .bf-ueberblick, .finance-hub-mobile .bf-ueberblick') : null;
      if(sicht) sicht.innerHTML = ueberblickHTML(stand);
    }
    function scheitern(e){
      stand.fehler = String((e && e.message) || e || 'unbekannter Fehler');
      zeichnen();
    }
    function uebernehmen(felder, r){
      for(var i=0;i<felder.length;i++){
        var w = r ? r[felder[i]] : undefined;
        stand[felder[i]] = (w === undefined) ? null : w;
      }
    }
    if(typeof window.__financeOffenZaehlen === 'function'){
      window.__financeOffenZaehlen().then(function(r){ uebernehmen(FINANZ_FELDER, r); zeichnen(); },
        function(e){ uebernehmen(FINANZ_FELDER, null); scheitern(e); });
    }else{ uebernehmen(FINANZ_FELDER, null); }
    if(typeof window.__bankOffenZaehlen === 'function'){
      window.__bankOffenZaehlen().then(function(r){ uebernehmen(BANK_FELDER, r); zeichnen(); },
        function(e){ uebernehmen(BANK_FELDER, null); scheitern(e); });
    }else{ uebernehmen(BANK_FELDER, null); }
    zeichnen();
  }

  /* ================== V220 (25.08.2026): der Reiter „Controlling" ==================
     Er beantwortet die wirtschaftliche Frage des Bueros: wie viele Betreuungen laufen, was
     tragen sie nach VBVG im Monat, wie verteilen sie sich auf die Betreuer, wie alt ist der
     Bestand und wie viel kommt nach bzw. faellt weg. Die Zahlen kommen aus GET /api/controlling;
     der Server liefert nur die vier Dimensionen je Fall, gerechnet wird hier - mit REM_RATES,
     der einen Satztabelle der Datei (ueber window.__remRates lesbar gemacht).

     Zwei Grundsaetze bestimmen den ganzen Block:
     1. Eine fehlende Angabe ist NIE eine 0. Faelle ohne Verguetungsstufe, Vermoegensstatus,
        Wohnform oder lesbares Anfangsdatum landen in einer eigenen Zeile „Angabe fehlt" mit
        Weg in die Datenadministration - sie verschwinden nicht stillschweigend in einer Kachel
        und sie senken keine Summe.
     2. Eine unvollstaendige Auswertung sagt das ueber ihrer ersten Zahl. Wer nur einen Teil der
        Faelle sehen darf, bekommt keine Auslastung, die wie die des ganzen Bueros aussieht. */

  var ctlLauf = 0;          /* wie ueberblickLauf: ein spaeterer Abruf gewinnt */
  var ctlStand = null;      /* Ergebnis des letzten Abrufs - auch die Ausgabe liest daraus */
  var ctlPersonen = {};     /* Personenschluessel -> Person (nur fuer Name und Stundenumfang) */
  var CTL_MON = ['Jan','Feb','Mrz','Apr','Mai','Jun','Jul','Aug','Sep','Okt','Nov','Dez'];
  var CTL_WOHN  = { S:'stationär', A:'andere Wohnform' };
  var CTL_VERM  = { M:'mittellos', NM:'nicht mittellos' };
  var CTL_STUFE = { '1':'Stufe 1', '2':'Stufe 2' };

  /* Recht viewControlling. Admins umgehen jedes Recht - das entscheidet ohnehin der Server,
     hier wird es nur gespiegelt. Kennt der Client die Flagge NICHT (aeltere Sitzung, Anmeldung
     noch nicht durch), wird bewusst NICHT ausgeblendet: dann faellt die Entscheidung am Server,
     und dessen 403 erscheint im Reiter als klarer Satz. Nur ein ausdrueckliches false blendet aus. */
  function darfControlling(){
    try{
      var u = window.__currentUser;
      if(!u) return true;
      if(u.isAdmin) return true;
      return u.canViewControlling !== false;
    }catch(_e){ return true; }
  }

  function ctlLokal(){
    try{ return !!(window.isBueroLocalMode && window.isBueroLocalMode()); }catch(_e){ return false; }
  }

  /* Der tolerante Datumsleser. parseDateDE() nimmt ausschliesslich TT.MM.JJJJ - fuer den
     eigenen, gepflegten Fall ist das genau richtig, fuer eine bueroweite Auswertung nicht:
     gelesen werden FREMDE Fallakten aus vielen Jahren, in denen auch 1.3.2019, 01.03.19 oder
     2019-03-01 steht. Was hier nicht verstanden wird, gilt als fehlend und wird gezaehlt -
     geraten wird nie. */
  function ctlDatumBauen(jahr, monat, tag){
    if(!jahr || !monat || !tag || monat < 1 || monat > 12 || tag < 1 || tag > 31) return null;
    var d = new Date(jahr, monat - 1, tag, 12);
    return (d.getFullYear() === jahr && d.getMonth() === monat - 1 && d.getDate() === tag) ? d : null;
  }
  function ctlDatum(wert){
    var t = String(wert == null ? '' : wert).trim();
    if(!t) return null;
    var m = /^(\d{1,2})\.(\d{1,2})\.(\d{2}|\d{4})$/.exec(t);
    if(m){
      var j = Number(m[3]);
      if(m[3].length === 2) j += (j <= 69 ? 2000 : 1900);
      return ctlDatumBauen(j, Number(m[2]), Number(m[1]));
    }
    m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t);
    if(m) return ctlDatumBauen(Number(m[1]), Number(m[2]), Number(m[3]));
    return null;
  }

  /* Volle Betreuungsmonate seit Beginn. Bewusst ueber monthBoundary() aus dem Verguetungs-
     Rechenkern: dieselbe Monatsgrenze wie im Antrag, damit Controlling und Abrechnung nicht
     auseinanderlaufen. Fehlt der Rechenkern, wird nichts geschaetzt. */
  function ctlMonate(start, bis){
    if(!start || !bis || bis < start) return null;
    if(typeof monthBoundary !== 'function') return null;
    var n = 0;
    while(n < 1200 && monthBoundary(start, n + 1) <= bis) n++;
    return n;
  }

  /* Monatlicher VBVG-Satz eines Falls. Liefert null, sobald EINE der vier Angaben fehlt.
     Ein stilles 0 € waere hier die gefaehrlichste Zahl von allen - sie sieht aus wie ein
     Ergebnis und ist doch nur eine Luecke. */
  function ctlMonatswert(fall, monat){
    var raten = window.__remRates;
    if(!raten || !fall) return null;
    if(!fall.remStage || !fall.assetStatus || !fall.housingCategory) return null;
    if(monat === null || monat === undefined) return null;
    var satz = raten[fall.remStage + '|' + fall.assetStatus + '|' + fall.housingCategory
      + '|' + (monat < 12 ? 'EARLY' : 'LATE')];
    return (typeof satz === 'number') ? satz : null;
  }

  function ctlStandText(iso){
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
    if(m) return m[3] + '.' + m[2] + '.' + m[1];
    return String(iso || '') || 'unbekannt';
  }
  /* Der Betreuer steht in den Falldaten in mehreren Schreibweisen: als Personenschluessel
     ('anna beispiel', kleingeschrieben), als Altbestand-Objekt {name:'Anna Beispiel'} und als
     alter Freitext. Gruppiert wird deshalb ueber diesen normalisierten Schluessel - sonst
     zerfaellt dieselbe Person in zwei Tabellenzeilen mit getrennten Fallzahlen und Anteilen
     (Befund 25.08.2026). Derselbe Schluessel trifft die Personenkarte, die mit
     norm(Vorname,Nachname) gebaut wird. */
  function ctlBetreuerSchluessel(roh){
    return String(roh == null ? '' : roh).trim().toLocaleLowerCase('de-DE').replace(/\s+/g, ' ');
  }
  /* Angezeigt wird der Klarname der Personenkarte; ist die Person dort nicht bekannt, der
     schoenste vorliegende Rohwert - der normalisierte Schluessel waere kleingeschrieben. */
  function ctlBetreuerName(key, anzeige){
    if(!key) return 'nicht zugeordnet';
    var p = ctlPersonen[key];
    if(p && p.name) return p.name;
    return String(anzeige || key);
  }
  /* Stundenumfang NUR als Anzeige. Es wird ausdruecklich keine Sollzahl daraus abgeleitet -
     wie viele Betreuungen eine halbe Stelle traegt, ist eine fachliche Entscheidung des
     Bueros und keine, die dieses Programm treffen darf. */
  function ctlStunden(key){
    var p = ctlPersonen[key];
    if(!p) return '';
    var v = '';
    try{
      if(typeof window.__qmGetStundenumfang === 'function')
        v = window.__qmGetStundenumfang(p.firstName, p.lastName) || '';
    }catch(_e){}
    if(!v && p.weeklyHours != null && p.weeklyHours !== '') v = p.weeklyHours;
    return v === '' ? '' : String(v);
  }

  /* ---------- Auswertung: aus der Antwort des Servers werden alle Zahlen des Reiters ---------- */
  function ctlAuswerten(daten){
    /* Bezugspunkt ist die TAGESMITTE, nicht der Augenblick des Aufrufs: ctlDatumBauen() und
       monthBoundary() legen jedes gelesene Datum auf 12:00. Mit dem rohen new Date() zaehlte
       ein Fall, dessen Betreuung heute beginnt, vormittags als „Anfangsdatum fehlt“ und
       nachmittags als Monat 0, und der Monatswechsel am Jahrestag kippte erst mittags - zwei
       Controlling-Ausgaben desselben Tages widersprachen sich dann bei gleicher Datenlage. */
    var jetzt = new Date();
    var heute = new Date(jetzt.getFullYear(), jetzt.getMonth(), jetzt.getDate(), 12);
    var alle = (daten && Array.isArray(daten.faelle)) ? daten.faelle : [];
    var a = {
      stand:        (daten && daten.stand) || '',
      vollstaendig: !(daten && daten.vollstaendig === false),
      /* Wurde einem Konto das Fall-Sichtrecht ausdruecklich entzogen, liefert die Route statt
         der Namen das Aktenzeichen. Ohne diesen Hinweis stuende in der Namensspalte eine
         Ersatzbezeichnung, ohne dass jemand wuesste, warum - und die Liste saehe nach einem
         Datenfehler aus statt nach einer Rechteeinstellung. */
      anonymisiert: !!(daten && daten.anonymisiert),
      sichtbar:     alle.length,
      gesamt:       (daten && typeof daten.gesamt === 'number') ? daten.gesamt : alle.length,
      laufend:0, summe:0, mitWert:0, ohneWert:0,
      wohn:  { S:0, A:0, fehlt:0 },
      verm:  { M:0, NM:0, fehlt:0 },
      phase: { EARLY:0, LATE:0, fehlt:0 },
      baender: [0,0,0,0], baenderFehlt:0,
      /* Herkunft der Verguetungsangaben: 'fall' = in den Stammdaten gepflegt, 'antrag' = vom
         Server aus dem letzten Verguetungsantrag zurueckgelesen. Der Unterschied gehoert in die
         Anzeige - eine Auswertung, die stillschweigend aus Formularen schoepft, laedt dazu ein,
         die Stammdaten nie zu pflegen und spaeter zu erschrecken, wenn ein Antrag sie aendert. */
      ausAntrag: 0,
      /* Faelle, deren Betreuung erst noch beginnt - weder laufend noch beendet. */
      kuenftig: 0,
      betreuer: [], zeilen: [], monate: []
    };
    /* Die zwoelf Monatsfaecher fuer Zu- und Abgaenge stehen vorab fest - so bleiben auch
       Monate ohne Bewegung sichtbar, statt aus dem Verlauf zu verschwinden. */
    var faecher = {}, basis = new Date(heute.getFullYear(), heute.getMonth(), 1, 12), i;
    for(i = 11; i >= 0; i--){
      var md = new Date(basis.getFullYear(), basis.getMonth() - i, 1, 12);
      var schl = md.getFullYear() + '-' + String(md.getMonth() + 1);
      var fach = { schluessel:schl, label:CTL_MON[md.getMonth()], ein:0, aus:0 };
      faecher[schl] = fach; a.monate.push(fach);
    }
    function fachSchluessel(d){ return d ? (d.getFullYear() + '-' + String(d.getMonth() + 1)) : ''; }

    var proBetreuer = {};
    alle.forEach(function(f){
      var start = ctlDatum(f && f.startDate), ende = ctlDatum(f && f.endDate);
      /* Ein Enddatum macht die Betreuung erst dann zu einer beendeten, wenn es nicht mehr in
         der Zukunft liegt. Der Aufhebungs- oder Wechselbeschluss wird regelmaessig zu einem
         kuenftigen Stichtag gefasst und ueber den Fallabschluss-Assistenten eingetragen,
         waehrend die Betreuung weiterlaeuft; sie zaehlte dann sofort nicht mehr zum Bestand
         und ihre Pauschale fehlte im Monatswert (Befund 25.08.2026). Ein Enddatum, das sich
         NICHT lesen laesst, gilt weiterhin als beendet - geraten wird auch hier nicht. */
      var beendet = !!(f && String(f.endDate || '').trim()) && !(ende && ende > heute);
      var archiviert = !!(f && f.archived);
      /* Punkt 6 braucht ALLE Faelle (scope=all), die Kacheln nur die laufenden. */
      var ks = fachSchluessel(start); if(faecher[ks]) faecher[ks].ein++;
      var ke = fachSchluessel(ende);  if(faecher[ke]) faecher[ke].aus++;

      /* Ein Beginn in der Zukunft ist kein fehlendes Datum, sondern eine eigene Lage: der
         Beschluss liegt vor, die Betreuung hat nur noch nicht angefangen. Frueher erbten
         solche Faelle die Meldung „Anfangsdatum fehlt“ samt „Pflegen“-Knopf, obwohl es nichts
         zu pflegen gab, und zaehlten zugleich als laufende Betreuung mit. */
      var kuenftig = !archiviert && !beendet && !!start && start > heute;
      var laufend = !archiviert && !beendet && !kuenftig;
      var monat = laufend ? ctlMonate(start, heute) : null;
      var wert  = laufend ? ctlMonatswert(f, monat) : null;

      a.zeilen.push({
        label:      (f && f.label) || '',
        fileNumber: (f && f.fileNumber) || '',
        betreuer:   (f && f.betreuer) || '',
        startDate:  (f && f.startDate) || '',
        endDate:    (f && f.endDate) || '',
        endReason:  (f && f.endReason) || '',
        remStage:        (f && f.remStage) || '',
        assetStatus:     (f && f.assetStatus) || '',
        housingCategory: (f && f.housingCategory) || '',
        laufend: laufend, archiviert: archiviert, kuenftig: kuenftig,
        monat: monat, wert: wert
      });
      if(kuenftig) a.kuenftig++;
      if(!laufend) return;

      a.laufend++;
      /* Nur laufende Faelle zaehlen mit: bei beendeten waere ein Pflegehinweis sinnlos. */
      if(f && f.quelle === 'antrag') a.ausAntrag++;
      if(f.housingCategory === 'S' || f.housingCategory === 'A') a.wohn[f.housingCategory]++;
      else a.wohn.fehlt++;
      if(f.assetStatus === 'M' || f.assetStatus === 'NM') a.verm[f.assetStatus]++;
      else a.verm.fehlt++;
      if(monat === null){ a.phase.fehlt++; a.baenderFehlt++; }
      else{
        a.phase[monat < 12 ? 'EARLY' : 'LATE']++;
        a.baender[monat < 12 ? 0 : (monat < 24 ? 1 : (monat < 48 ? 2 : 3))]++;
      }
      if(wert === null) a.ohneWert++; else { a.summe += wert; a.mitWert++; }

      var roh = String((f && f.betreuer) || '').trim();
      var key = ctlBetreuerSchluessel(roh);
      var b = proBetreuer[key] || (proBetreuer[key] = { key:key, anzeige:roh, faelle:0, summe:0, ohneWert:0 });
      /* Fuer die Anzeige die schoenste vorliegende Schreibweise behalten: der Personenschluessel
         ist kleingeschrieben ('anna beispiel'), der Altbestand traegt meist den Klarnamen. Ist
         die Person keiner Personenkarte zuzuordnen, stuende ihr Name sonst klein in Tabelle,
         PDF und Excel. */
      if(roh && b.anzeige === b.anzeige.toLocaleLowerCase('de-DE')
         && roh !== roh.toLocaleLowerCase('de-DE')) b.anzeige = roh;
      b.faelle++;
      if(wert === null) b.ohneWert++; else b.summe += wert;
    });
    a.betreuer = Object.keys(proBetreuer).map(function(k){ return proBetreuer[k]; });
    /* Nach Monatswert sortiert - danach fragt der Reiter, nicht nach dem Alphabet.
       „nicht zugeordnet" faellt dabei von selbst dorthin, wo es hingehoert. */
    a.betreuer.sort(function(x, y){ return (y.summe - x.summe) || (y.faelle - x.faelle); });
    return a;
  }

  /* ---------- Darstellung ---------- */
  function ctlMeldungHTML(titel, text){
    return '<div class="bf-ctl-meld"><strong>' + bfText(titel) + '</strong><p>' + bfText(text) + '</p></div>';
  }
  function ctlZahl(n){ return bfText(String(n)); }

  /* Eine geteilte Kachel: Hauptzahl, darunter die Aufteilung, darunter die fehlenden Angaben.
     Die dritte Zeile ist der Kern von Punkt 2 - sie darf nie fehlen, auch nicht bei 0. */
  function ctlKachelHTML(titel, hauptzahl, zeilen, fehlt, fehltText, hinweis){
    var h = '<div class="bf-ueber-kachel"><p class="k">' + bfText(titel) + '</p>'
      + '<p class="w">' + bfText(hauptzahl) + '</p>';
    if(hinweis) h += '<p class="h">' + bfText(hinweis) + '</p>';
    if(zeilen && zeilen.length){
      h += '<ul class="bf-ctl-liste">';
      for(var i = 0; i < zeilen.length; i++)
        h += '<li><span>' + bfText(zeilen[i].text) + '</span><b>' + bfText(zeilen[i].wert) + '</b></li>';
      h += '</ul>';
    }
    /* fehltText === null heisst: diese Kachel hat gar keine Angabe, die fehlen koennte
       (die Zahl der laufenden Betreuungen etwa). Nur dann faellt die Zeile weg - sonst steht
       sie auch bei 0 da, damit „keine Luecke" eine gelesene Aussage ist und kein Zufall. */
    if(fehltText === null) return h + '</div>';
    if(fehlt > 0){
      h += '<p class="bf-ctl-fehlt an">' + bfText(fehltText) + ': ' + ctlZahl(fehlt)
        +  ' <button type="button" class="bf-ueber-knopf" data-bf-admin="1">Pflegen</button></p>';
    }else{
      h += '<p class="bf-ctl-fehlt">' + bfText(fehltText) + ': 0</p>';
    }
    return h + '</div>';
  }

  function ctlBetreuerHTML(a){
    if(!a.betreuer.length)
      return '<div class="bf-ctl-tabwrap"><p class="bf-leer" style="padding:14px 16px">'
        + 'Es laufen derzeit keine Betreuungen, die sich einem Betreuer zuordnen liessen.</p></div>';
    var h = '<div class="bf-ctl-tabwrap"><table class="bf-ctl-tab"><thead><tr>'
      + '<th>Betreuer</th><th>Std./Woche</th><th class="num">Fälle</th>'
      + '<th class="num">Monatswert</th><th class="num">Anteil</th></tr></thead><tbody>';
    for(var i = 0; i < a.betreuer.length; i++){
      var b = a.betreuer[i];
      var std = ctlStunden(b.key);
      var anteil = a.summe > 0 ? (Math.round(b.summe / a.summe * 1000) / 10).toFixed(1) + ' %' : '—';
      h += '<tr><td>' + bfText(ctlBetreuerName(b.key, b.anzeige)) + '</td>'
        +  '<td class="weich">' + bfText(std ? (std + ' Std.') : '—') + '</td>'
        +  '<td class="num">' + ctlZahl(b.faelle) + '</td>'
        +  '<td class="num">' + bfText(bfGeld(b.summe))
        +  (b.ohneWert ? ' <span class="weich">(+' + ctlZahl(b.ohneWert) + ' ohne Angaben)</span>' : '')
        +  '</td><td class="num">' + bfText(anteil) + '</td></tr>';
    }
    return h + '</tbody></table></div>';
  }

  function ctlHTML(){
    /* Punkt 8: Ohne Server gibt es keine bueroweiten Falldaten. Lieber ein ehrlicher Satz als
       fuenf Kacheln, die 0 zeigen und damit etwas behaupten. */
    if(ctlLokal())
      return ctlMeldungHTML('Das Controlling wertet alle Fälle des Büros aus und braucht dafür den Serverbetrieb.',
        'Im Lokal-Modus liegen nur die Daten dieses Rechners vor - eine büroweite Auslastung liesse sich daraus nicht ehrlich berechnen.');
    if(!ctlStand) return bfLeer('Die Auswertung wird geholt …');
    if(ctlStand.verboten)
      return ctlMeldungHTML('Keine Berechtigung für das Controlling.',
        'Das Recht „Controlling einsehen“ ist dieser Anmeldung nicht zugeteilt. Ein Administrator kann es im Admin-Panel bei den Mitarbeitenden vergeben.');
    if(ctlStand.fehler)
      return ctlMeldungHTML('Die Auswertung konnte nicht geladen werden.',
        ctlStand.fehler + ' Die angezeigten Kacheln blieben sonst leer - es wird bewusst nichts geschätzt.');

    var a = ctlStand.a;
    var h = '<div class="bf-ctl-kopf"><p class="bf-ueber-titel">Auslastung des Büros</p>'
      + '<p class="bf-ctl-hinweis">' + ctlZahl(a.laufend) + ' laufende Betreuung'
      + (a.laufend === 1 ? '' : 'en') + ' aus ' + ctlZahl(a.sichtbar) + ' ausgewerteten Fällen'
      /* Faelle, die erst noch beginnen, dürfen nicht stillschweigend verschwinden - sie sind
         weder laufend noch beendet und zählen deshalb in keiner Kachel mit. */
      + (a.kuenftig ? ' · ' + ctlZahl(a.kuenftig)
          + (a.kuenftig === 1 ? ' Betreuung beginnt' : ' Betreuungen beginnen') + ' erst später' : '')
      + ' · Stand ' + bfText(ctlStandText(a.stand)) + '</p></div>';
    /* Punkt 1: Der Hinweis steht UEBER den Zahlen. Wer ihn erst darunter faende, haette die
       Auslastung schon als die des ganzen Bueros gelesen. */
    if(!a.vollstaendig)
      h += '<p class="bf-ctl-warnbox">Diese Auswertung umfasst nur die Fälle, die Sie sehen dürfen ('
        + ctlZahl(a.sichtbar) + ' von ' + ctlZahl(a.gesamt) + ').</p>';
    if(a.anonymisiert)
      h += '<p class="bf-ctl-hinweis" style="margin:0 0 12px">Statt der Namen steht das Aktenzeichen, '
        + 'weil Ihrem Konto das Recht fehlt, Fälle zu sehen. Alle Zahlen dieser Auswertung sind '
        + 'davon unberührt.</p>';
    /* Herkunftshinweis: Solange die Stammdatenfelder leer sind, liest der Server die Angaben aus
       dem letzten Verguetungsantrag zurueck. Das ist gewollt - sonst waere die Auswertung am
       ersten Tag leer -, darf aber nicht unsichtbar bleiben. */
    if(a.ausAntrag > 0)
      h += '<p class="bf-ctl-hinweis" style="margin:0 0 12px">Bei ' + ctlZahl(a.ausAntrag)
        + ' Fall' + (a.ausAntrag === 1 ? '' : 'en')
        + ' stammen die Vergütungsangaben aus dem letzten Vergütungsantrag, weil die Stammdaten '
        + 'dazu noch leer sind. In der Fallakte lassen sie sich mit einem Klick übernehmen.</p>';

    var schnitt = a.mitWert ? Math.round(a.summe / a.mitWert) : null;
    h += '<div class="bf-ueber-kacheln">'
      + ctlKachelHTML('Laufende Betreuungen', a.laufend, null, 0, null,
          'ohne beendete und archivierte Fälle')
      + ctlKachelHTML('Wohnform', a.wohn.S + a.wohn.A, [
          { text:CTL_WOHN.S, wert:a.wohn.S }, { text:CTL_WOHN.A, wert:a.wohn.A }
        ], a.wohn.fehlt, 'Angabe fehlt', 'laufende Fälle mit gepflegter Angabe')
      + ctlKachelHTML('Vermögensstatus', a.verm.M + a.verm.NM, [
          { text:CTL_VERM.M, wert:a.verm.M }, { text:CTL_VERM.NM, wert:a.verm.NM }
        ], a.verm.fehlt, 'Angabe fehlt', 'laufende Fälle mit gepflegter Angabe')
      + ctlKachelHTML('Betreuungsdauer', a.phase.EARLY + a.phase.LATE, [
          { text:'erste 12 Monate', wert:a.phase.EARLY }, { text:'ab Monat 13', wert:a.phase.LATE }
        ], a.phase.fehlt, 'Anfangsdatum fehlt', 'laufende Fälle mit lesbarem Beginn')
      + '<div class="bf-ueber-kachel"><p class="k">Monatswert des Büros</p>'
      + '<p class="w' + (a.summe > 0 ? ' pos' : '') + '">' + bfText(bfGeld(a.summe)) + '</p>'
      + '<p class="h">' + bfText('VBVG-Pauschalen der ' + a.mitWert + ' vollständig erfassten Fälle'
          + (schnitt !== null ? ' · Ø ' + bfGeld(schnitt) + ' je Fall' : '')) + '</p>'
      + (a.ohneWert > 0
          ? '<p class="bf-ctl-fehlt an">Nicht berechenbar: ' + ctlZahl(a.ohneWert)
            + ' <button type="button" class="bf-ueber-knopf" data-bf-admin="1">Pflegen</button></p>'
          : '<p class="bf-ctl-fehlt">Nicht berechenbar: 0</p>')
      + '</div></div>';

    h += '<div class="bf-ctl-abschnitt"><p class="bf-ueber-titel">Auslastung je Betreuer</p>'
      + ctlBetreuerHTML(a)
      + '<p class="bf-ctl-hinweis" style="margin-top:8px">Der Stundenumfang steht nur zur Einordnung '
      + 'daneben - eine Sollzahl an Betreuungen leitet das Programm daraus bewusst nicht ab.</p></div>';

    /* Personalkosten je Person (Etappe 3, 29.08.2026): aggregiert die Finanz-Posten mit
       Personen-Zuordnung. Die Beschriftung folgt dem Klarnamen-Recht von selbst - der Server
       liefert je Betrachter Name ODER nur die Kennung; eine pseudonyme Summenliste verraet
       nicht mehr, als die Betreff-Konvention "Gehalt MA 1" schon immer verriet.
       Asynchron nachgefuellt (eigener Abruf), damit der Reiter nicht auf die Finanzen wartet. */
    h += '<div class="bf-ctl-abschnitt" id="bfCtlPersonalkosten" hidden><p class="bf-ueber-titel">Personalkosten je Person</p>'
      + '<div data-bf-personalkosten><p class="bf-ctl-hinweis">Lade …</p></div></div>';

    var band = [
      { text:'0 bis 12 Monate',  wert:a.baender[0], farbe:GRUEN },
      { text:'13 bis 24 Monate', wert:a.baender[1], farbe:BLAU },
      { text:'25 bis 48 Monate', wert:a.baender[2], farbe:'#d9a441' },
      { text:'über 48 Monate',   wert:a.baender[3], farbe:GRAU }
    ];
    h += '<div class="bf-ctl-abschnitt"><p class="bf-ueber-titel">Bestand und Bewegung</p>'
      + '<div class="bf-ueber-diagramme">'
      + bfKarte('Bestandsalterung der laufenden Fälle',
          bfAnteile(band, 'Es lässt sich zu keinem laufenden Fall eine Betreuungsdauer berechnen.')
          + (a.baenderFehlt
              ? '<p class="bf-ctl-fehlt an" style="margin-top:10px">Ohne lesbares Anfangsdatum: '
                + ctlZahl(a.baenderFehlt)
                + ' <button type="button" class="bf-ueber-knopf" data-bf-admin="1">Pflegen</button></p>'
              : '')
          + '<p class="bf-ctl-hinweis" style="margin-top:8px">Wirtschaftlich entscheidend, weil die '
          + 'Pauschale ab Monat 13 deutlich sinkt.</p>')
      /* Zwoelf Balken der Hoehe 0 sehen aus wie ein Verlauf und sind doch keiner: gab es
         ueberhaupt keine Bewegung, bekommt der Zeichner eine leere Liste und sagt es. */
      + bfKarte('Zu- und Abgänge der letzten 12 Monate',
          bfSvgMonate(a.monate.some(function(m){ return m.ein || m.aus; }) ? a.monate : [],
            { ein:'Zugänge', aus:'Abgänge',
              bild:'Zu- und Abgänge je Monat',
              leer:'In den letzten zwölf Monaten gab es weder Zu- noch Abgänge.' }))
      + '</div></div>';
    return h;
  }

  /* Nur die EIGENE Wurzel neu zeichnen. Wer hier #modalBody anfasst, weckt den Beobachter -
     dann baut einsetzen() die Reiterleiste bei jedem Nachfuellen neu und sie flackert. */
  function ctlZeichnen(lauf){
    if(lauf !== ctlLauf) return;
    var koerper = document.getElementById('modalBody');
    var sicht = koerper ? koerper.querySelector(':scope > .bf-controlling, .finance-hub-mobile .bf-controlling') : null;
    if(sicht){sicht.innerHTML = ctlHTML();bfmTables(sicht);}
    if(sicht) ctlPersonalkostenFuellen(lauf);
  }

  /* Summen je Person: laufende Posten als Monatswert, einmalige des laufenden Jahres daneben.
     Zeigt sich nur, wenn ueberhaupt ein Posten eine Person traegt - sonst bliebe eine leere
     Behauptung stehen. */
  async function ctlPersonalkostenFuellen(lauf){
    var kasten = document.getElementById('bfCtlPersonalkosten');
    var ziel = kasten ? kasten.querySelector('[data-bf-personalkosten]') : null;
    if(!ziel) return;
    var eintraege = [];
    try{
      var r = await fetch('/api/finance/entries', {credentials:'same-origin'});
      if(r.ok) eintraege = ((await r.json()).entries) || [];
    }catch(_e){ return; }
    if(lauf !== ctlLauf) return;
    var jahr = String(new Date().getFullYear());
    var proPerson = {};
    eintraege.forEach(function(e){
      var label = e.personName ? (e.personName + (e.personKennung ? ' (' + e.personKennung + ')' : '')) : (e.personKennung || '');
      if(!label || e.kind !== 'ausgabe') return;
      var p = proPerson[label] || (proPerson[label] = { monatlich: 0, einmalig: 0 });
      if(e.frequenz === 'einmalig'){
        if(String(e.datum || '').indexOf(jahr) >= 0) p.einmalig += Number(e.summeGesamt) || 0;
      } else {
        p.monatlich += Number(e.summeMonatlich) || 0;
      }
    });
    var labels = Object.keys(proPerson).sort(function(a, b){ return a.localeCompare(b, 'de'); });
    if(!labels.length){ kasten.hidden = true; return; }
    var h = '<div class="bf-ctl-tabwrap"><table class="bf-ctl-tab"><thead><tr>'
      + '<th>Person</th><th class="num">Monatlich (laufende Posten)</th>'
      + '<th class="num">Einmalig ' + jahr + '</th></tr></thead><tbody>';
    labels.forEach(function(l){
      var p = proPerson[l];
      h += '<tr><td>' + bfText(l) + '</td><td class="num">' + bfText(bfGeld(p.monatlich))
        + '</td><td class="num">' + bfText(p.einmalig ? bfGeld(p.einmalig) : '—') + '</td></tr>';
    });
    h += '</tbody></table></div>'
      + '<p class="bf-ctl-hinweis" style="margin-top:8px">Beschriftung nach Berechtigung: mit dem Recht '
      + '„Personalkosten: Klarnamen sehen“ steht hier der Name, sonst nur die Kennung.</p>';
    ziel.innerHTML = h;
    bfmTables(ziel);
    kasten.hidden = false;
  }

  function ctlZurDatenadministration(){
    /* V217-Falle: der fremde Dialog uebernimmt #modalBody. Liefe die Schale weiter, legte sie
       ihre Reiterleiste ueber die Datenadministration und blendete deren eigene Bedienung aus.
       Also erst ordentlich abmelden. */
    try{ aus(); }catch(_e){}
    try{
      if(window.__onlineCaseSync && typeof window.__onlineCaseSync.openAdmin === 'function'){
        window.__onlineCaseSync.openAdmin();
        return;
      }
    }catch(_e){}
    try{ (window.toast || function(){})('Die Datenadministration ist von hier aus nicht erreichbar.'); }catch(_e){}
  }

  function controllingZeigen(){
    var modal = document.getElementById('modal');
    if(modal) modal.classList.remove('hidden');
    var titel = document.getElementById('modalTitle');
    if(titel) titel.textContent = 'Bürofinanzen';
    var koerper = document.getElementById('modalBody');
    if(!koerper) return;
    var huelle = document.createElement('div');
    huelle.innerHTML = '<div class="bf-controlling"></div>';
    var sicht = huelle.firstElementChild;
    sicht.addEventListener('click', function(ev){
      var b = ev.target && ev.target.closest ? ev.target.closest('button[data-bf-admin]') : null;
      if(!b) return;
      ev.preventDefault(); ev.stopPropagation();
      ctlZurDatenadministration();
    });
    koerper.innerHTML = '';
    if(bfmMobile())bfmFrame(sicht,'controlling');else koerper.appendChild(sicht);
    controllingFuellen();
  }

  function controllingFuellen(){
    var lauf = ++ctlLauf;
    ctlStand = null;
    ctlZeichnen(lauf);
    if(ctlLokal()) return;
    /* Die Personen dienen nur der Beschriftung (Klarname, Std./Woche). Ihr Ausbleiben darf die
       Auswertung nicht aufhalten - deshalb ein eigener, unabhaengiger Weg ohne Verkettung. */
    try{
      if(typeof window.__qmGatherPersons === 'function'){
        Promise.resolve(window.__qmGatherPersons()).then(function(liste){
          if(lauf !== ctlLauf) return;
          var karte = {};
          (liste || []).forEach(function(p){ if(p && p.key) karte[p.key] = p; });
          ctlPersonen = karte;
          ctlZeichnen(lauf);
        }, function(){});
      }
    }catch(_e){}
    /* scope=all, weil Punkt 6 (Zu- und Abgaenge) auch die beendeten und archivierten Faelle
       braucht. Was „laufend" heisst, entscheidet danach diese Seite: nicht archiviert und
       ohne Enddatum. */
    fetch('/api/controlling?scope=all', { credentials:'same-origin' }).then(function(r){
      if(r.status === 401 || r.status === 403){
        if(lauf === ctlLauf){ ctlStand = { verboten:true }; ctlZeichnen(lauf); }
        return null;
      }
      if(!r.ok) throw new Error('Der Server hat mit ' + r.status + ' geantwortet.');
      return r.json();
    }).then(function(d){
      if(!d || lauf !== ctlLauf) return;
      ctlStand = { a:ctlAuswerten(d) };
      ctlZeichnen(lauf);
      /* Erst jetzt hat die Ausgabe etwas auszugeben - die Menuezeile darf das erfahren. */
      try{ if(typeof window.__bfFilterNachziehen === 'function') window.__bfFilterNachziehen(); }catch(_e){}
    })['catch'](function(e){
      if(lauf !== ctlLauf) return;
      ctlStand = { fehler:String((e && e.message) || e || 'unbekannter Fehler') };
      ctlZeichnen(lauf);
    });
  }

  /* ---------- Punkt 7: Ausgabe als PDF und Excel ----------
     Beide gehen ueber dieselbe ausgewertete Struktur wie der Schirm - was ausgegeben wird, ist
     genau das, was oben steht, ergaenzt um die Einzelfaelle. Gefiltert wird nichts (siehe
     folgtDemFilter), der Name kommt aus der Vorlagenmechanik. */
  function ctlDateiname(art){
    var id = (art === 'xlsx') ? 'controllingXlsx' : 'controllingPdf';
    try{
      if(typeof window.__fnTplName === 'function'){ var n = window.__fnTplName(id, {}); if(n) return n; }
    }catch(_e){}
    var buero = '';
    try{ buero = (window.OFFICE && window.OFFICE.name) || ''; }catch(_e){}
    buero = String(buero || 'Buero').replace(/[<>:"/\\|?*]+/g, ' ').replace(/\s+/g, ' ').trim();
    var stempel = (typeof fileTimestamp === 'function') ? fileTimestamp() : '';
    return (stempel + ' ' + buero + ' Controlling').replace(/\s+/g, ' ').trim();
  }
  function ctlDownload(bytes, name, typ){
    var url = URL.createObjectURL(new Blob([bytes], { type:typ }));
    var a = document.createElement('a');
    a.href = url; a.download = name;
    /* Der Name steht ueber __fnTplName bereits fest - der Umbenenner soll nicht erneut ran. */
    a.__fnFinal = true;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function(){ try{ URL.revokeObjectURL(url); }catch(_e){} }, 3000);
  }
  function ctlMelde(text){ try{ (window.toast || function(){})(text); }catch(_e){} }

  function ctlExport(art){
    if(ctlLokal()){
      ctlMelde('Das Controlling braucht den Serverbetrieb - im Lokal-Modus gibt es nichts auszugeben.');
      return;
    }
    if(!ctlStand || !ctlStand.a){
      ctlMelde(ctlStand && ctlStand.verboten
        ? 'Keine Berechtigung für das Controlling.'
        : 'Die Auswertung ist noch nicht geladen - bitte einen Augenblick warten.');
      return;
    }
    try{
      if(art === 'xlsx'){
        ctlDownload(ctlXlsxBytes(ctlStand.a), ctlDateiname('xlsx') + '.xlsx',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        ctlMelde('Controlling als Excel erstellt.');
        return;
      }
      ctlPdfBytes(ctlStand.a).then(function(bytes){
        ctlDownload(bytes, ctlDateiname('pdf') + '.pdf', 'application/pdf');
        ctlMelde('Controlling als PDF erstellt.');
      }, function(e){
        console.error(e);
        ctlMelde('Controlling-PDF fehlgeschlagen: ' + ((e && e.message) || e));
      });
    }catch(e){
      console.error(e);
      ctlMelde('Controlling-Export fehlgeschlagen: ' + ((e && e.message) || e));
    }
  }

  /* Die Textzeilen des Kopfes - sie stehen wortgleich in PDF und Excel, damit beide Ausgaben
     dieselbe Geschichte erzaehlen. */
  function ctlKopfzeilen(a){
    var schnitt = a.mitWert ? Math.round(a.summe / a.mitWert) : null;
    var z = [
      ['Stand', ctlStandText(a.stand)],
      ['Ausgewertete Fälle', String(a.sichtbar)],
      ['davon laufende Betreuungen', String(a.laufend)],
      ['Monatswert des Büros', bfGeld(a.summe)],
      ['vollständig erfasste Fälle', String(a.mitWert) + (schnitt !== null ? ' (Ø ' + bfGeld(schnitt) + ')' : '')],
      ['nicht berechenbar', String(a.ohneWert)],
      ['stationär / andere Wohnform', a.wohn.S + ' / ' + a.wohn.A + ' (Angabe fehlt: ' + a.wohn.fehlt + ')'],
      ['mittellos / nicht mittellos', a.verm.M + ' / ' + a.verm.NM + ' (Angabe fehlt: ' + a.verm.fehlt + ')'],
      ['erste 12 Monate / ab Monat 13', a.phase.EARLY + ' / ' + a.phase.LATE + ' (Anfangsdatum fehlt: ' + a.phase.fehlt + ')'],
      ['Bestandsalterung 0-12 / 13-24 / 25-48 / über 48',
        a.baender[0] + ' / ' + a.baender[1] + ' / ' + a.baender[2] + ' / ' + a.baender[3]]
    ];
    /* Nur wenn es sie gibt: eine Zeile „0“ waere hier keine Aussage, sondern Rauschen. */
    if(a.kuenftig) z.push(['Betreuungen, die erst später beginnen', String(a.kuenftig)]);
    z.push(['Vollständigkeit', a.vollstaendig
      ? 'vollständig - alle Fälle des Büros'
      : 'UNVOLLSTÄNDIG - nur die für Sie sichtbaren Fälle (' + a.sichtbar + ' von ' + a.gesamt + ')']);
    return z;
  }
  function ctlFallzeilen(a){
    var kopf = ['Fall','Aktenzeichen','Betreuer','Beginn','Ende','Endgrund','Vergütungsstufe',
      'Vermögensstatus','Wohnform','Betreuungsmonat','Monatswert','Status'];
    var zeilen = [kopf];
    a.zeilen.forEach(function(z){
      zeilen.push([
        z.label, z.fileNumber, ctlBetreuerName(ctlBetreuerSchluessel(z.betreuer), z.betreuer),
        z.startDate, z.endDate, z.endReason,
        CTL_STUFE[z.remStage] || '',
        CTL_VERM[z.assetStatus] || '',
        CTL_WOHN[z.housingCategory] || '',
        (z.monat === null || z.monat === undefined) ? '' : String(z.monat + 1),
        (z.wert === null) ? (z.laufend ? 'nicht berechenbar' : '') : bfGeld(z.wert),
        z.archiviert ? 'archiviert' : (z.laufend ? 'laufend' : (z.kuenftig ? 'beginnt erst' : 'beendet'))
      ]);
    });
    return zeilen;
  }

  function ctlXlsxBytes(a){
    if(typeof phase4ZipStore !== 'function') throw new Error('Excel-Baustein nicht verfügbar.');
    var enc = new TextEncoder();
    var escXml = function(v){
      return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    };
    var spalte = function(i){ var s = ''; i++; while(i > 0){ var m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
    var zelle = function(r, c, v, st){ return '<c r="' + spalte(c) + r + '" s="' + (st || 0) + '" t="inlineStr"><is><t xml:space="preserve">' + escXml(v) + '</t></is></c>'; };

    var zeilen = [['Controlling - Auslastung des Büros']], fett = { 0:1 };
    ctlKopfzeilen(a).forEach(function(k){ zeilen.push([k[0], k[1]]); });
    zeilen.push(['']);
    fett[zeilen.length] = 1; zeilen.push(['Auslastung je Betreuer']);
    fett[zeilen.length] = 1; zeilen.push(['Betreuer','Std./Woche','Fälle','Monatswert','ohne Angaben','Anteil']);
    a.betreuer.forEach(function(b){
      zeilen.push([ctlBetreuerName(b.key, b.anzeige), ctlStunden(b.key), String(b.faelle), bfGeld(b.summe),
        String(b.ohneWert), a.summe > 0 ? ((Math.round(b.summe / a.summe * 1000) / 10).toFixed(1) + ' %') : '']);
    });
    zeilen.push(['']);
    fett[zeilen.length] = 1; zeilen.push(['Zu- und Abgänge der letzten 12 Monate']);
    fett[zeilen.length] = 1; zeilen.push(['Monat','Zugänge','Abgänge']);
    a.monate.forEach(function(m){ zeilen.push([m.label, String(m.ein), String(m.aus)]); });
    zeilen.push(['']);
    fett[zeilen.length] = 1; zeilen.push(['Fälle im Einzelnen']);
    var fz = ctlFallzeilen(a);
    fett[zeilen.length] = 1;
    fz.forEach(function(r){ zeilen.push(r); });

    var rowsXml = zeilen.map(function(row, ri){
      return '<row r="' + (ri + 1) + '">' + row.map(function(v, ci){
        return zelle(ri + 1, ci, v, fett[ri] ? 1 : 0);
      }).join('') + '</row>';
    }).join('');
    var cols = '<cols><col min="1" max="1" width="34" customWidth="1"/><col min="2" max="3" width="22" customWidth="1"/>'
      + '<col min="4" max="6" width="20" customWidth="1"/><col min="7" max="12" width="18" customWidth="1"/></cols>';
    var sheet = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
      + cols + '<sheetData>' + rowsXml + '</sheetData></worksheet>';
    var ct = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>';
    var rootRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>';
    var wb = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Controlling" sheetId="1" r:id="rId1"/></sheets></workbook>';
    var wbRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>';
    var styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Standard" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
    return phase4ZipStore([
      { name:'[Content_Types].xml',        data:enc.encode(ct) },
      { name:'_rels/.rels',                data:enc.encode(rootRels) },
      { name:'xl/workbook.xml',            data:enc.encode(wb) },
      { name:'xl/_rels/workbook.xml.rels', data:enc.encode(wbRels) },
      { name:'xl/styles.xml',              data:enc.encode(styles) },
      { name:'xl/worksheets/sheet1.xml',   data:enc.encode(sheet) }
    ]);
  }

  async function ctlPdfBytes(a){
    if(typeof PDFLib === 'undefined') throw new Error('PDF-Bibliothek nicht geladen.');
    var pdf = await PDFLib.PDFDocument.create();
    var reg  = await pdf.embedFont(PDFLib.StandardFonts.Helvetica);
    var bold = await pdf.embedFont(PDFLib.StandardFonts.HelveticaBold);
    var blau = PDFLib.rgb(.12,.31,.47), grau = PDFLib.rgb(.43,.49,.54),
        tinte = PDFLib.rgb(.08,.11,.14), linie = PDFLib.rgb(.76,.82,.86),
        hell = PDFLib.rgb(.92,.96,.98), warn = PDFLib.rgb(.64,.19,.16);
    var W = 841.89, H = 595.28, rand = 40, breite = W - rand * 2;
    var seite = null, y = 0;
    function sicher(s){
      return (typeof pdfSafeText === 'function') ? pdfSafeText(String(s == null ? '' : s)) : String(s == null ? '' : s);
    }
    function kuerzen(text, font, groesse, maxB){
      var t = sicher(text);
      while(t.length > 1 && font.widthOfTextAtSize(t, groesse) > maxB) t = t.slice(0, -1);
      return t;
    }
    function fuss(){
      var name = '';
      try{ name = (window.OFFICE && window.OFFICE.name) || ''; }catch(_e){}
      seite.drawLine({ start:{ x:rand, y:31 }, end:{ x:W - rand, y:31 }, thickness:.45, color:linie });
      if(name) seite.drawText(sicher(name), { x:rand, y:19, size:7.5, font:reg, color:grau });
    }
    function neueSeite(){ seite = pdf.addPage([W, H]); y = H - 42; fuss(); }
    function platz(hoehe){ if(!seite || y < 46 + hoehe) neueSeite(); }
    function text(s, groesse, font, farbe, einzug){
      platz(groesse + 4);
      seite.drawText(kuerzen(s, font, groesse, breite - (einzug || 0)),
        { x:rand + (einzug || 0), y:y, size:groesse, font:font, color:farbe });
      y -= groesse + 5;
    }
    function tabelle(kopf, zeilen, spalten, rechts){
      /* Sicherheitsnetz gegen den unauffaelligsten Papierfehler ueberhaupt: Spaltenbreiten, die
         in der Summe breiter sind als der Satzspiegel, schieben die letzten Spalten ueber den
         Blattrand. Dort stehen sie unsichtbar - die Zahlen fehlen, ohne dass es jemand merkt.
         Deshalb wird die Summe hier IMMER auf die verfuegbare Breite gestaucht. */
      var gesamt = 0, gi;
      for(gi = 0; gi < spalten.length; gi++) gesamt += spalten[gi];
      if(gesamt > breite){
        var faktor = breite / gesamt;
        spalten = spalten.map(function(v){ return v * faktor; });
      }
      function kopfzeile(){
        platz(30);
        seite.drawRectangle({ x:rand, y:y - 8, width:breite, height:19, color:hell });
        var x = rand;
        for(var i = 0; i < kopf.length; i++){
          seite.drawText(kuerzen(kopf[i], bold, 8.4, spalten[i] - 8), { x:x + 4, y:y - 2, size:8.4, font:bold, color:blau });
          x += spalten[i];
        }
        y -= 24;
      }
      kopfzeile();
      for(var r = 0; r < zeilen.length; r++){
        if(y < 52){ neueSeite(); kopfzeile(); }
        var x2 = rand;
        for(var c = 0; c < zeilen[r].length && c < spalten.length; c++){
          var wert = kuerzen(zeilen[r][c], reg, 8, spalten[c] - 8);
          var tx = (rechts && rechts.indexOf(c) >= 0)
            ? (x2 + spalten[c] - 4 - reg.widthOfTextAtSize(wert, 8)) : (x2 + 4);
          seite.drawText(wert, { x:tx, y:y, size:8, font:reg, color:tinte });
          x2 += spalten[c];
        }
        seite.drawLine({ start:{ x:rand, y:y - 4 }, end:{ x:W - rand, y:y - 4 }, thickness:.35, color:linie });
        y -= 14;
      }
      y -= 8;
    }

    neueSeite();
    text('Controlling - Auslastung des Büros', 17, bold, blau);
    y -= 4;
    /* Punkt 1 auch auf dem Papier: die Einschraenkung steht vor den Zahlen, nicht dahinter. */
    if(!a.vollstaendig){
      text('Diese Auswertung umfasst nur die Fälle, die Sie sehen dürfen ('
        + a.sichtbar + ' von ' + a.gesamt + ').', 10, bold, warn);
      y -= 2;
    }
    ctlKopfzeilen(a).forEach(function(k){
      platz(14);
      seite.drawText(kuerzen(k[0], reg, 9, 250), { x:rand, y:y, size:9, font:reg, color:grau });
      seite.drawText(kuerzen(k[1], bold, 9, breite - 260), { x:rand + 260, y:y, size:9, font:bold, color:tinte });
      y -= 14;
    });
    y -= 10;

    text('Auslastung je Betreuer', 12, bold, blau);
    tabelle(['Betreuer','Std./Woche','Fälle','Monatswert','ohne Angaben','Anteil'],
      a.betreuer.map(function(b){
        return [ctlBetreuerName(b.key, b.anzeige), ctlStunden(b.key) || '-', String(b.faelle), bfGeld(b.summe),
          String(b.ohneWert), a.summe > 0 ? ((Math.round(b.summe / a.summe * 1000) / 10).toFixed(1) + ' %') : '-'];
      }), [260, 90, 70, 130, 110, 101], [2,3,4,5]);

    text('Bestandsalterung und Bewegung', 12, bold, blau);
    tabelle(['Band','Fälle'], [
      ['0 bis 12 Monate',  String(a.baender[0])],
      ['13 bis 24 Monate', String(a.baender[1])],
      ['25 bis 48 Monate', String(a.baender[2])],
      ['über 48 Monate',   String(a.baender[3])],
      ['ohne lesbares Anfangsdatum', String(a.baenderFehlt)]
    ], [300, 100], [1]);
    tabelle(['Monat','Zugänge','Abgänge'],
      a.monate.map(function(m){ return [m.label, String(m.ein), String(m.aus)]; }),
      [200, 100, 100], [1,2]);

    text('Fälle im Einzelnen', 12, bold, blau);
    var fz = ctlFallzeilen(a);
    /* Auf Papier kuerzere Ueberschriften als in der Tabelle des Reiters und in Excel: quer auf
       A4 sind 762 pt zu verteilen, und eine abgeschnittene Ueberschrift ist schlimmer als eine
       knappe. Die Breiten sind an den laengsten wirklich vorkommenden Werten gemessen
       („nicht berechenbar", „andere Wohnform", „nicht mittellos"); frei getippte Felder (Fall,
       Endgrund) duerfen als einzige kuerzen. */
    tabelle(['Fall','Az.','Betreuer','Beginn','Ende','Endgrund','Stufe','Vermögen','Wohnform',
      'Monat','Monatswert','Status'], fz.slice(1),
      [100, 58, 78, 50, 50, 68, 42, 68, 82, 38, 78, 50], [9,10]);
    return await pdf.save({ useObjectStreams:false });
  }

  function einsetzen(){
    if(bfmMobile())return;
    if(!aktiv) return;
    var modal = document.getElementById('modal');
    if(!modal || modal.classList.contains('hidden')){ aus(); return; }
    var koerper = document.getElementById('modalBody');
    if(!koerper) return;
    var titel = document.getElementById('modalTitle');
    if(titel && titel.textContent !== 'Bürofinanzen') titel.textContent = 'Bürofinanzen';
    var alt = koerper.querySelector(':scope > .bf-reiter');
    if(alt && alt === koerper.firstElementChild){
      /* schon da - nur die Markierung nachziehen, nicht neu bauen (sonst Flackern) */
      var kn = alt.querySelectorAll('button');
      for(var i=0;i<kn.length;i++){
        var an = kn[i].getAttribute('data-bf') === gewaehlt;
        kn[i].classList.toggle('bf-an', an);
        kn[i].setAttribute('aria-selected', an ? 'true' : 'false');
      }
      filterEinsetzen(koerper);
      return;
    }
    if(alt) alt.remove();
    var huelle = document.createElement('div');
    huelle.innerHTML = leisteHTML();
    var leiste = huelle.firstElementChild;
    leiste.addEventListener('click', function(ev){
      var b = ev.target && ev.target.closest ? ev.target.closest('button[data-bf]') : null;
      if(!b) return;
      ev.preventDefault(); ev.stopPropagation();
      waehle(b.getAttribute('data-bf'));
    });
    koerper.insertBefore(leiste, koerper.firstChild);
    koerper.classList.add('bf-schale');   /* v210: schaltet die Regel oben scharf */
    filterEinsetzen(koerper);
  }

  function waehle(id){
    if(bfmMobile())return bfmOpen(id);
    var r = null;
    for(var i=0;i<REITER.length;i++) if(REITER[i].id === id) r = REITER[i];
    if(!r) return;
    /* V220: auch der Sprungweg (Knopf aus einer anderen Ansicht) darf ein entzogenes Recht
       nicht umgehen. */
    if(r.darf && !r.darf()) return;
    gewaehlt = id;
    try{ r.oeffne(); }catch(e){ /* der jeweilige Öffner meldet selbst */ }
    einsetzen();
  }

  function an(){
    if(aktiv) return;
    aktiv = true;
    stileEinmal();
    var koerper = document.getElementById('modalBody');
    if(koerper && window.MutationObserver){
      beobachter = new MutationObserver(function(){ einsetzen(); });
      beobachter.observe(koerper, { childList:true });
    }
    /* V217 (Nutzerbefund 01.08.2026): Beim Schliessen des Dialogs meldete sich hier NICHTS.
       Der Beobachter auf #modalBody blieb haengen, und der naechste Oeffner - etwa das
       Banking eines Falls - loeste ihn aus. Die Schale legte sich dann ueber einen fremden
       Dialog: eigener Titel, eigene Reiter, und ueber die Marke .bf-schale verschwanden dort
       Fall-Wechsler, Zeitraum und „Umsätze abrufen".
       Der Beobachter auf #modalBody allein kann das nicht bemerken: er meldet sich erst,
       wenn der fremde Oeffner den Koerper schon ersetzt UND „hidden" wieder entfernt hat.
       Deshalb zusaetzlich das Kennzeichen des Dialogs selbst beobachten. */
    var dialog = document.getElementById('modal');
    if(dialog && window.MutationObserver){
      dialogBeobachter = new MutationObserver(function(){
        if(dialog.classList.contains('hidden')) aus();
      });
      dialogBeobachter.observe(dialog, { attributes:true, attributeFilter:['class'] });
    }
  }
  function aus(){
    aktiv = false;
    filterStand = null;
    var kf = document.getElementById('modalBody');
    if(kf){
      /* V217: BEIDE eigenen Leisten abraeumen. Die Reiterleiste blieb bisher stehen -
         ueberschrieb der naechste Dialog den Koerper nicht, sah man sie dort weiter. */
      var lf = kf.querySelector(':scope > .bf-filter'); if(lf) lf.remove();
      var lr = kf.querySelector(':scope > .bf-reiter'); if(lr) lr.remove();
    }
    /* v210: Marke zurücknehmen - sonst blieben die inneren Reiter versteckt, wenn die
       Detailliste später einmal über ihren alten Weg geöffnet wird. */
    var kb = document.getElementById('modalBody');
    if(kb) kb.classList.remove('bf-schale');
    if(beobachter){ try{ beobachter.disconnect(); }catch(e){} beobachter = null; }
    if(dialogBeobachter){ try{ dialogBeobachter.disconnect(); }catch(e){} dialogBeobachter = null; }
  }

  /* Der neue Einstieg. Ohne Argument beginnt er beim Ueberblick „Was liegt an"
     (Nutzerentscheidung vom 01.08.2026, Stufe 2 Punkt 3 - loest den Einstieg bei den
     Konten aus Stufe 1 ab). */
  window.openBueroFinanzenModal = function(reiter){
    if(bfmMobile())return bfmOpen(reiter);
    gewaehlt = 'uebersicht';
    for(var i=0;i<REITER.length;i++)
      if(REITER[i].id === reiter && !(REITER[i].darf && !REITER[i].darf())) gewaehlt = reiter;
    an();
    waehle(gewaehlt);
  };
  /* Punkt 1: Die Konten-Seite laedt Konten und Zeitraeume erst nachtraeglich und zeichnet
     dabei nur ihren eigenen Bereich (#bkHost) neu - die Leiste darueber sieht kein
     Beobachter. Ihr Zeichner ruft deshalb hier an. */
  /* Punkt 2: Ein Sprung aus den Buchungen in die Belege wechselt den Reiter, ohne den Weg
     ueber waehle() zu nehmen - der wuerde die Detailliste neu oeffnen und den eben gesetzten
     Belegfilter wieder wegwerfen. Hier wandert nur die Markierung mit. */
  window.__bfReiterMarkieren = function(id){
    for(var i=0;i<REITER.length;i++){
      if(REITER[i].id !== id) continue;
      gewaehlt = id;
      filterStand = null;   /* anderer Reiter, andere Felder - Leiste neu bauen lassen */
      einsetzen();
      return;
    }
  };
  window.__bfFilterNachziehen = function(){
    if(!aktiv) return;
    var koerper = document.getElementById('modalBody');
    if(koerper) filterEinsetzen(koerper);
  };
  /* Die drei alten Öffner bleiben erreichbar - für Aufrufe aus anderen Modulen und als Rückweg. */
  window.__bfBeenden = aus;

  /* Mobile Zugänge zur bestehenden Büroübersicht und zum berechtigten Controlling. */
  var bfmRoot=null;
  function bfmMobile(){return !!window.__mobileUI&&document.documentElement.classList.contains('mobile-online-active')}
  function bfmAreas(){window.__mobileUI.openSheet('Finanzbereiche',function(body){body.classList.add('mobile-module-menu');REITER.forEach(function(r){if(r.darf&&!r.darf())return;body.append(window.__mobileUI.button({label:r.text,onClick:function(){window.__mobileUI.closeSheet();bfmOpen(r.id)}}))})})}
  function bfmOpen(id){aus();var r=REITER.find(function(r){return r.id===(id||'uebersicht')});if(!r||(r.darf&&!r.darf()))return;gewaehlt=r.id;stileEinmal();r.oeffne()}
  function bfmFrame(body,kind){var ui=window.__mobileUI,v=ui.createView({title:kind==='controlling'?'Controlling':'Büroübersicht',subtitle:'Bürofinanzen',kind:'detail',onBack:function(){window.openFinanceModal()},actions:[{label:'Finanzbereiche',icon:'more',iconOnly:true,onClick:bfmAreas}],body:body,footer:kind==='controlling'&&!ctlLokal()?[{label:'PDF',icon:'file',onClick:function(){ctlExport('pdf')}},{label:'Excel',icon:'download',onClick:function(){ctlExport('xlsx')}},{label:'Aktualisieren',onClick:controllingFuellen}]:[{label:'Planung',onClick:function(){bfmOpen('planung')}},{label:'Buchhaltung',onClick:function(){bfmOpen('buchungen')}},{label:'Aktualisieren',onClick:ueberblickFuellen}]});ui.mount('finance',v,'finance-hub-mobile');bfmRoot=v.root;return v}
  function bfmTables(root){if(!bfmMobile()||!root)return;root.querySelectorAll('table.bf-ctl-tab').forEach(function(table){var labels=Array.from(table.querySelectorAll('thead th')).map(function(th){return th.textContent}),list=document.createElement('div');list.className='bfm-records';table.querySelectorAll('tbody tr').forEach(function(tr){var values=Array.from(tr.children).map(function(td,i){return [labels[i]||'Angabe',td.textContent]});list.append(window.__mobileUI.section(values[0]?.[1]||'Eintrag',values.slice(1)))});table.replaceWith(list)})}
  var bfmSizeTimer;
  function bfmSize(){if(bfmSizeTimer)return;bfmSizeTimer=setTimeout(function(){bfmSizeTimer=null;if(bfmRoot?.isConnected){if(!bfmMobile()){bfmRoot=null;window.openBueroFinanzenModal(gewaehlt)}return}if(bfmMobile()){var original=document.querySelector('#modal:not(.hidden) #modalBody .bf-ueberblick, #modal:not(.hidden) #modalBody .bf-controlling');if(original)bfmOpen(original.classList.contains('bf-controlling')?'controlling':'uebersicht')}},80)}
  window.addEventListener('resize',bfmSize);new MutationObserver(bfmSize).observe(document.documentElement,{attributes:true,attributeFilter:['class']});
})();
