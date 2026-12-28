
/* Zentrale Export-Ablage (D27): Jeder Datei-Download der Software kann zusaetzlich als echte
   Kopie im Dokumentenspeicher landen - aus / nachfragen (Ordnerwahl) / automatisch (fester
   Ordner, Standard "Exporte" im aktiven Fall bzw. der Bueroorganisation). Der Baustein ist
   modulunabhaengig (laedt Ordnerlisten selbst); Einstellung persoenlich je Geraet. */
(function(){
'use strict';
var K='dokAblageV1';
function lesen(){try{return Object.assign({modus:'aus',ziel:'Exporte'},JSON.parse(localStorage.getItem(K)||'{}'));}catch(_e){return {modus:'aus',ziel:'Exporte'};}}
function schreiben(p){try{var c=lesen();Object.assign(c,p||{});localStorage.setItem(K,JSON.stringify(c));return c;}catch(_e){return lesen();}}
function toast(m){try{(window.toast||console.log)(m);}catch(_e){}}
function fallKtx(){var id=String(window.__activeServerCaseId||'');return id?{area:'case',caseId:id}:{area:'office',caseId:''};}
async function ordnerListe(area,caseId){
  var r=await fetch('/api/documents/tree?area='+encodeURIComponent(area)+'&caseId='+encodeURIComponent(caseId||''),{credentials:'same-origin'});
  if(!r.ok)throw new Error('Ordnerliste nicht ladbar ('+r.status+')');
  var j=await r.json(),alle=j.folders||[],out=[{id:'',pfad:'(Hauptordner)',name:'(Hauptordner)',parentId:null}];
  (function kinder(pid,pfx){
    alle.filter(function(f){return String(f.parentId||'')===pid;})
      .sort(function(a,b){return String(a.name).localeCompare(String(b.name),'de');})
      .forEach(function(f){var p=pfx?pfx+' / '+f.name:String(f.name);out.push({id:f.id,pfad:p,name:String(f.name),parentId:pid});kinder(String(f.id),p);});
  })('','');
  return out;
}
async function ordnerSicherstellen(area,caseId,pfad){
  var r=await fetch('/api/documents/folders/bulk',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({area:area,caseId:caseId||'',paths:[String(pfad||'Exporte')]})});
  if(!r.ok)throw new Error('Zielordner nicht anlegbar');
  var liste=await ordnerListe(area,caseId);
  var norm=String(pfad||'Exporte').split('/').map(function(s){return s.trim();}).filter(Boolean).join(' / ').toLowerCase();
  var tr=liste.find(function(o){return o.pfad.toLowerCase()===norm;});
  return tr?tr.id:'';
}
async function hochladen(area,caseId,folderId,name,mime,b64){
  var r=await fetch('/api/documents/files',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({area:area,caseId:caseId||'',folderId:folderId||'',fileName:name,mimeType:mime||'application/octet-stream',dataBase64:b64})});
  if(!r.ok){var j=null;try{j=await r.json();}catch(_e){}throw new Error((j&&j.error)||('HTTP '+r.status));}
  /* Der Server antwortet auf POST /api/documents/files mit 201 und {id,name,ocrStatus}.
     Die Id der angelegten Datei wird zurueckgegeben (frueher: nichts). Sie hat zurzeit KEINEN
     Leser - das darauf aufbauende Merkmal "Datei nachweislich gespeichert" wurde am 2026-07-27
     entfernt (Begruendung bei downloadPdfBytes). Die Rueckgabe bleibt, weil sie fuer sich
     richtig ist und ein Ansehen-Knopf auf die ECHTE Datei zeigen koennte statt auf den
     rekonstruierten Schnappschuss. Alle Aufrufer ignorieren den Rueckgabewert. */
  var erg=null;try{erg=await r.json();}catch(_e2){}
  return (erg&&erg.id)?String(erg.id):'';
}
function b64Von(blob){return new Promise(function(res,rej){var fr=new FileReader();fr.onload=function(){res(String(fr.result).split(',')[1]||'');};fr.onerror=rej;fr.readAsDataURL(blob);});}
function esc2(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
/* D52: ktxIn erlaubt dem Aufrufer, einen ANDEREN Fall vorzugeben als den gerade geoeffneten -
   der Posteingang arbeitet je Dokument mit dessen eigener Fall-Zuordnung. */
/* ---------- D60: navigierender Ordner-Wähler ----------
   Statt aller Pfade in einem Ausklappmenü: immer nur die Unterordner der aktuellen Ebene, dazu
   Breadcrumb und Sofortsuche. Das bleibt auch bei hunderten Ordnern je Betreuung bedienbar.
   host = Element, in das gerendert wird; onWahl(id) meldet die aktuelle Zielwahl nach außen. */
function owStil(dok){
  dok=dok||document;
  if(dok.getElementById('ow-stil'))return;
  var s=dok.createElement('style');
  s.id='ow-stil';
  s.textContent='.ow-kopf{display:flex;flex-direction:column;gap:6px;margin-bottom:6px}'
    +'.ow-suche{width:100%;box-sizing:border-box;height:30px;border:1px solid #c9d7e2;border-radius:7px;padding:0 9px;font:inherit;font-size:12.5px}'
    +'.ow-brot{display:flex;flex-wrap:wrap;align-items:center;gap:2px;font-size:11.5px}'
    +'.ow-krume{border:none;background:transparent;color:#1f4e79;cursor:pointer;padding:1px 4px;border-radius:5px;font:inherit;font-size:11.5px}'
    +'.ow-krume:hover{background:#e8f1f9}'
    +'.ow-sep{color:#9fb0bf}'
    +'.ow-liste{border:1px solid #dde6ee;border-radius:8px;max-height:34vh;overflow:auto;background:#fff}'
    +'.ow-zeile{display:flex;align-items:center;gap:8px;padding:6px 9px;cursor:pointer;border-bottom:1px solid #f0f4f8}'
    +'.ow-zeile:last-child{border-bottom:none}'
    +'.ow-zeile:hover{background:#f3f8fd}'
    +'.ow-aktiv{background:#e3effa;font-weight:600}'
    +'.ow-ic{flex:0 0 auto;display:inline-flex;align-items:center;color:#5b7b9a}'
    +'.ow-name{flex:1;min-width:0;overflow-wrap:anywhere;font-size:12.5px}'
    +'.ow-rein{border:1px solid #cddced;background:#fff;color:#1f4e79;border-radius:6px;padding:1px 8px;font-size:11px;cursor:pointer;flex:0 0 auto}'
    +'.ow-hoch{color:#5a6b7a}'
    +'.ow-leer{padding:10px;color:#5a6b7a;font-size:12.5px}'
    +'.ow-ziel{margin-top:6px;font-size:12px;color:#33506b;overflow-wrap:anywhere}';
  (dok.head||dok.body).appendChild(s);
}
var OW_SVG_ORDNER='<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path></svg>';
var OW_SVG_HOCH='<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V6"></path><path d="M5 13l7-7 7 7"></path></svg>';
function ordnerWaehler(host,onWahl){
  /* D65: Stil in das Dokument legen, in dem der Waehler steht (Pop-out!). */
  try{owStil(host&&host.ownerDocument);}catch(_e){}
  var alle=[],aktuell='',such='',gewaehlt='';
  var q=function(v){return String(v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');};
  function eintrag(id){return alle.filter(function(o){return String(o.id)===String(id);})[0]||null;}
  function pfadVon(id){var e=eintrag(id);return (id&&e)?e.pfad:'(Hauptordner)';}
  function kinder(pid){return alle.filter(function(o){return o.id&&String(o.parentId||'')===String(pid||'');});}
  function kette(id){
    var w=[],e=eintrag(id);
    while(e&&e.id){w.unshift(e);e=eintrag(e.parentId||'');}
    return w;
  }
  function zeichnen(){
    if(!host)return;
    var suchTreffer=such?alle.filter(function(o){return o.id&&o.pfad.toLowerCase().indexOf(such.toLowerCase())>=0;}).slice(0,200):null;
    var brot='<button type="button" data-ow-go="" class="ow-krume">Hauptordner</button>'
      +kette(aktuell).map(function(o){return '<span class="ow-sep">/</span><button type="button" data-ow-go="'+q(o.id)+'" class="ow-krume">'+q(o.name)+'</button>';}).join('');
    var liste;
    if(suchTreffer){
      liste=suchTreffer.length
        ?suchTreffer.map(function(o){return '<div class="ow-zeile'+(String(o.id)===String(gewaehlt)?' ow-aktiv':'')+'" data-ow-pick="'+q(o.id)+'" data-ow-open="'+q(o.id)+'"><span class="ow-ic">'+OW_SVG_ORDNER+'</span><span class="ow-name">'+q(o.pfad)+'</span></div>';}).join('')
        :'<div class="ow-leer">Kein Ordner gefunden.</div>';
    }else{
      var k=kinder(aktuell);
      liste=(aktuell?'<div class="ow-zeile ow-hoch" data-ow-go="'+q(eintrag(aktuell)?(eintrag(aktuell).parentId||''):'')+'"><span class="ow-ic">'+OW_SVG_HOCH+'</span><span class="ow-name">eine Ebene höher</span></div>':'')
        +(k.length?k.map(function(o){
            var unter=kinder(o.id).length;
            return '<div class="ow-zeile'+(String(o.id)===String(gewaehlt)?' ow-aktiv':'')+'" data-ow-pick="'+q(o.id)+'"><span class="ow-ic">'+OW_SVG_ORDNER+'</span><span class="ow-name">'+q(o.name)+'</span>'
              +(unter?'<button type="button" class="ow-rein" data-ow-open="'+q(o.id)+'" title="Ordner öffnen">öffnen ›</button>':'')+'</div>';
          }).join('')
          :'<div class="ow-leer">Keine Unterordner – hier ablegen ist möglich.</div>');
    }
    host.innerHTML='<div class="ow-kopf"><input type="text" class="ow-suche" placeholder="Ordner suchen …" value="'+q(such)+'"><div class="ow-brot">'+brot+'</div></div>'
      +'<div class="ow-liste">'+liste+'</div>'
      +'<div class="ow-ziel">Ziel: <strong>'+q(pfadVon(gewaehlt))+'</strong></div>';
    var sf=host.querySelector('.ow-suche');
    if(sf)sf.oninput=function(){such=String(this.value||'');zeichnen();var n=host.querySelector('.ow-suche');if(n){n.focus();try{n.setSelectionRange(n.value.length,n.value.length);}catch(_e){}}};
    [].forEach.call(host.querySelectorAll('[data-ow-go]'),function(el){
      el.onclick=function(ev){ev.stopPropagation();aktuell=String(el.getAttribute('data-ow-go')||'');gewaehlt=aktuell;such='';melden();zeichnen();};
    });
    [].forEach.call(host.querySelectorAll('[data-ow-open]'),function(el){
      el.onclick=function(ev){ev.stopPropagation();aktuell=String(el.getAttribute('data-ow-open')||'');gewaehlt=aktuell;such='';melden();zeichnen();};
    });
    [].forEach.call(host.querySelectorAll('[data-ow-pick]'),function(el){
      el.onclick=function(){gewaehlt=String(el.getAttribute('data-ow-pick')||'');melden();zeichnen();};
    });
  }
  function melden(){try{if(onWahl)onWahl(gewaehlt);}catch(_e){}}
  return {
    setzen:function(liste){alle=liste||[];aktuell='';gewaehlt='';such='';melden();zeichnen();},
    laden:function(){if(host)host.innerHTML='<div class="ow-leer">Ordner werden geladen …</div>';},
    wahl:function(){return gewaehlt;},
    /* Zielordner per Pfad vorwählen (z. B. der hinterlegte Export-Ordner). */
    vorwahl:function(pfad){
      var s=String(pfad||'').trim().toLowerCase();if(!s)return;
      var tr=alle.filter(function(o){return o.id&&String(o.pfad||'').toLowerCase()===s;})[0];
      if(tr){gewaehlt=String(tr.id);aktuell=String(tr.parentId||'');melden();zeichnen();}
    }
  };
}
function pickerDlg(name,ktxIn){
  return new Promise(function(res){
    var alt=document.getElementById('dokExpAblDlg');if(alt)alt.remove();
    var ktx=(ktxIn&&ktxIn.area)?{area:ktxIn.area,caseId:String(ktxIn.caseId||'')}:fallKtx();
    var fallText=(ktxIn&&ktxIn.label)?('Fallakte '+String(ktxIn.label)):'Aktuelle Fallakte';
    var w=document.createElement('div');
    w.id='dokExpAblDlg';
    w.style.cssText='position:fixed;inset:0;background:#0006;z-index:99999;display:flex;align-items:center;justify-content:center';
    w.innerHTML='<div style="background:#fff;border-radius:12px;padding:16px 18px;width:min(500px,92vw);font-size:13px;box-shadow:0 20px 70px #0004;font-family:inherit">'
      +'<h3 style="margin:0 0 4px;color:#1f4e79;font-size:15px">Im Dokumentenspeicher ablegen</h3>'
      +'<p style="margin:0 0 10px;color:#5a6b7a;word-break:break-word">'+esc2(name)+'</p>'
      +'<div style="display:flex;gap:8px;margin-bottom:12px;flex-wrap:wrap">'
      +'<select id="dokExpAblBereich" style="min-width:170px">'
      +(ktx.area==='case'?'<option value="case" selected>'+esc2(fallText)+'</option>':'')
      +'<option value="office"'+(ktx.area==='case'?'':' selected')+'>Büroorganisation</option></select>'
      +'</div><div id="dokExpAblWaehler"></div>'
      +'<div style="display:flex;gap:8px;justify-content:flex-end">'
      +'<button id="dokExpAblNein" style="border:1px solid #bdd0df;background:#fff;color:#1f4e79;border-radius:7px;padding:5px 12px;cursor:pointer">Nicht ablegen</button>'
      +'<button id="dokExpAblJa" style="border:1px solid #1f4e79;background:#1f4e79;color:#fff;border-radius:7px;padding:5px 12px;cursor:pointer">Ablegen</button></div></div>';
    document.body.appendChild(w);
    var fertig=function(v){w.remove();res(v);};
    /* D60/D61: navigierender Waehler statt einer Liste aller Pfade – bei hunderten Ordnern
       war das Auswahlmenue unbedienbar. */
    var wahlId='';
    var waehler=ordnerWaehler(document.getElementById('dokExpAblWaehler'),function(id){wahlId=String(id||'');});
    async function laden(){
      var b=document.getElementById('dokExpAblBereich').value;
      var ziel={area:b,caseId:b==='case'?ktx.caseId:''};
      waehler.laden();
      try{
        waehler.setzen(await ordnerListe(ziel.area,ziel.caseId));
        waehler.vorwahl(String((ktxIn&&ktxIn.pfad)||''));   /* hinterlegter Zielordner */
      }catch(e){waehler.setzen([]);}
    }
    document.getElementById('dokExpAblBereich').onchange=laden;
    document.getElementById('dokExpAblNein').onclick=function(){fertig(null);};
    document.getElementById('dokExpAblJa').onclick=function(){
      var b=document.getElementById('dokExpAblBereich').value;
      fertig({area:b,caseId:b==='case'?ktx.caseId:'',folderId:wahlId});
    };
    laden();
  });
}
async function ablegen(name,mime,blob){
  var c=lesen();
  var b64=await b64Von(blob);
  if(c.modus==='auto'){
    var ktx=fallKtx();
    var fid=await ordnerSicherstellen(ktx.area,ktx.caseId,c.ziel);
    await hochladen(ktx.area,ktx.caseId,fid,name,mime,b64);
    toast('„'+name+'" zusätzlich im Dokumentenspeicher abgelegt ('+(ktx.area==='case'?'Fallakte':'Büroorganisation')+' · '+String(c.ziel||'Exporte')+').');
    return;
  }
  var k2=fallKtx();
  var ziel=await pickerDlg(name,{area:k2.area,caseId:k2.caseId,pfad:String(c.ziel||'')});
  if(!ziel)return;
  await hochladen(ziel.area,ziel.caseId,ziel.folderId,name,mime,b64);
  toast('„'+name+'" im Dokumentenspeicher abgelegt.');
}
/* 2026-07-27: zusaetzlicher Weg fuer Aufrufer, die ein echtes File/Blob in der Hand haben
   (Fallbeginn Schritt 7, Export-Ablage). hochladen(...b64) bleibt unangetastet fuer die
   Aufrufer, die nur eine Base64-Zeichenkette haben - z. B. selbst erzeugte PDFs/Excel. */
async function hochladenDatei(area,caseId,folderId,name,file){
  var S=window.__dokStrom;
  if(S&&S.upload)return await S.upload({area:area,caseId:caseId||'',folderId:folderId||'',file:file,name:name||file.name});
  var b64=await new Promise(function(rs,rj){var fr=new FileReader();fr.onload=function(){rs(String(fr.result).split(',')[1]||'');};fr.onerror=rj;fr.readAsDataURL(file);});
  return await hochladen(area,caseId,folderId,name||file.name,file.type||'application/octet-stream',b64);
}
window.__dokExportAblage={lesen:lesen,schreiben:schreiben,ablegen:ablegen,ordnerListe:ordnerListe,ordnerSicherstellen:ordnerSicherstellen,hochladen:hochladen,hochladenDatei:hochladenDatei,picker:pickerDlg};
/* ---------- D55: Dateien AUS dem Dokumentenspeicher auswaehlen ----------
   Liefert echte File-Objekte, damit die Aufrufer sie wie eine Auswahl aus dem Finder behandeln
   koennen. Bereich/Ordner wie im Ablage-Dialog, darunter die Dateien des Ordners zum Ankreuzen. */
async function dateiListe(area,caseId,folderId){
  var r=await fetch('/api/documents/list?area='+encodeURIComponent(area)+'&caseId='+encodeURIComponent(caseId||'')+'&folderId='+encodeURIComponent(folderId||''),{credentials:'same-origin'});
  if(!r.ok)throw new Error('Dateiliste nicht ladbar ('+r.status+')');
  var j=await r.json();
  return (j.files||[]).filter(function(f){return f&&f.id&&!f.deleted;});
}
async function dateiHolen(f){
  var r=await fetch('/api/documents/files/'+encodeURIComponent(f.id),{credentials:'same-origin'});
  if(!r.ok)throw new Error('„'+(f.name||'Datei')+'" konnte nicht geladen werden ('+r.status+')');
  var blob=await r.blob();
  return new File([blob],String(f.name||'Datei'),{type:String(f.mimeType||blob.type||'application/octet-stream')});
}
function groesse(n){n=Number(n)||0;return n>1048576?((n/1048576).toFixed(1)+' MB'):n>1024?(Math.round(n/1024)+' KB'):(n+' B');}
window.__dokDateiPick=function(titel,ktxIn,zielDok){
  var dok=zielDok||document;
  return new Promise(function(res){
    var alt2=dok.getElementById('dokDatWahl');if(alt2)alt2.remove();
    var ktx=(ktxIn&&ktxIn.area)?{area:ktxIn.area,caseId:String(ktxIn.caseId||'')}:fallKtx();
    var fallText=(ktxIn&&ktxIn.label)?('Fallakte '+String(ktxIn.label)):'Aktuelle Fallakte';
    var w=dok.createElement('div');
    w.id='dokDatWahl';
    w.style.cssText='position:fixed;inset:0;background:#0006;z-index:99999;display:flex;align-items:center;justify-content:center';
    w.innerHTML='<div style="background:#fff;border-radius:12px;padding:16px 18px;width:min(620px,94vw);font-size:13px;box-shadow:0 20px 70px #0004;font-family:inherit">'
      +'<h3 style="margin:0 0 4px;color:#1f4e79;font-size:15px">Aus dem Datei-Explorer wählen</h3>'
      +'<p style="margin:0 0 10px;color:#5a6b7a;word-break:break-word">'+esc2(titel||'Datei als Anlage übernehmen')+'</p>'
      +'<div style="display:flex;gap:8px;margin-bottom:10px;flex-wrap:wrap">'
      +'<select id="dokDatBereich" style="min-width:170px">'
      +(ktx.area==='case'?'<option value="case" selected>'+esc2(fallText)+'</option>':'')
      +'<option value="office"'+(ktx.area==='case'?'':' selected')+'>Büroorganisation</option></select>'
      +'</div><div id="dokDatWaehler"></div>'
      +'<div id="dokDatListe" style="border:1px solid #dde6ee;border-radius:8px;max-height:46vh;overflow:auto;padding:4px"></div>'
      +'<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px">'
      +'<button id="dokDatNein" style="border:1px solid #bdd0df;background:#fff;color:#1f4e79;border-radius:7px;padding:5px 12px;cursor:pointer">Abbrechen</button>'
      +'<button id="dokDatJa" style="border:1px solid #1f4e79;background:#1f4e79;color:#fff;border-radius:7px;padding:5px 12px;cursor:pointer">Übernehmen</button></div></div>';
    (dok.body||dok.documentElement).appendChild(w);
    var aktuell=[];
    var fertig=function(v){w.remove();res(v);};
    /* D60/D61: derselbe navigierende Waehler wie im Ablage-Dialog. Jede Ordnerwahl laedt die
       Dateien dieses Ordners nach. */
    var ordId='';
    var waehler=ordnerWaehler(dok.getElementById('dokDatWaehler'),function(id){
      ordId=String(id||'');
      dateienLaden();
    });
    async function ordnerLaden(){
      var b=dok.getElementById('dokDatBereich').value;
      waehler.laden();
      try{waehler.setzen(await ordnerListe(b,b==='case'?ktx.caseId:''));}
      catch(e){waehler.setzen([]);}
    }
    async function dateienLaden(){
      var b=dok.getElementById('dokDatBereich').value;
      var fid=ordId;
      var box=dok.getElementById('dokDatListe');
      box.innerHTML='<div style="padding:10px;color:#5a6b7a">Dateien werden geladen …</div>';
      try{
        aktuell=await dateiListe(b,b==='case'?ktx.caseId:'',fid);
        if(!aktuell.length){box.innerHTML='<div style="padding:10px;color:#5a6b7a">In diesem Ordner liegen keine Dateien.</div>';return;}
        box.innerHTML=aktuell.map(function(f,i){
          return '<label style="display:flex;gap:8px;align-items:center;padding:5px 7px;border-radius:6px;cursor:pointer">'
            +'<input type="checkbox" data-idx="'+i+'" style="width:15px;height:15px;flex:0 0 auto">'
            +'<span style="flex:1;min-width:0;overflow-wrap:anywhere">'+esc2(f.name||'Datei')+'</span>'
            +'<span style="color:#7b8b99;white-space:nowrap">'+esc2(groesse(f.size))+'</span></label>';
        }).join('');
      }catch(e){box.innerHTML='<div style="padding:10px;color:#a33">'+esc2(e.message||String(e))+'</div>';}
    }
    dok.getElementById('dokDatBereich').onchange=ordnerLaden;
    dok.getElementById('dokDatNein').onclick=function(){fertig(null);};
    dok.getElementById('dokDatJa').onclick=async function(){
      var an=[].slice.call(dok.querySelectorAll('#dokDatListe input[type=checkbox]:checked'));
      if(!an.length){fertig(null);return;}
      var btn=dok.getElementById('dokDatJa');
      btn.disabled=true;btn.textContent='Wird geladen …';
      try{
        var dateien=[];
        for(var k=0;k<an.length;k++)dateien.push(await dateiHolen(aktuell[Number(an[k].getAttribute('data-idx'))]));
        fertig(dateien);
      }catch(e){toast(e.message||String(e));btn.disabled=false;btn.textContent='Übernehmen';}
    };
    ordnerLaden();
  });
};
/* Gewaehlte Dateien in ein vorhandenes Datei-Feld legen und dessen change-Verarbeitung ausloesen.
   So bleibt jede Anlagen-Logik (Export, Versand, Mail) unveraendert - sie sieht eine ganz normale
   Dateiauswahl. Ohne DataTransfer (aeltere Browser) wird das ehrlich gemeldet statt still zu
   scheitern. */
window.__dokDateiEinfuegen=async function(inputEl,titel,ktx){
  try{
    var inp=(typeof inputEl==='string')?document.getElementById(inputEl):inputEl;
    if(!inp||inp.type!=='file'){toast('Kein Datei-Feld gefunden.');return 0;}
    /* D65: Dialog dort zeigen, wo das Feld lebt – im Pop-out also im Pop-out-Fenster. */
    var dateien=await window.__dokDateiPick(titel||'',ktx,(inp&&inp.ownerDocument)||document);
    if(!dateien||!dateien.length)return 0;
    if(typeof DataTransfer==='undefined'){toast('Dieser Browser unterstützt das Einsetzen nicht.');return 0;}
    var dt=new DataTransfer();
    if(inp.multiple){for(var i=0;i<dateien.length;i++)dt.items.add(dateien[i]);}
    else{dt.items.add(dateien[0]);if(dateien.length>1)toast('Hier ist nur eine Datei möglich – „'+dateien[0].name+'" wurde übernommen.');}
    inp.files=dt.files;
    /* D57: Namen merken, damit die eigene Zeile zeigt, was aus dem Datei-Explorer kam. */
    try{window.__dokExplorerNamen=(window.__dokExplorerNamen||[]).concat([].map.call(dt.files,function(f){return f.name;}));}catch(_x){}
    inp.dispatchEvent(new Event('change',{bubbles:true}));
    return dt.files.length;
  }catch(e){toast('Übernahme fehlgeschlagen: '+((e&&e.message)||e));return 0;}
};
/* Bequemer Aufruf aus dem Markup: findet das Datei-Feld neben dem Knopf. */
window.__dokDateiNeben=function(btn,titel){
  var inp=null;
  var vor=btn&&btn.previousElementSibling;
  if(vor&&vor.querySelector)inp=vor.querySelector('input[type=file]');
  if(!inp&&btn&&btn.parentElement)inp=btn.parentElement.querySelector('input[type=file]');
  /* D57: Der Knopf steht jetzt in einer EIGENEN Zeile - das Feld liegt eine Ebene hoeher. */
  if(!inp&&btn&&btn.closest){
    var zeile=btn.closest('div');
    var block=zeile&&zeile.parentElement;
    if(block)inp=block.querySelector('input[type=file]');
  }
  if(!inp){toast('Kein Datei-Feld gefunden.');return;}
  return window.__dokDateiEinfuegen(inp,titel);
};
/* Posteingang -> Dokumenten-Ordner (D28a): Picker + Server-Kopie, Original bleibt. */
/* D49: Der Posteingang zeigt den Ablageort inline an und braucht denselben Picker sowie die
   Ordnerpfade in Klartext. Beides liegt in diesem IIFE - hier nach aussen gereicht, damit es
   keinen zweiten Auswahldialog gibt. */
window.__dokOrdnerPicker=pickerDlg;
/* Fuer den Speicherort-Modus „nur interner Dokumentenspeicher": Blob direkt ablegen.
   hochladen/b64Von sind IIFE-lokal - ohne diesen Export sind sie fuer den Export-Interceptor
   (anderer Script-Block) unsichtbar. */
window.__dokDateiAblegen=async function(area,caseId,folderId,name,mime,blob){
  const b64=await b64Von(blob);
  /* Rueckgabe ist jetzt die Id der angelegten Datei (frueher: true). Wirft die Ablage, wird
     wie bisher geworfen - der Aufrufer erfaehrt den Fehlschlag also unveraendert. */
  const id=await hochladen(area,caseId||'',folderId||'',name,mime||blob.type||'application/octet-stream',b64);
  return id||'';
};
window.__dokOrdnerListe=ordnerListe;
window.__inboxDocInOrdner=async function(inboxId){
  try{
    var ziel=await pickerDlg('Posteingangs-Dokument in einen Ordner einsortieren');
    if(!ziel)return;
    var r=await fetch('/api/documents/files/von-posteingang',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({inboxId:String(inboxId||''),area:ziel.area,caseId:ziel.caseId,folderId:ziel.folderId})});
    if(r.status===404){toast('Diese Funktion erscheint nach dem nächsten Server-Neustart.');return;}
    if(!r.ok){var j=null;try{j=await r.json();}catch(_e){}throw new Error((j&&j.error)||('HTTP '+r.status));}
    var erg=await r.json();
    toast('„'+String((erg&&erg.name)||'Dokument')+'" im Dokumentenspeicher einsortiert - das Original bleibt im Posteingang.');
  }catch(e){toast('Einsortieren fehlgeschlagen: '+((e&&e.message)||String(e)));}
};
/* Download-Hook: laeuft NACH dem Dateinamen-Interceptor (spaetere Registrierung, gleiche
   capture-Phase) - a.download traegt also bereits den endgueltigen Namen. Der Blob wird
   sofort geholt (die blob:-URL kann nach dem Klick widerrufen werden). */
document.addEventListener('click',function(ev){
  try{
    var c=lesen();
    if(c.modus!=='fragen'&&c.modus!=='auto')return;
    var a=ev.target&&ev.target.closest?ev.target.closest('a[download]'):null;
    if(!a)return;
    var href=String(a.href||'');
    if(!/^blob:|^data:/.test(href))return;
    var name=String(a.getAttribute('download')||'Datei');
    var holen=fetch(href).then(function(r){return r.blob();});
    setTimeout(function(){
      holen.then(function(blob){
        if(!blob||!blob.size||blob.size>100*1024*1024)return;
        return ablegen(name,blob.type,blob);
      }).catch(function(e){toast('Ablage im Dokumentenspeicher fehlgeschlagen: '+((e&&e.message)||e));});
    },0);
  }catch(_e){/* Ablage ist Zusatzkomfort - Downloads nie stoeren */}
},true);
})();
