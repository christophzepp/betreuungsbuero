
/* ============================================================================
   AUSSENDIENST-MODUS · Lokale Änderungsliste
   ----------------------------------------------------------------------------
   Läuft nur in der Außendienst-Datei. Sie zeigt unterwegs denselben Änderungsstand,
   der später als Rückgabedatei ins Büro geht — einmal verständlich gruppiert und
   einmal technisch mit Feldadressen.
   ========================================================================== */
(function(){
  'use strict';
  if(!window.__adSnapshotId)return;

  var ANSICHT='menschlich';
  var STAND=null;

  function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){
    return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
  function kanon(v){try{return window.__ad.kanon(v,true);}catch(_e){try{return JSON.stringify(v);}catch(_e2){return String(v);}}}
  function kurz(v){
    if(v===undefined)return '—';
    if(v===null||v==='')return 'leer';
    var s=typeof v==='object'?JSON.stringify(v):String(v);
    return s.length>90?s.slice(0,90)+'…':s;
  }
  function parse(addr){
    try{return window.__ad&&window.__ad.parse?window.__ad.parse(addr):{};}catch(_e){return {};}
  }

  var ROOT_LABELS={
    person:'Stammdaten',care:'Betreuung',budget:'Finanzen',health:'Gesundheit',
    insurance:'Versicherung',housing:'Wohnen',legal:'Rechtliches',assets:'Vermögen',
    family:'Familie',work:'Arbeit',settings:'Einstellungen'
  };
  var LIST_LABELS={
    documentationEntries:'Falldokumentation',contacts:'Kontakte',fristen:'Fristen',
    deadlines:'Fristen',tasks:'Aufgaben',taskEntries:'Aufgaben',calendar:'Kalender',
    calendarEvents:'Kalender',appointments:'Kalender',todos:'Aufgaben',
    benefits:'Leistungen',banks:'Bankverbindungen',handkasse:'Handkasse',
    debts:'Schulden',schuldenregulierung:'Schuldenregulierung',
    qualificationEntries:'Qualifikationen',qualifications:'Qualifikationen',
    contactMonitor:'Kontaktmonitor',approvals:'Betreuungsgerichtliche Genehmigungen',
    permissions:'Berechtigungen',invoices:'Ausgangsrechnungen',trips:'Fahrtkostennachweis',
    financeTransactions:'Buchungen',financeReceipts:'Belege',financeStatements:'Kontoauszüge'
  };
  var FIELD_LABELS={
    birthName:'Geburtsname',firstName:'Vorname',lastName:'Nachname',title:'Titel',
    address:'Adresse',street:'Straße',streetOnly:'Straße',house:'Hausnummer',
    houseNumber:'Hausnummer',zip:'PLZ',postalCode:'PLZ',city:'Ort',country:'Land',
    phone:'Telefon',mobile:'Mobil',email:'E-Mail',date:'Datum',detail:'Details',
    freeDetail:'Freitext',actorGroup:'Personengruppe',contactType:'Kontaktart',
    status:'Status',note:'Notiz',subject:'Betreff',description:'Beschreibung',
    amount:'Betrag',account:'Konto',recipient:'Empfänger/Sender',counterparty:'Empfänger/Sender',
    purpose:'Zweck',courtName:'Gericht',court:'Gericht',fileNumber:'Aktenzeichen',
    caseNumber:'Aktenzeichen',role:'Rolle',active:'Aktiv',start:'Beginn',end:'Ende',
    dueDate:'Fälligkeit',invoiceNumber:'Rechnungsnummer',issuer:'Aussteller'
  };

  function menschenwort(s){
    s=String(s||'');
    if(!s)return 'Feld';
    if(FIELD_LABELS[s])return FIELD_LABELS[s];
    return s.replace(/[_-]+/g,' ')
      .replace(/([a-z])([A-Z])/g,'$1 $2')
      .replace(/\b\w/g,function(c){return c.toUpperCase();});
  }
  function feldLabel(z){
    var p=parse(z.addr), teile=String(z.addr||'').split('.');
    var raw=p.field||teile[teile.length-1]||z.addr;
    return menschenwort(raw);
  }
  function bereichLabel(z){
    if(z.caseId==='__buero')return 'Bürodaten';
    var p=parse(z.addr);
    if(p.list)return LIST_LABELS[p.list]||menschenwort(p.list);
    var root=String(z.addr||'').split('.')[0];
    return ROOT_LABELS[root]||'Falldaten';
  }
  function eintragLabel(z){
    var p=parse(z.addr);
    if(!p.list)return '';
    var basis=LIST_LABELS[p.list]||menschenwort(p.list);
    return p.key?basis+' · Eintrag '+kurz(p.key):basis;
  }
  function clusterKey(z){
    var p=parse(z.addr), teile=String(z.addr||'').split('.');
    if(p.list)return z.caseId+'|liste|'+p.list+'|'+(p.key||'__neu')+'|'+(z.kind||'set');
    if(teile[0]==='person'){
      if(/^(street|streetOnly|house|houseNumber|address|zip|postalCode|city|country|email|phone|mobile|fax)$/i.test(teile[1]||''))return z.caseId+'|person|anschrift';
      if(/^(title|firstName|lastName|birthName|birthDate|gender|birthPlace|birthCountry|nationality|religion)$/i.test(teile[1]||''))return z.caseId+'|person|identitaet';
    }
    return z.caseId+'|scalar|'+(teile[0]||z.addr)+'|'+(teile[1]||z.addr);
  }
  function clusterTitel(rows){
    var z=rows[0], p=parse(z.addr);
    if(rows.length===1){
      if(z.kind==='add')return feldLabel(z)+' neu angelegt';
      if(z.kind==='del')return feldLabel(z)+' gelöscht';
      return feldLabel(z)+' geändert';
    }
    if(p.list){
      var name=LIST_LABELS[p.list]||menschenwort(p.list);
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
    var z=rows[0], meta=bereichLabel(z), e=eintragLabel(z);
    if(e)meta=e;
    return meta;
  }
  function wertBlock(label,wert,klasse){
    return '<div class="ad-human-value '+(klasse||'')+'"><span>'+esc(label)+'</span><strong>'+esc(kurz(wert))+'</strong></div>';
  }
  function statusLabel(z){
    if(z.kind==='del')return 'gelöscht';
    if(z.kind==='add')return 'neu';
    return 'geändert';
  }

  function gruppen(){
    var g={};
    (STAND&&STAND.liste||[]).forEach(function(z,i){
      z.i=i;
      (g[z.caseId]=g[z.caseId]||[]).push(z);
    });
    return g;
  }
  function stats(){
    var mail=STAND&&STAND.mail||{};
    var mails=((mail.postausgang||[]).length)+((mail.entwuerfe||[]).length);
    var n=(STAND&&STAND.liste||[]).length;
    var faelle={};
    (STAND&&STAND.liste||[]).forEach(function(z){faelle[z.caseId]=1;});
    return {aenderungen:n,faelle:Object.keys(faelle).length,mails:mails};
  }

  function viewbar(){
    return '<div class="ad-viewbar">'
      +'<div class="ad-viewseg" role="tablist" aria-label="Ansicht">'
      +'<button type="button" class="'+(ANSICHT==='menschlich'?'active':'')+'" onclick="window.__adLocalView(&quot;menschlich&quot;)">Verständlich</button>'
      +'<button type="button" class="'+(ANSICHT==='technik'?'active':'')+'" onclick="window.__adLocalView(&quot;technik&quot;)">Technisch</button>'
      +'</div><div class="ad-viewhint">'+(ANSICHT==='menschlich'
        ?'Arbeitsprotokoll nach Fall und Bereich gruppiert.'
        :'Feldadressen und Rohwerte, exakt wie sie in die Rückgabedatei gehen.')+'</div></div>';
  }

  function mailHTML(){
    var mail=STAND&&STAND.mail||{}, pa=mail.postausgang||[], ent=mail.entwuerfe||[];
    if(!pa.length&&!ent.length)return '';
    var alle=pa.concat(ent);
    return '<section class="ad-human-case"><div class="ad-human-casehead"><div><h4>Postausgang</h4><span>'
      +alle.length+' vorbereitete Nachricht'+(alle.length===1?'':'en')+' · Versand erst im Büro</span></div></div>'
      +'<div class="ad-human-list">'+alle.map(function(m){
        var an=[].concat(m.to||[]).map(function(a){return typeof a==='string'?a:(a&&(a.address||a.name)||'');}).filter(Boolean).join(', ');
        return '<article class="ad-human-change ad-human-uebernehmen"><div class="ad-human-main ad-human-main-full">'
          +'<div class="ad-human-rowtop"><div><div class="ad-human-title">'+esc(m.subject||'(ohne Betreff)')+'</div>'
          +'<div class="ad-human-meta">E-Mail<span>'+esc(String(m.angelegtAm||'').slice(0,16).replace('T',' ')||'ohne Datum')+'</span></div></div>'
          +'<span class="ad-emp ad-emp-uebernehmen">vorbereitet</span></div>'
          +'<div class="ad-human-values">'+wertBlock('An',an||'—','new')+wertBlock('Status','Noch nicht versendet','old')+'</div></div></article>';
      }).join('')+'</div></section>';
  }

  function menschlich(){
    var g=gruppen(), h='<div class="ad-human">';
    Object.keys(g).forEach(function(cid){
      var rows=g[cid], buckets={};
      rows.forEach(function(z){(buckets[clusterKey(z)]=buckets[clusterKey(z)]||[]).push(z);});
      h+='<section class="ad-human-case"><div class="ad-human-casehead"><div><h4>'+esc(rows[0].label||cid)+'</h4><span>'
        +rows.length+' Änderung'+(rows.length===1?'':'en')+'</span></div></div><div class="ad-human-list">';
      Object.keys(buckets).forEach(function(k){
        var bs=buckets[k];
        h+='<article class="ad-human-change ad-human-uebernehmen"><div class="ad-human-main ad-human-main-full">'
          +'<div class="ad-human-rowtop"><div><div class="ad-human-title">'+esc(clusterTitel(bs))+'</div>'
          +'<div class="ad-human-meta">'+esc(clusterMeta(bs))+(bs.length>1?'<span>'+bs.length+' Felder</span>':'')+'</div></div>'
          +'<span class="ad-emp ad-emp-uebernehmen">'+esc(statusLabel(bs[0]))+'</span></div>';
        bs.forEach(function(z){
          h+='<div class="ad-human-field"><div class="ad-human-fieldhead"><strong>'+esc(feldLabel(z))+'</strong>'
            +'<span class="ad-feldpfad">'+esc(z.addr)+'</span></div>'
            +'<div class="ad-human-values">'+wertBlock('Vorher',z.from,'old')+wertBlock(z.kind==='del'?'Danach':'Neu',z.to,'new')+'</div></div>';
        });
        h+='</div></article>';
      });
      h+='</div></section>';
    });
    h+=mailHTML();
    return h+'</div>';
  }

  function technisch(){
    var g=gruppen(), h='';
    Object.keys(g).forEach(function(cid){
      var rows=g[cid];
      h+='<div class="ad-gruppe"><div class="ad-gruppe-kopf">'+esc(rows[0].label||cid)+' <small>'+rows.length+' Änderung'+(rows.length===1?'':'en')+'</small></div>'
        +'<table class="ad-tab"><thead><tr><th>Adresse</th><th>Art</th><th>Ausgangsstand</th><th>Unterwegs</th></tr></thead><tbody>';
      rows.forEach(function(z){
        h+='<tr><td class="ad-c-feld"><span class="ad-feldname">'+esc(z.addr)+'</span><span class="ad-feldpfad">'+esc(bereichLabel(z))+'</span></td>'
          +'<td class="ad-c-emp"><span class="ad-emp ad-emp-uebernehmen">'+esc(z.kind||'set')+'</span></td>'
          +'<td class="ad-c-wert">'+esc(kurz(z.from))+'</td><td class="ad-c-wert ad-w-neu">'+esc(kurz(z.to))+'</td></tr>';
      });
      h+='</tbody></table></div>';
    });
    var mail=STAND&&STAND.mail||{}, alle=(mail.postausgang||[]).concat(mail.entwuerfe||[]);
    if(alle.length){
      h+='<div class="ad-gruppe"><div class="ad-gruppe-kopf">Postausgang <small>'+alle.length+' Nachricht'+(alle.length===1?'':'en')+'</small></div>'
        +'<table class="ad-tab"><thead><tr><th>Betreff</th><th>An</th><th>Status</th></tr></thead><tbody>'
        +alle.map(function(m){
          var an=[].concat(m.to||[]).map(function(a){return typeof a==='string'?a:(a&&(a.address||a.name)||'');}).filter(Boolean).join(', ');
          return '<tr><td class="ad-c-wert">'+esc(m.subject||'(ohne Betreff)')+'</td><td class="ad-c-wert">'+esc(an||'—')+'</td><td>offline vorbereitet</td></tr>';
        }).join('')+'</tbody></table></div>';
    }
    return h;
  }

  function render(){
    var b=document.getElementById('modalBody'); if(!b||!STAND)return;
    var s=stats();
    document.getElementById('modalTitle').textContent='Außendienst – eigene Änderungen';
    var h='<div class="ad-dialog"><p class="ad-intro">Lokale Änderungsliste für <b>'+esc(window.__adSnapshotId)+'</b>. '
      +'Diese Ansicht schreibt nichts; sie zeigt nur, was seit dem Erzeugen der Außendienstdatei bearbeitet wurde.</p>'
      +'<div class="ad-bilanz"><span class="ad-pill ok">'+s.aenderungen+' Änderung'+(s.aenderungen===1?'':'en')+'</span>'
      +'<span class="ad-pill neutral">'+s.faelle+' '+(s.faelle===1?'betroffener Fall':'betroffene Fälle')+'</span>'
      +(s.mails?'<span class="ad-pill neutral">'+s.mails+' Mail'+(s.mails===1?'':'s')+' vorbereitet</span>':'')
      +'</div>'+viewbar();
    if(!s.aenderungen&&!s.mails){
      h+='<div class="ad-sekt"><p class="ad-hint">Noch keine Änderungen gefunden. Sobald du unterwegs Stammdaten, Listen, Kalender, Aufgaben oder Mails bearbeitest, erscheinen sie hier.</p></div>';
    }else{
      h+=(ANSICHT==='technik'?technisch():menschlich());
    }
    h+='<div class="ad-final-actions"><button type="button" class="btn light" onclick="window.__adRueckgabe&&window.__adRueckgabe(true)">Änderungsdatei herunterladen</button><button type="button" class="btn secondary" onclick="closeModal()">Schließen</button></div></div>';
    b.innerHTML=h;
  }

  window.__adLocalView=function(modus){
    ANSICHT=modus==='technik'?'technik':'menschlich';
    render();
  };
  window.__adLokaleAenderungen=async function(){
    var modal=document.getElementById('modal'); if(!modal)return;
    document.getElementById('modalTitle').textContent='Außendienst – eigene Änderungen';
    document.getElementById('modalBody').innerHTML='<p class="ad-lade">Änderungen werden ermittelt …</p>';
    modal.classList.remove('hidden');
    try{
      if(typeof window.__adAenderungen!=='function')throw new Error('Die Änderungsermittlung ist noch nicht bereit.');
      STAND=await window.__adAenderungen();
      STAND.liste=(STAND.liste||[]).filter(function(z){return kanon(z.from)!==kanon(z.to);});
      render();
    }catch(e){
      document.getElementById('modalBody').innerHTML='<div class="ad-warn"><b>Die Änderungsliste konnte nicht ermittelt werden.</b><br>'+esc(e&&e.message||e)+'</div>';
    }
  };
})();
