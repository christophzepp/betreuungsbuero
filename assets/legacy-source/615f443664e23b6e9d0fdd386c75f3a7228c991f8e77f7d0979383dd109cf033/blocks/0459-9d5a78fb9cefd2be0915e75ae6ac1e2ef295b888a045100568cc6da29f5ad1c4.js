
/* Strom-Upload im Browser (Nutzerauftrag 2026-07-27).
   VORHER: jede Datei lief durch FileReader.readAsDataURL in eine Base64-Zeichenkette und von
   dort in einen JSON-Koerper. Gemessen lagen dabei 2,67x der Dateigroesse gleichzeitig im
   JS-Heap (250 MB Datei -> 668 MB), und oberhalb von ~402 MB scheiterte die Kodierung STILL:
   FileReader feuerte 'load' und lieferte einen LEEREN String, der Server antwortete daraufhin
   mit "dataBase64 erforderlich" - eine irrefuehrende Meldung fuer "zu gross".
   JETZT: das File-Objekt geht direkt als Koerper an eine eigene Aufnahmestelle. Gemessen
   82,8 MB Browser-Spitze fuer dieselbe 250-MB-Datei.
   NEU DAZU, weil es beides bisher NIRGENDS gab: eine FORTSCHRITTSANZEIGE und ein ABBRECHEN.
   Bei einer 800-MB-Datei ohne jede Rueckmeldung haelt jeder Mensch die Software fuer abgestuerzt.
   XMLHttpRequest statt fetch: nur XHR meldet Upload-Fortschritt (fetch kann das bis heute nicht).
   RUECKFALL: Solange der Server noch nicht neu gestartet wurde, kennt er die Aufnahmestelle
   nicht. Das wird EINMAL geprueft (GET .../strom/grenze); faellt die Pruefung negativ aus,
   laeuft alles wie bisher ueber den Base64-Weg - mit ehrlichem Hinweis auf den Neustart. */
(function(){
'use strict';
var GRENZE_FALLBACK=1024*1024*1024;      /* Serverwert, bis /grenze geantwortet hat */
var GRENZE_ALT=250*1024*1024;            /* was der alte Base64-in-JSON-Weg real noch schafft */
var zustand={geprueft:false,geht:false,max:GRENZE_FALLBACK,maxText:'1024 MB'};
var laufende=[];                          /* {id,name,size,geladen,xhr,abbruch} */
var naechsteId=1;

function gr(b){b=Number(b)||0;
  if(b>=1073741824)return (b/1073741824).toFixed(2).replace('.',',')+' GB';
  if(b>=1048576)return (b/1048576).toFixed(1).replace('.',',')+' MB';
  if(b>=1024)return (b/1024).toFixed(1).replace('.',',')+' KB';
  return b+' Bytes';}
function esc(t){return String(t==null?'':t).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}

/* ---------- Anzeige: eigenes, festes Panel unten rechts ---------- */
function stil(){
  if(document.getElementById('uploadStromStil'))return;
  var st=document.createElement('style');st.id='uploadStromStil';
  st.textContent='#uploadStromPanel{position:fixed;right:16px;bottom:16px;z-index:100000;width:340px;max-width:calc(100vw - 32px);'
    +'background:#fff;color:#22303c;border:1px solid #d8e2ec;border-radius:12px;box-shadow:0 10px 30px rgba(16,32,48,.18);'
    +'font:13px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;overflow:hidden}'
    +'#uploadStromPanel .usp-kopf{display:flex;align-items:center;gap:8px;padding:9px 12px;background:#f3f7fb;border-bottom:1px solid #e3ecf4;font-weight:700}'
    +'#uploadStromPanel .usp-kopf .usp-spacer{flex:1}'
    +'#uploadStromPanel .usp-alle{border:1px solid #d8e2ec;background:#fff;border-radius:7px;padding:3px 9px;font-size:12px;cursor:pointer;color:#a5352b}'
    +'#uploadStromPanel .usp-liste{max-height:min(48vh,320px);overflow:auto;padding:6px 10px 10px}'
    +'#uploadStromPanel .usp-zeile{padding:7px 0;border-bottom:1px solid #eef3f8}'
    +'#uploadStromPanel .usp-zeile:last-child{border-bottom:0}'
    +'#uploadStromPanel .usp-titel{display:flex;align-items:center;gap:8px}'
    +'#uploadStromPanel .usp-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}'
    +'#uploadStromPanel .usp-x{border:0;background:transparent;cursor:pointer;color:#8b98a5;font-size:15px;line-height:1;padding:2px 4px}'
    +'#uploadStromPanel .usp-x:hover{color:#a5352b}'
    +'#uploadStromPanel .usp-bahn{height:6px;border-radius:6px;background:#e8eff6;margin-top:6px;overflow:hidden}'
    +'#uploadStromPanel .usp-fuell{height:100%;background:linear-gradient(90deg,#3d7ab8,#5aa0dd);width:0;transition:width .15s linear}'
    +'#uploadStromPanel .usp-zahl{margin-top:3px;font-size:11.5px;color:#7d8b98}'
    +'@media (prefers-color-scheme:dark){#uploadStromPanel{background:#182430;color:#e6eef6;border-color:#2a3a4a}'
    +'#uploadStromPanel .usp-kopf{background:#12202c;border-bottom-color:#2a3a4a}'
    +'#uploadStromPanel .usp-bahn{background:#25333f}#uploadStromPanel .usp-zeile{border-bottom-color:#233140}'
    +'#uploadStromPanel .usp-alle{background:#182430;border-color:#2a3a4a;color:#f0a79c}}';
  document.head.appendChild(st);
}
function panel(){
  var p=document.getElementById('uploadStromPanel');
  if(!p){
    stil();
    p=document.createElement('div');p.id='uploadStromPanel';
    p.innerHTML='<div class="usp-kopf"><span id="uspTitel">Upload</span><span class="usp-spacer"></span>'
      +'<button type="button" class="usp-alle" id="uspAlle">Alle abbrechen</button></div><div class="usp-liste" id="uspListe"></div>';
    document.body.appendChild(p);
    p.querySelector('#uspAlle').onclick=function(){alleAbbrechen();};
  }
  return p;
}
function zeichne(){
  if(!laufende.length){
    var alt=document.getElementById('uploadStromPanel');
    if(alt)alt.remove();
    return;
  }
  var p=panel();
  var gesamt=laufende.reduce(function(a,x){return a+(x.size||0);},0);
  var fertig=laufende.reduce(function(a,x){return a+(x.geladen||0);},0);
  p.querySelector('#uspTitel').textContent=laufende.length===1
    ? 'Upload läuft'
    : (laufende.length+' Uploads laufen · '+(gesamt?Math.round(fertig/gesamt*100):0)+' %');
  p.querySelector('#uspAlle').style.display=laufende.length>1?'':'none';
  p.querySelector('#uspListe').innerHTML=laufende.map(function(x){
    var pz=x.size?Math.min(100,Math.round(x.geladen/x.size*100)):0;
    return '<div class="usp-zeile"><div class="usp-titel"><span class="usp-name" title="'+esc(x.name)+'">'+esc(x.name)+'</span>'
      +'<button type="button" class="usp-x" data-usp-x="'+x.id+'" title="Diesen Upload abbrechen">✕</button></div>'
      +'<div class="usp-bahn"><div class="usp-fuell" style="width:'+pz+'%"></div></div>'
      +'<div class="usp-zahl">'+gr(x.geladen)+' von '+gr(x.size)+' · '+pz+' %'+(x.hinweis?(' · '+esc(x.hinweis)):'')+'</div></div>';
  }).join('');
  Array.prototype.forEach.call(p.querySelectorAll('[data-usp-x]'),function(b){
    b.onclick=function(){abbrechen(Number(b.getAttribute('data-usp-x')));};
  });
}
function abbrechen(id){
  var x=laufende.filter(function(y){return y.id===id;})[0];
  if(!x)return;
  x.abgebrochen=true;
  try{if(x.xhr)x.xhr.abort();}catch(_e){}
  try{if(x.abbruch)x.abbruch();}catch(_e){}
}
function alleAbbrechen(){laufende.slice().forEach(function(x){abbrechen(x.id);});}
function weg(x){
  var i=laufende.indexOf(x);
  if(i>=0)laufende.splice(i,1);
  zeichne();
}

/* ---------- Kann der Server das schon? ----------
   WICHTIG: nur ein POSITIVES Ergebnis wird gemerkt. Die Aufnahmestelle ist - wie jede andere
   Route auch - angemeldet-only; ein Anlauf vor dem Login bekommt korrekt 401. Wuerde dieses
   Nein gemerkt, waere der Strom-Upload fuer die ganze Sitzung abgeschaltet, obwohl der Server
   ihn kann. (Genau das ist in der Browser-Verifikation am 27.07.2026 passiert.)
   laeuft: verhindert, dass mehrere gleichzeitige Uploads dieselbe Frage parallel stellen. */
var laeuftPruefung=null;
function stromHasServer(){
  var caps=typeof window.__runtimeCapabilities==='function'?window.__runtimeCapabilities():null;
  return caps?!!caps.hasDocumentStore:(window.__appMode==='online'&&!window.__adSnapshotId);
}
async function pruefen(){
  if(!stromHasServer()){zustand.geht=false;zustand.geprueft=false;return zustand;}
  if(zustand.geprueft&&zustand.geht)return zustand;
  if(laeuftPruefung)return laeuftPruefung;
  laeuftPruefung=(async function(){
    try{
      var r=await fetch('/api/documents/strom/grenze',{credentials:'same-origin'});
      if(r.ok){
        var j=await r.json();
        if(j&&Number(j.maxBytes)>0){
          zustand.geht=true;zustand.geprueft=true;
          zustand.max=Number(j.maxBytes);zustand.maxText=j.maxText||gr(j.maxBytes);
          return zustand;
        }
      }
      /* 401 (noch nicht angemeldet) oder 404 (Server noch nicht neu gestartet):
         NICHT merken - beim naechsten Anlauf wird erneut gefragt. */
    }catch(_e){}
    zustand.geht=false;
    return zustand;
  })();
  try{ return await laeuftPruefung; } finally { laeuftPruefung=null; }
}

/* ---------- Der eigentliche Upload ---------- */
function xhrUpload(url,file,kopfzeilen,eintrag){
  return new Promise(function(res,rej){
    var xhr=new XMLHttpRequest();
    eintrag.xhr=xhr;
    xhr.open('POST',url,true);
    xhr.withCredentials=true;
    Object.keys(kopfzeilen||{}).forEach(function(k){try{xhr.setRequestHeader(k,kopfzeilen[k]);}catch(_e){}});
    xhr.upload.onprogress=function(e){
      if(!e.lengthComputable)return;
      eintrag.geladen=e.loaded;
      if(e.loaded>=e.total)eintrag.hinweis='wird abgelegt …';
      zeichne();
    };
    xhr.onload=function(){
      var j=null;try{j=JSON.parse(xhr.responseText||'{}');}catch(_e){j=null;}
      if(xhr.status>=200&&xhr.status<300){res(j||{});return;}
      var e=new Error((j&&j.error)||('Serverfehler ('+xhr.status+')'));
      e.status=xhr.status;rej(e);
    };
    xhr.onerror=function(){var e=new Error('Die Verbindung zum Server ist abgerissen.');e.status=0;rej(e);};
    xhr.onabort=function(){var e=new Error('Upload abgebrochen.');e.abgebrochen=true;rej(e);};
    xhr.send(file);
  });
}
function datenUrl(file){
  return new Promise(function(res,rej){
    var r=new FileReader();
    r.onload=function(){var t=String(r.result||'');res(t.slice(t.indexOf(',')+1));};
    r.onerror=function(){rej(new Error('Datei nicht lesbar: '+file.name));};
    r.readAsDataURL(file);
  });
}
/* Rueckfall auf den alten Weg - nur solange der Server den Strom noch nicht kennt. */
async function altUpload(o,eintrag){
  if(o.file.size>GRENZE_ALT){
    throw new Error('„'+o.file.name+'" ist '+gr(o.file.size)+' groß. Über den alten Übertragungsweg sind höchstens '
      +gr(GRENZE_ALT)+' möglich - für größere Dateien muss der Server einmal neu gestartet werden.');
  }
  eintrag.hinweis='alter Weg (Server-Neustart steht aus)';
  zeichne();
  var b64=await datenUrl(o.file);
  if(!b64)throw new Error('„'+o.file.name+'" konnte im Browser nicht kodiert werden (der alte Weg schafft höchstens ~400 MB). Bitte den Server neu starten, dann läuft der Strom-Upload.');
  eintrag.geladen=eintrag.size;zeichne();
  var url=o.ersetzenId?('/api/documents/files/'+encodeURIComponent(o.ersetzenId)+'/ersetzen'):'/api/documents/files';
  var koerper=o.ersetzenId
    ?{dataBase64:b64,mimeType:o.file.type||''}
    :{area:o.area,caseId:o.caseId||'',folderId:o.folderId||'',fileName:o.name||o.file.name,mimeType:o.file.type||'application/octet-stream',dataBase64:b64};
  var r=await fetch(url,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(koerper)});
  var j=null;try{j=await r.json();}catch(_e){}
  if(!r.ok){var e=new Error((j&&j.error)||('Serverfehler ('+r.status+')'));e.status=r.status;throw e;}
  return j||{};
}

async function upload(o){
  o=o||{};
  if(!stromHasServer())throw new Error('Der zentrale Datei-Upload ist nur im Online-Modus verfügbar.');
  if(!o.file)throw new Error('Keine Datei übergeben.');
  var z=await pruefen();
  var eintrag={id:naechsteId++,name:o.name||o.file.name,size:o.file.size,geladen:0,hinweis:''};
  laufende.push(eintrag);zeichne();
  try{
    if(z.geht&&o.file.size>z.max){
      throw new Error('„'+eintrag.name+'" ist '+gr(o.file.size)+' groß, erlaubt sind höchstens '+z.maxText+'.');
    }
    if(!z.geht)return await altUpload(o,eintrag);
    var url,kopf={'Content-Type':o.file.type||'application/octet-stream'};
    if(o.ersetzenId){
      url='/api/documents/strom/files/'+encodeURIComponent(o.ersetzenId)+'/ersetzen';
    }else{
      url='/api/documents/strom/files?area='+encodeURIComponent(o.area||'case')
        +(o.area==='office'?'':'&caseId='+encodeURIComponent(o.caseId||''))
        +'&folderId='+encodeURIComponent(o.folderId||'');
      kopf['X-Datei-Name']=encodeURIComponent(o.name||o.file.name);
    }
    return await xhrUpload(url,o.file,kopf,eintrag);
  }finally{ weg(eintrag); }
}

window.__dokStrom={
  upload:upload,
  ersetzen:function(id,file){return upload({ersetzenId:id,file:file});},
  grenze:function(){return zustand.max;},
  grenzeText:function(){return zustand.maxText;},
  grenzeAlt:GRENZE_ALT,
  pruefen:pruefen,
  gr:gr,
  aktive:function(){return laufende.length;},
  alleAbbrechen:alleAbbrechen
};
/* Grenze frueh holen, damit die Vorabpruefung im Explorer nie von der Server-Einstellung
   abweicht (bis heute stand die 100 an zwei von fuenf Aufrufern fest im Code). */
window.addEventListener('appLoginReady',function(){if(stromHasServer())try{pruefen();}catch(_e){}});
/* Nur ein echter Online-Dokumentenspeicher wird vorgewärmt. Lokal- und
   Außendienstdateien führen keinerlei Serverprobe aus. */
setTimeout(function(){if(stromHasServer())try{pruefen();}catch(_e){}},2500);
setTimeout(function(){if(stromHasServer())try{pruefen();}catch(_e){}},9000);
})();
