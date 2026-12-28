
/* ============================================================================
   AUSSENDIENST-MODUS · Etappe 3 — Rückweg: Änderungsdatei erzeugen
   ----------------------------------------------------------------------------
   Läuft nur IN der Außendienst-Datei. Ersetzt dort den Export-Dialog aus
   Etappe 1 durch den Rückgabe-Dialog — in der Büro-Datei bleibt alles wie es war.

   WARUM DIE ÄNDERUNGSDATEI AUSREICHT (und der ganze Snapshot nicht zurückmuss):
   Jede Änderungszeile trägt BEIDE Werte — `from` ist der Ausgangsstand vom
   Zeitpunkt des Snapshots, `to` der Stand von unterwegs. Für den Drei-Wege-
   Abgleich im Büro fehlt damit nur noch der dritte Wert, und den liest das Büro
   ohnehin frisch aus seiner eigenen Datenbank. Die Datei bleibt deshalb im
   Kilobyte-Bereich, statt 80 MB zurückzutragen.

   Der volle Rückweg bleibt als Rückfallebene erhalten: dieselbe Änderungsliste
   wandert dann in den Block #embeddedFieldReturn der kompletten HTML. Der
   ursprüngliche Datenblock bleibt dabei unangetastet, die Datei ist also weiter
   als Außendienst-Datei benutzbar.
   ========================================================================== */
(function(){
  'use strict';
  if(!window.__adSnapshotId)return;              /* Büro-Datei: nichts überschreiben */

  function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){
    return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
  function z2(v){return String(v).padStart(2,'0');}
  function stempel(){var d=new Date();return String(d.getFullYear()).slice(2)+z2(d.getMonth()+1)+z2(d.getDate())+'-'+z2(d.getHours())+z2(d.getMinutes());}
	  function kurz(v){
	    if(v===undefined)return '—';
	    if(v===null)return 'leer';
	    var s=typeof v==='object'?JSON.stringify(v):String(v);
	    return s.length>60?s.slice(0,60)+'…':(s===''?'leer':s);
	  }
	  function kopie(x){try{return JSON.parse(JSON.stringify(x||{}));}catch(_e){return x||{};}}
	  function arrAusSpeicher(speicher,key){
	    try{
	      var raw=speicher&&Object.prototype.hasOwnProperty.call(speicher,key)?speicher[key]:localStorage.getItem(key);
	      var v=typeof raw==='string'?JSON.parse(raw):raw;
	      return Array.isArray(v)?v:[];
	    }catch(_e){return [];}
	  }
	  function bueroRoot(bueroLocal,speicher){
	    var root=kopie(bueroLocal||{});
	    root.calendarEvents=arrAusSpeicher(speicher,window.CAL_STORAGE_KEY||'betreuungsbuero.calendarEvents.v1');
	    root.todos=arrAusSpeicher(speicher,window.TODO_STORAGE_KEY||'betreuungsbuero.todos.v1');
	    /* Buero-Kontakte (Kontakt-Rueckweg 30.08.2026): unterwegs angelegte/geaenderte/geloeschte
	       Kontakte reisen im Diff mit und werden im Buero automatisch zurueckgeschrieben
	       (applyBueroKontakte). Der Schluessel liegt je nach Schreiber als Array ODER als
	       {contacts,merges}-Objekt vor - deshalb die Normalisierung. Zusammenfuehrungen
	       (merges) haben kein Server-Pendant: sie erscheinen beim Einspielen ehrlich als
	       "kein Rueckschreibpfad" statt stumm zu verschwinden. */
	    var kroh=speicher&&Object.prototype.hasOwnProperty.call(speicher,'betreuungsbuero.bueroAdress.v1')?speicher['betreuungsbuero.bueroAdress.v1']:(function(){try{return localStorage.getItem('betreuungsbuero.bueroAdress.v1');}catch(_e){return null;}})();
	    var knorm=window.__adKontakteAusRoh?window.__adKontakteAusRoh(kroh):{contacts:[],merges:[]};
	    root.bueroKontakte=knorm.contacts;
	    root.bueroKontaktMerges=knorm.merges;
	    return root;
	  }
	  function dokuAdKind(p){
	    var mt=String(p&&p.mimeType||'').toLowerCase(),fn=String(p&&p.filename||'').toLowerCase();
	    if(/^image\//.test(mt)||/\.(jpe?g|png|webp|gif|heic)$/i.test(fn))return 'image';
	    if(/^audio\//.test(mt)||/\.(mp3|m4a|wav|aac|ogg)$/i.test(fn))return 'audio';
	    if(/^video\//.test(mt)||/\.(mp4|mov|webm)$/i.test(fn))return 'video';
	    return 'document';
	  }
	  function dokuAdTransportCaseData(caseData){
	    var c=kopie(caseData||{});
	    (Array.isArray(c.documentationEntries)?c.documentationEntries:[]).forEach(function(e){
	      e.photos=(Array.isArray(e.photos)?e.photos:[]).map(function(p){
	        var q=kopie(p),kind=q.kind||dokuAdKind(q);
	        q.kind=kind;
	        if(kind==='image'){
	          if(q.previewDataUrl)q.dataUrl=q.previewDataUrl;
	          return q;
	        }
	        if(kind==='audio'||kind==='video'){
	          delete q.dataUrl; delete q.previewDataUrl;
	          q.excludedFromAussendienst=true;
	          q.aussendienstHinweis='Audio-/Videodatei wurde nicht in die Außendienst-Rückgabe übertragen.';
	        }
	        return q;
	      });
	    });
	    return c;
	  }

  /* ---------- aktuellen Stand einsammeln ---------- */
  function staendeJetzt(){
    /* Der offene Fall lebt in `state` und ist in der Registry evtl. veraltet -
       erst zurückschreiben, dann lesen (gleiches Muster wie die Gesamtsicherung). */
    try{ if(typeof window.updateActiveCaseSnapshot==='function')window.updateActiveCaseSnapshot(); }catch(_e){}
    var raus={};
    (window.caseRegistry||[]).forEach(function(e){
      if(!e||!e.state||!e.state.caseData)return;
      /* Zurueck auf die Server-Kennung, gegen die die Basis geschluesselt ist. */
      var schluessel=String(e.adCaseId||e.id||'');
      if(schluessel)raus[schluessel]={label:e.label||'Fall',caseData:e.state.caseData};
    });

    /* Der GEOEFFNETE Fall zusaetzlich direkt aus `state`. Grund: Aendert man unterwegs den
       Namen, aendert sich die App-Kennung — `updateActiveCaseSnapshot()` legt den Stand dann
       unter einer NEUEN Kennung ab, und der Eintrag des Falls bliebe unberuehrt. Damit waeren
       genau die Bearbeitungen unsichtbar, die man gerade gemacht hat. */
    try{
      var aktivId=String(window.__adFallAktuell||'');
      if(aktivId&&window.state&&window.state.caseData){
        var eAktiv=(window.caseRegistry||[]).find(function(x){return String(x.id)===aktivId;});
        var sch=String((eAktiv&&eAktiv.adCaseId)||aktivId);
        raus[sch]={label:(eAktiv&&eAktiv.label)||'Fall',caseData:window.state.caseData};
      }
    }catch(_e){}
    return raus;
  }

  /* ---------- Änderungen berechnen ---------- */
  async function aenderungen(){
    var p=await window.__adPayload();
    if(!p)throw new Error('Der eingebettete Datenblock dieser Datei ist leer.');
    var ad=window.__ad;
    if(!ad||typeof ad.diff!=='function')throw new Error('Die Vergleichsschicht (Etappe 0) fehlt in dieser Datei.');

    var jetzt=staendeJetzt(), raus=[], jeFall={};

    /* Eingefrorener Ausgangsstand (siehe Block 2b). Rückfall auf `p` nur, falls eine ältere
       Datei ohne diesen Stand eingelesen wird. */
	    var BASIS=window.__adBasis||{faelle:p.faelle||[],bueroLocal:(p.buero&&p.buero.bueroLocal)||{},localStorage:(p.buero&&p.buero.localStorage)||{}};
    (BASIS.faelle||[]).forEach(function(f){
      var id=String(f.caseId);
      var basis=dokuAdTransportCaseData((f.state&&f.state.caseData)||{});
      var akt=jetzt[id]?dokuAdTransportCaseData(jetzt[id].caseData):null;
      if(!akt){
        jeFall[id]={label:f.label,anzahl:0,fehlt:true};
        return;                                   /* Fall unterwegs nicht geöffnet/verloren */
      }
      var d=ad.diff(basis,akt);
      d.forEach(function(x){
        raus.push({caseId:id,label:f.label,addr:x.addr,kind:x.kind,from:x.from,to:x.to,
                   id:ad.changeId(window.__adSnapshotId,x)});
      });
      jeFall[id]={label:f.label,anzahl:d.length};
    });

	    /* Bürodaten (Adressbuch, Finanzen, Fahrten, Kontaktmonitor …) sowie die
	       separat gespeicherten Kalender-/Aufgabenlisten mit derselben Mechanik.
	       Genau diese zwei localStorage-Listen fehlten bisher im Rückweg. */
	    var bBasis=bueroRoot(BASIS.bueroLocal||{},BASIS.localStorage||{});
	    var bJetzt=bueroRoot(window.bueroLocal||{},null);
	    var bAnzahl=0;
	    if(bBasis&&bJetzt){
      ad.diff(bBasis,bJetzt).forEach(function(x){
        raus.push({caseId:'__buero',label:'Bürodaten',addr:x.addr,kind:x.kind,from:x.from,to:x.to,
                   id:ad.changeId(window.__adSnapshotId,x)});
        bAnzahl++;
      });
    }
    /* E-Mail folgt NICHT der Vergleichsmechanik: Ein Postausgang ist kein geänderter Feldwert,
       sondern ein Auftrag. Er reist deshalb als eigene Liste mit — unverändert, ungefiltert. */
    var md=window.__adMailDaten||null;
    var mail=md?{postausgang:md.postausgang||[],aktionen:md.aktionen||[],
                 entwuerfe:(md.entwuerfe||[]).filter(function(d){return d&&d.__ad;})}:null;

    return {liste:raus,jeFall:jeFall,buero:bAnzahl,kopf:p.kopf||{},mail:mail};
  }

  /* ---------- Packen ---------- */
  async function packen(text){
    if(typeof CompressionStream==='undefined')return {enc:'plain',data:text};
    try{
      var cs=new CompressionStream('deflate-raw');
      var buf=await new Response(new Blob([text]).stream().pipeThrough(cs)).arrayBuffer();
      var by=new Uint8Array(buf),s='',i,N=0x8000;
      for(i=0;i<by.length;i+=N)s+=String.fromCharCode.apply(null,by.subarray(i,i+N));
      return {enc:'deflate-raw',data:btoa(s)};
    }catch(_e){return {enc:'plain',data:text};}
  }

  async function huelleBauen(erg){
    var kopf={
      typ:'aussendienst-rueckgabe',
      snapshotId:window.__adSnapshotId,
	      erstellt:erg.kopf.erstellt||'',
	      zurueck:new Date().toISOString(),
	      ersteller:erg.kopf.ersteller||'',
	      faelle:erg.kopf.faelle||[],
	      anzahl:erg.liste.length,
	      postausgang:((erg.mail||{}).postausgang||[]).length+((erg.mail||{}).entwuerfe||[]).length
	    };
    var pak=await packen(JSON.stringify({aenderungen:erg.liste,mail:erg.mail||null}));
    var offen={typ:'aussendienst-rueckgabe',v:1,enc:pak.enc,kopf:kopf,data:pak.data};
    try{
      if(window.__adKrypto&&window.__adKrypto.passwort&&window.__adKrypto.passwort())
        offen=await window.__adKrypto.verschluesseln(offen,window.__adKrypto.passwort());
    }catch(e){ throw new Error('Die Änderungsdatei konnte nicht verschlüsselt werden: '+(e&&e.message||e)); }
    return JSON.stringify(offen);
  }

  function speichern(name,text,typ){
    var a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([text],{type:typ||'application/json'}));
    a.download=name;document.body.appendChild(a);a.click();
    setTimeout(function(){URL.revokeObjectURL(a.href);a.remove();},1500);
  }

  /* ---------- Dialog ---------- */
  var STAND=null;

  window.__adOpen=async function(){
    var modal=document.getElementById('modal'); if(!modal)return;
    document.getElementById('modalTitle').textContent='Außendienst – Änderungen zurück ins Büro';
    document.getElementById('modalBody').innerHTML='<p class="ad-lade">Änderungen werden ermittelt …</p>';
    modal.classList.remove('hidden');
    try{ STAND=await aenderungen(); }
    catch(e){
      document.getElementById('modalBody').innerHTML='<div class="ad-warn"><b>Die Änderungen konnten nicht ermittelt werden.</b><br>'+esc(e&&e.message||e)+'</div>';
      return;
    }
    zeichnen();
  };

  function zeichnen(){
    var b=document.getElementById('modalBody'); if(!b||!STAND)return;
    var n=STAND.liste.length;
    var h='<div class="ad-dialog">';

    h+='<p class="ad-intro">Diese Datei trägt die Kennung <b>'+esc(window.__adSnapshotId)+'</b>'
     + (STAND.kopf.erstellt?' (erzeugt am '+esc(String(STAND.kopf.erstellt).slice(0,10).split('-').reverse().join('.'))+')':'')
     + '. Unten steht, was sich seitdem geändert hat.</p>';

    if(!n){
      h+='<div class="ad-sekt"><p class="ad-hint">Es wurden <b>keine Änderungen</b> gefunden. '
       + 'Du kannst die Datei ohne Rückgabe löschen.</p></div>';
    }else{
      h+='<div class="ad-sekt"><div class="ad-sekt-kopf"><h4>'+n+' Änderung'+(n===1?'':'en')+' gefunden</h4></div>';
      h+='<div class="ad-liste">';
      Object.keys(STAND.jeFall).forEach(function(id){
        var f=STAND.jeFall[id];
        h+='<div class="ad-zeile"><span class="ad-name">'+esc(f.label)+'</span>'
         + (f.fehlt?'<span class="ad-sub" style="color:#b4432c">Fall war unterwegs nicht verfügbar</span>'
                   :'<span class="ad-sub">'+f.anzahl+' Änderung'+(f.anzahl===1?'':'en')+'</span>')+'</div>';
      });
      if(STAND.buero)h+='<div class="ad-zeile"><span class="ad-name">Bürodaten</span><span class="ad-sub">'+STAND.buero+' Änderung'+(STAND.buero===1?'':'en')+'</span></div>';
      h+='</div>';

      /* Kleine Vorschau, damit man vor dem Herunterladen sieht, worum es geht. */
      h+='<div class="ad-vorschau"><table><thead><tr><th>Fall</th><th>Feld</th><th>vorher</th><th>jetzt</th></tr></thead><tbody>';
      STAND.liste.slice(0,12).forEach(function(x){
        var p=window.__ad.parse(x.addr);
        h+='<tr><td>'+esc(x.label)+'</td><td>'+esc(p.field||p.list)+'</td>'
         + '<td class="ad-alt">'+esc(kurz(x.from))+'</td><td class="ad-neu">'+esc(kurz(x.to))+'</td></tr>';
      });
      h+='</tbody></table>'+(n>12?'<div class="ad-hint">… und '+(n-12)+' weitere. Die vollständige Liste zeigt das Büro beim Einlesen.</div>':'')+'</div>';
      h+='</div>';
    }

    h+='<div class="ad-sekt"><div class="ad-sekt-kopf"><h4>Rückgabe</h4></div>'
     + '<p class="ad-hint">Die <b>Änderungsdatei</b> ist der übliche Weg — wenige Kilobyte, schnell übertragen. '
     + 'Die vollständige Datei ist die Rückfallebene, falls die kleine Datei verlorengeht.</p>'
     + '<div class="ad-fuss"><div id="adFortschritt" class="ad-fortschritt"></div>'
     + '<button type="button" class="btn" id="adRueck" onclick="window.__adRueckgabe()"'+(n?'':' disabled')+'>Änderungsdatei herunterladen</button>'

     + '</div></div></div>';
    b.innerHTML=h;
  }

  function melden(t){var el=document.getElementById('adFortschritt');if(el)el.textContent=t;try{window.__workToast&&window.__workToast.update('ad-return',{title:'Außendienst-Rückgabe',message:t||'Bitte warten …',progress:.45});}catch(_e){}
    return new Promise(function(r){setTimeout(r,16);});}

  /* schnell=true kommt von der Leiste unten („Zwischenstand sichern") - dann ohne offenen
     Dialog arbeiten und die Änderungen vorher frisch berechnen. */
  /* Fuer die Leiste: die ECHTE Zahl geaenderter Felder. Der Zaehler dort hat bisher
     `saveState()`-Aufrufe gezaehlt - die Anwendung speichert bei jedem Tastendruck, deshalb
     standen dort 63 „Aenderungen" bei vier bearbeiteten Feldern. */
  window.__adAnzahlOffen=async function(){
    var st=await aenderungen();
    return st&&st.liste?st.liste.length:0;
  };

  window.__adRueckgabe=async function(schnell){
    try{
      try{window.__workToast&&window.__workToast.start('ad-return',{title:'Außendienst-Rückgabe',message:'Änderungsdatei wird vorbereitet …',progress:.08});}catch(_e){}
      if(schnell||!STAND)STAND=await aenderungen();
      if(!STAND)return;
      await melden('Änderungsdatei wird gebaut …');
      var txt=await huelleBauen(STAND);
      var kb=Math.max(1,Math.round(txt.length/1024));
	      var baseName='';
	      try{if(typeof window.__fnTplName==='function')baseName=window.__fnTplName('aussendienstRueckgabeJson',{});}catch(_e){}
	      speichern((baseName||((stempel().replace('-',' '))+' Aussendienst Datenmigration'))+'.json',txt);
      /* Der Zähler in der Leiste darf erst jetzt zurückgesetzt werden - vorher wäre
         „alles gesichert" eine Behauptung ohne Datei dahinter. */
      try{ if(typeof window.__adGesichert==='function')window.__adGesichert(); }catch(_e){}
      await melden('Fertig – '+kb+' kB. Diese Datei im Büro über „Außendienst" einlesen.');
      try{window.__workToast&&window.__workToast.success('ad-return','Änderungsdatei erstellt ('+kb+' kB).',{title:'Außendienst-Rückgabe'});}catch(_e){}
      if(schnell&&typeof toast==='function')toast('Zwischenstand gesichert ('+kb+' kB).');
    }catch(e){ await melden(''); try{window.__workToast&&window.__workToast.error('ad-return','Änderungsdatei konnte nicht erzeugt werden: '+(e&&e.message||e),{title:'Außendienst-Rückgabe'});}catch(_e){} alert('Die Änderungsdatei konnte nicht erzeugt werden.\n\n'+(e&&e.message||e)); }
  };

  /* Der Rueckweg ueber eine vollstaendige HTML wurde am 21.07. entfernt (Nutzerentscheidung).
     Er hat in der Praxis nie zuverlaessig funktioniert: ~80 MB schreiben, wieder einlesen und
     parsen - zu viele Stellen, an denen es still schiefgehen kann. Der Weg ueber die kleine
     Aenderungsdatei (.json) bleibt der einzige und ist erprobt. */


  /* Für die Prüfung und für Etappe 4 erreichbar machen. */
  window.__adAenderungen=aenderungen;
})();
