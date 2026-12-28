
/* #170: Datenadministration – pro Fall den rechtlichen Betreuer wählen. Schreibt
   caseData.rechtlicherBetreuer (= Personen-Key norm(Vorname Nachname)); der Qualifikationsmanager
   zählt darüber die Betreuungen (caseCounts). Optionen (Personen) + aktuelle Zuweisung werden
   asynchron nachgeladen (__caseAdminFillBetreuer), gesetzt über den generischen Cross-Case-Writer
   __withCaseWrite (aktiver + fremde Fälle, voller Blob-Cache-Sync). */
(function(){
  'use strict';
  function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
  function toastMsg(m){try{(window.toast||function(){})(m);}catch(_e){}}
  window.__caseAdminFillBetreuer=async function(){
    var selects=document.querySelectorAll('select.da-rb[data-rb-case]');
    var vertretungen=document.querySelectorAll('select.da-vt[data-vt-case]');
    if(!selects.length&&!vertretungen.length)return;
    var persons=[]; try{persons=(window.__qmGatherPersons&&await window.__qmGatherPersons())||[];}catch(_e){}
    /* Etappe 2: p.key ist die Personen-ID. In die AUSWAHL kommen nur aktive Personen; die
       nameVon-Aufloesung weiter unten kennt bewusst ALLE (auch deaktivierte), damit alte
       Zuordnungen lesbar bleiben. */
    var waehlbar=persons.filter(function(p){return p.aktiv!==false;});
    var betr=waehlbar.filter(function(p){return p.art!=='extern'&&p.isBetreuer;});
    var other=waehlbar.filter(function(p){return p.art!=='extern'&&!p.isBetreuer;});
    var externe=waehlbar.filter(function(p){return p.art==='extern';});
    function grp(label,list,sel){ if(!list.length)return ''; return '<optgroup label="'+esc(label)+'">'+list.map(function(p){return '<option value="'+esc(p.key)+'"'+(p.key===sel?' selected':'')+'>'+esc(p.name)+(p.maKennung?' ('+esc(p.maKennung)+')':'')+'</option>';}).join('')+'</optgroup>'; }
    /* Die Leerzeile hiess „— nicht zugewiesen —" bzw. „— keine Vertretung —". Die beiden
       Spalten der Falltabelle sind rund 118px breit; das schnitt den Text mitten im Wort ab
       und schob den Auswahlpfeil aus dem Bild - die Felder sahen aus wie kaputte Textfelder
       (Nutzerfund 28.08. im Bildschirmfoto der Falldaten). Die Spaltenueberschriften sagen
       ohnehin, worum es geht; „ohne" passt in beide Spalten. Der volle Wortlaut steht als
       Titel am Auswahlfeld. */
    function optsFor(sel){ return '<option value="">— ohne —</option>'+grp('Rechtliche Betreuer',betr,sel)+grp('Weitere Mitarbeitende',other,sel); }
    // 1) Optionen SOFORT setzen – unabhängig davon, wie lange das Laden der Fall-Zuweisungen dauert
    //    (früher blockierte ein hängendes __dashAllCases die Auswahl dauerhaft bei „— lädt …").
    selects.forEach(function(s){ s.innerHTML=optsFor(''); s.title='Rechtlicher Betreuer dieses Falls – „ohne“ bedeutet: noch nicht zugewiesen'; });
    /* Die Vertretungsspalte teilt sich denselben Personenkreis und dieselbe kurze Leerzeile;
       nur der erklaerende Titel am Feld unterscheidet die beiden Spalten. */
    /* Externe Person auch je Fall (Nutzerentscheidung 29.08.2026 "Ja, überall"). Seit Etappe 2
       sind Externe regulaere Register-Personen (art extern) - die Gruppe kommt aus derselben
       Personenliste, der Wert ist ihre ID. Nur bei der VERTRETUNG - der rechtliche Betreuer
       des Falls zaehlt im Qualifikationsmanager und bleibt eine interne Person. */
    var externGruppe=externe.length?('<optgroup label="Externe Personen">'+externe.map(function(p){
      return '<option value="'+esc(p.key)+'">'+esc(p.name)+' (extern)</option>';}).join('')+'</optgroup>'):'';
    vertretungen.forEach(function(s){ s.innerHTML=optsFor('')+externGruppe+'<option value="__extern__">Externe Person …</option>'; s.title='Vertretung bei Abwesenheit – „ohne“ bedeutet: keine Vertretung hinterlegt'; });
    // 2) aktuelle Zuweisungen nachziehen (mit Zeitlimit) - EIN Durchlauf fuer beide Spalten
    var assign={},assignVt={};
    try{
      var all=await Promise.race([
        (window.__dashAllCases?window.__dashAllCases():Promise.resolve([])),
        new Promise(function(res){setTimeout(function(){res(null);},8000);})
      ]);
      if(all&&all.length)all.forEach(function(c){
        assign[String(c.caseId)]=(c.caseData&&c.caseData.rechtlicherBetreuer)||'';
        assignVt[String(c.caseId)]=(c.caseData&&c.caseData.vertretung)||'';
      });
    }catch(_e){}
    function nachziehen(auswahl,attr,werte){
      document.querySelectorAll(auswahl).forEach(function(s){
        var cur=werte[String(s.getAttribute(attr))]||'';
        if(!cur)return;
        if(!Array.prototype.some.call(s.options,function(o){return o.value===cur;})){
          /* Etappe 2: Werte sind Personen-IDs. Fehlt die Option, ist die Person deaktiviert
             oder (Externe) geloescht - dann den Klarnamen aus der VOLLEN Personenliste holen;
             eine rohe ID in der Auswahl waere unlesbar. Lokal-Altwerte (Namensschluessel)
             behalten den alten "(nicht in Liste)"-Text. */
          var bekannt=persons.find(function(p){return p.key===cur;});
          var beschriftung=bekannt?(bekannt.name+(bekannt.art==='extern'?' (extern)':'')+(bekannt.aktiv===false?' (deaktiviert)':''))
            :(/^[0-9a-f-]{32,36}$/.test(cur)?'Unbekannte Person (nicht im Register)':cur+' (nicht in Liste)');
          s.insertAdjacentHTML('beforeend','<option value="'+esc(cur)+'">'+esc(beschriftung)+'</option>');
        }
        s.value=cur;
        /* Merker fuer den Abbruch der Extern-Eingabe: dahin faellt die Auswahl zurueck. */
        s.dataset.vorher=cur;
      });
    }
    nachziehen('select.da-rb[data-rb-case]','data-rb-case',assign);
    nachziehen('select.da-vt[data-vt-case]','data-vt-case',assignVt);
    /* Greift fuer einen Fall ein Vertretungsplan-Zeitraum (Admin-Panel), wird das an der Spalte
       vermerkt - die Fall-Angabe bleibt vorrangig, der Plan ergaenzt nur die Erklaerung. */
    try{
      if(window.__vertretungsplanAktiv){
        var plan=await window.__vertretungsplanAktiv();
        /* Der Plan speichert Personen-IDs (Etappe 2) - hier den Klarnamen zeigen; Externe
           erkennbar machen. */
        var nameVon=function(k){
          var p=persons.find(function(x){return x.key===k;});
          if(!p)return String(k==null?'':k);
          return p.name+(p.art==='extern'?' (extern)':(p.maKennung?' ('+p.maKennung+')':''));};
        document.querySelectorAll('select.da-vt[data-vt-case]').forEach(function(s){
          if(s.value)return;
          var fall=String(s.getAttribute('data-vt-case'));
          var betreuer=assign[fall]||'';
          var eintrag=betreuer?plan[betreuer]:null;
          if(eintrag){
            s.title='Laut Vertretungsplan derzeit vertreten durch '+nameVon(eintrag.vertretung)+' ('+eintrag.zeitraum+')';
            s.insertAdjacentHTML('afterbegin','<option value="" selected>— laut Plan: '+esc(nameVon(eintrag.vertretung))+' —</option>');
          }
        });
      }
    }catch(_e){}
  };
  // Speichern OHNE Fallwechsel: direkter Stammdaten-PATCH auf den Zielfall. Der frühere Weg über
  // __withCaseWrite öffnete den fremden Fall (und schloss ihn wieder) – dadurch lud das Menü neu.
  /* Bugjagd 30.08.2026: schlaegt das Speichern fehl (403, Netz), springt die Auswahl auf den
     gespeicherten Stand (dataset.vorher) zurueck - vorher zeigte sie den NICHT gespeicherten
     neuen Wert, und der naechste Blick glaubte einer Zuweisung, die es nie gab. */
  function caseWahlZurueck(sel,attribut,caseId){
    try{
      var el=sel||document.querySelector('select['+attribut+'="'+(window.CSS&&CSS.escape?CSS.escape(String(caseId)):String(caseId))+'"]');
      if(el)el.value=el.dataset.vorher||'';
    }catch(_e){}
  }
  window.__caseSetBetreuer=async function(caseId,val){
    if(!caseId)return; val=val||'';
    /* Demo: Zuweisung direkt in den RAM-Bestand (Registry-State = Cache-Objekt, s. demoBoot). */
    if(window.__demoModus){
      try{
        var zielB=(window.caseRegistry||[]).find(function(r){return String(r.id)===String(caseId);});
        if(!zielB){toastMsg('Vorführfall nicht gefunden.');return;}
        zielB.state.caseData=zielB.state.caseData||{};
        zielB.state.caseData.rechtlicherBetreuer=val;
        var offenB='';try{offenB=String(window.caseIdentityOf(state)||'');}catch(_e){}
        if(offenB===String(caseId)&&state&&state.caseData){state.caseData.rechtlicherBetreuer=val;try{if(typeof saveState==='function')saveState();}catch(_e){}}
        try{if(typeof saveCaseRegistry==='function')saveCaseRegistry();}catch(_e){}
        toastMsg(val?'Rechtlicher Betreuer zugewiesen.':'Zuweisung entfernt.');
        try{var sB=document.querySelector('select[data-rb-case="'+(window.CSS&&CSS.escape?CSS.escape(String(caseId)):String(caseId))+'"]');if(sB)sB.dataset.vorher=val;}catch(_e){}
      }catch(_e){toastMsg('Zuweisung fehlgeschlagen.');}
      return;
    }
    try{
      var activeId=window.__offenerFallId?window.__offenerFallId():(window.__activeServerCaseId||'');
      if(String(caseId)===String(activeId)&&typeof state!=='undefined'&&state&&state.caseData){
        state.caseData.rechtlicherBetreuer=val;
        try{if(typeof saveState==='function')saveState();}catch(_e){}
      }else{
        var r=await fetch('/api/cases/'+encodeURIComponent(caseId)+'/stammdaten',{method:'PATCH',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({patches:[{path:'rechtlicherBetreuer',value:val}]})});
        if(!r||!r.ok){toastMsg('Zuweisung fehlgeschlagen.');caseWahlZurueck(null,'data-rb-case',caseId);return;}
        try{var tc=window.__onlineCaseCache&&window.__onlineCaseCache.get(caseId); if(tc&&tc.data&&tc.data.stammdaten)tc.data.stammdaten.rechtlicherBetreuer=val;}catch(_e){}
      }
      toastMsg(val?'Rechtlicher Betreuer zugewiesen.':'Zuweisung entfernt.');
      try{var s2=document.querySelector('select[data-rb-case="'+(window.CSS&&CSS.escape?CSS.escape(String(caseId)):String(caseId))+'"]');if(s2)s2.dataset.vorher=val;}catch(_e){}
    }catch(_e){toastMsg('Zuweisung fehlgeschlagen.');caseWahlZurueck(null,'data-rb-case',caseId);}
  };
  /* Vertretung je Fall - reine ANGABE (vergibt bewusst KEINE Zugriffsrechte; Rechte haengen an der
     Fallfreigabe, siehe server/src/modules/cases/case-visibility.js). Speicherweg identisch zum
     rechtlichen Betreuer: aktiver Fall in den State, fremder Fall per Stammdaten-PATCH. */
  /* Die Wahl "Externe Person …" oeffnet ein Namensfeld IN der Zelle (Enter uebernimmt,
     Escape bricht ab, Verlassen mit Inhalt uebernimmt) - ein Systemdialog (prompt) saehe
     nach Fremdkoerper aus und liesse sich nicht abbrechen, ohne die Auswahl zu verstellen. */
  function caseVertretungExternFragen(caseId,sel){
    var zelle=sel.parentElement;
    if(!zelle||zelle.querySelector('.da-vt-extern'))return;
    var f=document.createElement('input');
    f.type='text';f.className='da-vt-extern';
    f.placeholder='Name der externen Person';
    f.setAttribute('aria-label','Name der externen Vertretung');
    f.style.cssText='display:block;margin-top:4px;width:100%;box-sizing:border-box;font-size:11px;padding:3px 5px;max-width:220px';
    var fertig=false;
    function zurueck(){if(fertig)return;fertig=true;f.remove();sel.value=sel.dataset.vorher||'';}
    async function uebernehmen(){
      if(fertig)return;
      var name=f.value.trim();
      if(!name){zurueck();return;}
      fertig=true;
      /* Etappe 2: die externe Person entsteht ALS Register-Person - der Fallwert ist ihre ID.
         Erst anlegen, dann setzen: ohne Person gaebe es keinen Wert, den man setzen koennte. */
      var wert='';
      /* Demo: Register-Person im RAM statt POST /api/persons. */
      if(window.__demoModus){
        var pDemo={id:'demo-pers-ext-'+Date.now(),lastName:name,name:name,art:'extern',aktiv:true};
        try{(window.bueroLocal.persons=window.bueroLocal.persons||[]).push(pDemo);if(typeof saveBueroLocal==='function')saveBueroLocal();}catch(_e){}
        wert=pDemo.id;
      }
      else try{
        var r=await fetch('/api/persons',{method:'POST',credentials:'same-origin',
          headers:{'Content-Type':'application/json'},body:JSON.stringify({lastName:name,art:'extern'})});
        var d=await r.json().catch(function(){return {}});
        if(!r.ok){toastMsg(d.error||'Externe Person konnte nicht angelegt werden.');fertig=false;zurueck();return;}
        wert=d.person.id;
      }catch(_e){toastMsg('Server nicht erreichbar.');fertig=false;zurueck();return;}
      if(!Array.prototype.some.call(sel.options,function(o){return o.value===wert;}))
        sel.insertAdjacentHTML('beforeend','<option value="'+esc(wert)+'">'+esc(name)+' (extern)</option>');
      sel.value=wert;
      f.remove();
      window.__caseSetVertretung(caseId,wert,sel);
    }
    f.addEventListener('keydown',function(ev){if(ev.key==='Enter'){ev.preventDefault();uebernehmen()}if(ev.key==='Escape'){zurueck()}});
    /* Zeitversetzt, damit ein Klick auf eine andere Stelle erst den Klick, dann das Feld erledigt. */
    f.addEventListener('blur',function(){setTimeout(function(){f.value.trim()?uebernehmen():zurueck()},0)});
    zelle.appendChild(f);
    f.focus();
  }
  window.__caseSetVertretung=async function(caseId,val,el){
    if(!caseId)return; val=val||'';
    if(val==='__extern__'){if(el)caseVertretungExternFragen(caseId,el);return;}
    /* Demo: wie beim rechtlichen Betreuer - RAM-Bestand statt Stammdaten-PATCH. */
    if(window.__demoModus){
      try{
        var zielV=(window.caseRegistry||[]).find(function(r){return String(r.id)===String(caseId);});
        if(!zielV){toastMsg('Vorführfall nicht gefunden.');return;}
        zielV.state.caseData=zielV.state.caseData||{};
        zielV.state.caseData.vertretung=val;
        var offenV='';try{offenV=String(window.caseIdentityOf(state)||'');}catch(_e){}
        if(offenV===String(caseId)&&state&&state.caseData){state.caseData.vertretung=val;try{if(typeof saveState==='function')saveState();}catch(_e){}}
        try{if(typeof saveCaseRegistry==='function')saveCaseRegistry();}catch(_e){}
        toastMsg(val?'Vertretung eingetragen.':'Vertretung entfernt.');
        try{if(el)el.dataset.vorher=val;}catch(_e){}
      }catch(_e){toastMsg('Vertretung konnte nicht gespeichert werden.');}
      return;
    }
    try{
      var activeId=window.__offenerFallId?window.__offenerFallId():(window.__activeServerCaseId||'');
      if(String(caseId)===String(activeId)&&typeof state!=='undefined'&&state&&state.caseData){
        state.caseData.vertretung=val;
        try{if(typeof saveState==='function')saveState();}catch(_e){}
      }else{
        var r=await fetch('/api/cases/'+encodeURIComponent(caseId)+'/stammdaten',{method:'PATCH',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({patches:[{path:'vertretung',value:val}]})});
        if(!r||!r.ok){toastMsg('Vertretung konnte nicht gespeichert werden.');caseWahlZurueck(el,'data-vt-case',caseId);return;}
        try{var tc=window.__onlineCaseCache&&window.__onlineCaseCache.get(caseId); if(tc&&tc.data&&tc.data.stammdaten)tc.data.stammdaten.vertretung=val;}catch(_e){}
      }
      toastMsg(val?'Vertretung eingetragen.':'Vertretung entfernt.');
      try{if(el)el.dataset.vorher=val;}catch(_e){}
    }catch(_e){toastMsg('Vertretung konnte nicht gespeichert werden.');caseWahlZurueck(el,'data-vt-case',caseId);}
  };
})();
