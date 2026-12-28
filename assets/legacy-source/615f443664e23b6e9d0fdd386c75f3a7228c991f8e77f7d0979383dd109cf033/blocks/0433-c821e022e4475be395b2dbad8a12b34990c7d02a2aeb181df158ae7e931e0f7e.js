
/* ============================================================================
   AUSSENDIENST-MODUS · Etappe 5 — Ausgewählte Änderungen schreiben
   ----------------------------------------------------------------------------
   Schreibt nie blind den mitgebrachten Stand. Jede Zeile wird gegen den gerade
   frisch gelesenen Bürostand validiert. Listen werden pro Zielarray gebündelt:
   zwei bestätigte Änderungen in `banks` erzeugen genau einen Patch für `banks`.
   ========================================================================== */
(function(){
  'use strict';
  if(window.__adSnapshotId)return;

  function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){
    return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
  function kanon(v){return window.__ad&&window.__ad.kanon?window.__ad.kanon(v,true):JSON.stringify(v);}
  function gleich(a,b){return kanon(a)===kanon(b);}
  function klon(x){try{return JSON.parse(JSON.stringify(x===undefined?null:x));}catch(_e){return x;}}
  function neuId(){try{return (window.newBueroLocalId&&window.newBueroLocalId())||(crypto.randomUUID&&crypto.randomUUID());}catch(_e){}return 'ad-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8);}
  async function api(url,opt){
    var r=await fetch(url,Object.assign({credentials:'same-origin'},opt||{}));
    var d;
    try{d=await r.json();}
    catch(_e){throw new Error('Ungültige Serverantwort (HTTP '+r.status+'). Bitte Verbindung und Anmeldung prüfen.');}
    if(!r.ok)throw new Error((d&&d.error)||('HTTP '+r.status));
    return d;
  }
  function msg(t,err){
    var el=document.getElementById('adApplyMsg');
    if(el)el.innerHTML=err?'<span style="color:#b4432c">'+esc(t)+'</span>':esc(t);
    try{window.__workToast&&window.__workToast.update('ad-apply',{title:'Außendienst-Rückgabe',message:t||'Bitte warten …',progress:err?1:.45,type:err?'error':'info'});}catch(_e){}
  }

  function teile(p){return String(p||'').split('.').filter(Boolean);}
  function wertVon(root,pfad){
    var n=root, ks=teile(pfad), i;
    for(i=0;i<ks.length;i++){ if(n==null)return undefined; n=n[ks[i]]; }
    return n;
  }
  function setze(root,pfad,wert){
    var n=root, ks=teile(pfad), i, k;
    for(i=0;i<ks.length-1;i++){ k=ks[i]; if(!n[k]||typeof n[k]!=='object'||Array.isArray(n[k]))n[k]={}; n=n[k]; }
    k=ks[ks.length-1];
    if(wert===undefined)delete n[k]; else n[k]=wert;
  }
  function listIndex(liste,arr,key,ctx){
    ctx=ctx||{}; ctx.bind=ctx.bind||{};
    var ctxKey=liste+'#'+key;
    if(ctx.bind[ctxKey])return ctx.bind[ctxKey];
    var gesehen={},i,e,s;
    for(i=0;i<arr.length;i++){
      e=arr[i]; if(e==null)continue;
      s=window.__ad.listKey(liste,e);
      if(gesehen[s])s=s+'~'+(++gesehen[s]); else gesehen[s]=1;
      if(s===key){ ctx.bind[ctxKey]={idx:i,entry:e}; return ctx.bind[ctxKey]; }
    }
    return null;
  }
  function applyRow(root,row,ctx){
    var p=window.__ad.parse(row.addr);
    if(p.scalar){
      setze(root,row.addr,row.kind==='del'?undefined:klon(row.unterwegs));
      return {kind:'scalar',path:row.addr,value:row.kind==='del'?undefined:klon(row.unterwegs)};
    }
    var arr=wertVon(root,p.list);
    if(!Array.isArray(arr)){ arr=[]; setze(root,p.list,arr); }
    arr=arr.filter(function(x){return x!=null;});
    setze(root,p.list,arr);
    var spec=(window.__ad.LISTS||{})[p.list]||{};
    var found=listIndex(p.list,arr,p.key,ctx);
    if(found&&found.deleted)return {kind:'list',path:p.list};
    if(row.kind==='del'&&!p.field){
      if(found)arr.splice(found.idx,1);
      ctx.bind[p.list+'#'+p.key]={deleted:true};
      return {kind:'list',path:p.list};
    }
    if(!found){
      if(row.kind==='del')return {kind:'list',path:p.list};
      var eintrag=spec.scalar?'':{id:neuId()};
      arr.push(eintrag);
      found={idx:arr.length-1,entry:eintrag};
      ctx.bind[p.list+'#'+p.key]=found;
    }
    // Die Existenzadresse ist kein fachliches Feld des Eintrags.
    if(!p.field)return {kind:'list',path:p.list};
    if(spec.scalar||p.field==='__wert'){
      if(row.kind==='del')arr.splice(found.idx,1);
      else arr[found.idx]=klon(row.unterwegs);
    }else if(row.kind==='del'){
      delete found.entry[p.field];
    }else{
      found.entry[p.field]=klon(row.unterwegs);
    }
    return {kind:'list',path:p.list};
  }
  function buildPatches(root,rows){
    var patches=[], listen={}, ctx={bind:{}};
    rows.forEach(function(r){
      var p=applyRow(root,r,ctx);
      if(p.kind==='scalar')patches.push({path:p.path,value:p.value});
      else listen[p.path]=1;
    });
    Object.keys(listen).sort().forEach(function(p){patches.push({path:p,value:wertVon(root,p)||[]});});
    return patches;
  }

	  async function ledgerLoad(){
	    var d,l;
	    try{
	      d=await api('/api/office-json/aussendienst_ledger');
	      l=(d&&d.data)||{};
	    }catch(e){
	      if(/Unbekannter Speicher-Schl|404|Cannot GET/i.test(String(e&&e.message||e))){
	        l={applied:{},__fallback:true};
	      }else throw e;
	    }
	    if(!l.applied)l.applied={};
	    if(!l.rejected)l.rejected={};
	    if(!l.proposed)l.proposed={};
	    return l;
	  }
	  async function ledgerSave(l){
	    if(l&&l.__fallback)return;
	    await api('/api/office-json/aussendienst_ledger',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({data:l})});
	  }
  async function caseData(id){
    var d=await api('/api/cases/'+encodeURIComponent(id)+'/stammdaten');
    return (d&&d.data)||{};
  }
  async function patchCase(id,patches){
    if(!patches.length)return;
    await api('/api/cases/'+encodeURIComponent(id)+'/stammdaten',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({patches:patches})});
  }
  function mark(rows,text){
    rows.forEach(function(r){r.wahl=false;r.status='gleich';r.empfehlung=text||'Übernommen';r.buero=r.unterwegs;});
  }
  function stale(row,akt){
    row.wahl=false; row.status='konflikt';
    row.empfehlung='Im Büro inzwischen geändert - bitte erneut prüfen';
    row.buero=akt;
  }

	  async function dokuEntriesForCase(caseId){
	    var d=await api('/api/cases/'+encodeURIComponent(caseId)+'/doku-entries');
	    return ((d&&d.entries)||[]).map(function(x){
	      var e=klon((x&&x.data)||{});
	      e.id=String((x&&x.id)||e.id||'');
	      return e;
	    }).filter(function(e){return e&&e.id;});
	  }
	  function dokuImportKind(p){
	    var mt=String(p&&p.mimeType||'').toLowerCase(),fn=String(p&&p.filename||'').toLowerCase();
	    if(/^image\//.test(mt)||/\.(jpe?g|png|webp|gif|heic)$/i.test(fn))return 'image';
	    if(/^audio\//.test(mt)||/\.(mp3|m4a|wav|aac|ogg)$/i.test(fn))return 'audio';
	    if(/^video\//.test(mt)||/\.(mp4|mov|webm)$/i.test(fn))return 'video';
	    if(mt==='application/pdf'||/\.pdf$/i.test(fn))return 'pdf';
	    return 'document';
	  }
	  function dokuDataUrlBase64(dataUrl){
	    var s=String(dataUrl||'');
	    var i=s.indexOf(',');
	    return i>=0?s.slice(i+1):'';
	  }
	  function dokuUploadableAttachment(p){
	    var kind=dokuImportKind(p);
	    if(kind==='audio'||kind==='video')return false;
	    return !!(p&&p.dataUrl&&dokuDataUrlBase64(p.dataUrl));
	  }
	  function dokuEntryForApi(entry){
	    var e=klon(entry)||{};
	    e.photos=(Array.isArray(e.photos)?e.photos:[]).filter(function(p){
	      if(dokuUploadableAttachment(p))return false;
	      var qKind=dokuImportKind(p);
	      if((qKind==='audio'||qKind==='video')&&p.dataUrl)return false;
	      return true;
	    }).map(function(p){
	      var q=klon(p); delete q.dataUrl; delete q._pending; return q;
	    });
	    return e;
	  }
	  async function dokuBytesSha256(base64){
	    var raw=atob(String(base64||'')),bytes=new Uint8Array(raw.length);
	    for(var i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
	    var digest=await crypto.subtle.digest('SHA-256',bytes);
	    return Array.from(new Uint8Array(digest)).map(function(x){return x.toString(16).padStart(2,'0');}).join('');
	  }
	  async function dokuUploadAttachments(caseId,entryId,entry,previousEntry,rows,snapshotId,entryKey){
	    var list=(Array.isArray(entry&&entry.photos)?entry.photos:[]).filter(dokuUploadableAttachment);
	    var previous=(Array.isArray(previousEntry&&previousEntry.photos)?previousEntry.photos:[]).filter(dokuUploadableAttachment);
	    var previousById={},previousHashes={};
	    for(var p0=0;p0<previous.length;p0++){
	      var old=previous[p0],oldBase64=dokuDataUrlBase64(old.dataUrl);
	      var oldSha=await dokuBytesSha256(oldBase64);
	      previousHashes[oldSha]=true;
	      if(old.id)previousById[String(old.id)]=oldSha;
	    }
	    var changeIds=(rows||[]).map(function(r){return String(r&&r.changeId||'');}).filter(Boolean).sort();
	    var changeId=changeIds[0]||('doku-'+String(entryKey||entryId));
	    for(var i=0;i<list.length;i++){
	      var p=list[i],kind=dokuImportKind(p),dataBase64=dokuDataUrlBase64(p.dataUrl);
	      var sha256=await dokuBytesSha256(dataBase64);
	      var stableId=String(p.id||'');
	      if((stableId&&previousById[stableId]===sha256)||(!stableId&&previousHashes[sha256]))continue;
	      var attachmentId=String(p.id||('sha-'+sha256.slice(0,24)+'-'+i));
	      await api('/api/cases/'+encodeURIComponent(caseId)+'/doku-entries/'+encodeURIComponent(entryId)+'/photos',{
	        method:'POST',headers:{'Content-Type':'application/json'},
	        body:JSON.stringify({
	          filename:p.filename||'Anlage',
	          mimeType:p.mimeType||'application/octet-stream',
	          dataBase64:dataBase64,
	          previewDataUrl:p.previewDataUrl||'',
	          photoTakenAt:p.photoTakenAt||'',
	          photoPlace:p.photoPlace||'',
	          kind:kind,
	          snapshotId:String(snapshotId||''),
	          changeId:changeId,
	          attachmentId:attachmentId,
	          sha256:sha256
	        })
	      });
	    }
	  }
	  async function applyDokuRows(caseId,rows,snapshotId){
	    var current=await dokuEntriesForCase(caseId);
	    var root={documentationEntries:klon(current)};
	    var flach=window.__ad.flatten(root);
	    var ok=[], alt=[];
	    rows.forEach(function(r){
	      var hat=Object.prototype.hasOwnProperty.call(flach,r.addr);
	      var akt=hat?flach[r.addr]:undefined;
	      if(gleich(akt,r.buero))ok.push(r); else {stale(r,akt); alt.push(r);}
	    });
	    if(!ok.length)return {ok:0,stale:alt.length};
	    var before=klon(current);
	    buildPatches(root,ok);
	    var after=root.documentationEntries||[];
	    for(var k of touchedKeys(ok,'documentationEntries')){
	      var b=findByKey('documentationEntries',before,k), a=findByKey('documentationEntries',after,k);
	      var keyRows=ok.filter(function(r){var parsed=window.__ad.parse(r.addr);return parsed.list==='documentationEntries'&&parsed.key===k;});
	      if(b&&a){
	        var upd=dokuEntryForApi(a.entry);
	        await api('/api/cases/'+encodeURIComponent(caseId)+'/doku-entries/'+encodeURIComponent(b.entry.id),{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({data:upd})});
	        await dokuUploadAttachments(caseId,b.entry.id,a.entry,b.entry,keyRows,snapshotId,k);
	      }else if(!b&&a){
	        var neu=dokuEntryForApi(a.entry); delete neu.id;
	        var created=await api('/api/cases/'+encodeURIComponent(caseId)+'/doku-entries',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({data:neu})});
	        await dokuUploadAttachments(caseId,created.id,a.entry,null,keyRows,snapshotId,k);
	      }else if(b&&!a){
	        await api('/api/cases/'+encodeURIComponent(caseId)+'/doku-entries/'+encodeURIComponent(b.entry.id),{method:'DELETE'});
	      }
	    }
	    mark(ok,'Übernommen');
	    return {ok:ok.length,stale:alt.length};
	  }

	  async function applyCaseRows(caseId,rows,snapshotId){
	    var doku=[], normal=[];
	    rows.forEach(function(r){ if(/^documentationEntries(#|$)/.test(r.addr))doku.push(r); else normal.push(r); });
	    var out={ok:0,stale:0}, r;
	    if(normal.length){
	      var root=await caseData(caseId);
	      var flach=window.__ad.flatten(root);
	      var ok=[], alt=[];
	      normal.forEach(function(r){
	        var hat=Object.prototype.hasOwnProperty.call(flach,r.addr);
	        var akt=hat?flach[r.addr]:undefined;
	        if(gleich(akt,r.buero))ok.push(r); else {stale(r,akt); alt.push(r);}
	      });
	      if(ok.length){
	        var patches=buildPatches(root,ok);
	        await patchCase(caseId,patches);
	        mark(ok,'Übernommen');
	      }
	      out.ok+=ok.length; out.stale+=alt.length;
	    }
	    if(doku.length){ r=await applyDokuRows(caseId,doku,snapshotId); out.ok+=r.ok; out.stale+=r.stale; }
	    return out;
	  }

	  function findByKey(list,arr,key){
	    var gesehen={},i,e,s;
	    for(i=0;i<(arr||[]).length;i++){
	      e=arr[i]; if(e==null)continue;
	      s=window.__ad.listKey(list,e);
	      if(gesehen[s])s=s+'~'+(++gesehen[s]); else gesehen[s]=1;
	      if(s===key)return {idx:i,entry:e};
	    }
	    return null;
	  }
	  function touchedKeys(rows,list){
	    var m={};
	    rows.forEach(function(r){var p=window.__ad.parse(r.addr);if(p.list===list&&p.key)m[p.key]=1;});
	    return Object.keys(m);
	  }
	  function stripRemote(entry){
	    var e=klon(entry)||{};
	    delete e.updatedAt; delete e.source; delete e.ownerUserId; delete e.visibility;
	    return e;
	  }
	  async function applyRemoteList(list,rows,opt){
	    var data=await api(opt.get);
	    var current=((data&&data[opt.prop])||[]).filter(function(x){return x!=null;});
	    var root={}; root[list]=klon(current);
	    var flat=window.__ad.flatten(root), ok=[], alt=[];
	    rows.forEach(function(r){
	      var hat=Object.prototype.hasOwnProperty.call(flat,r.addr);
	      var akt=hat?flat[r.addr]:undefined;
	      if(gleich(akt,r.buero))ok.push(r); else {stale(r,akt); alt.push(r);}
	    });
	    if(!ok.length)return {ok:0,stale:alt.length,applied:[]};
	    var before=klon(current);
	    buildPatches(root,ok);
	    var after=root[list]||[];
	    for(var k of touchedKeys(ok,list)){
	      var b=findByKey(list,before,k), a=findByKey(list,after,k);
	      if(b&&a){
	        await api(opt.item(b.entry.id),{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(stripRemote(a.entry))});
	      }else if(!b&&a){
	        var neu=stripRemote(a.entry); delete neu.id;
	        await api(opt.get,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(neu)});
	      }else if(b&&!a){
	        await api(opt.item(b.entry.id),{method:'DELETE'});
	      }
	    }
	    mark(ok,'Übernommen');
	    return {ok:ok.length,stale:alt.length,applied:ok};
	  }

	  async function applyCalendarTodoRows(rows){
	    var cal=[],todo=[],uns=[];
	    rows.forEach(function(r){
	      if(/^calendarEvents(#|$)/.test(r.addr))cal.push(r);
	      else if(/^todos(#|$)/.test(r.addr))todo.push(r);
	      else uns.push(r);
	    });
	    var out={ok:0,stale:0,unsupported:0,applied:[],rest:uns}, r;
	    if(cal.length){r=await applyRemoteList('calendarEvents',cal,{get:'/api/calendar/events',prop:'events',item:function(id){return '/api/calendar/events/'+encodeURIComponent(id);}});out.ok+=r.ok;out.stale+=r.stale;out.applied=out.applied.concat(r.applied||[]);}
	    if(todo.length){r=await applyRemoteList('todos',todo,{get:'/api/todos',prop:'todos',item:function(id){return '/api/todos/'+encodeURIComponent(id);}});out.ok+=r.ok;out.stale+=r.stale;out.applied=out.applied.concat(r.applied||[]);}
	    return out;
	  }

	  function mailCount(sicht){
	    var m=(sicht&&sicht.mail)||{};
	    return ((m.postausgang||[]).length)+((m.entwuerfe||[]).length);
	  }

	  function abschlussZeile(label,zahl,klasse){
	    return '<div class="ad-final-card '+(klasse||'')+'"><span>'+esc(label)+'</span><strong>'+esc(zahl)+'</strong></div>';
	  }
	  function gruppenListe(rows,titel){
	    if(!rows||!rows.length)return '';
	    var g={};
	    rows.forEach(function(r){(g[r.label||r.caseId||'Bürodaten']=g[r.label||r.caseId||'Bürodaten']||[]).push(r);});
	    return '<div class="ad-final-section"><h4>'+esc(titel)+'</h4><div class="ad-final-list">'
	      +Object.keys(g).map(function(k){
	        return '<div class="ad-final-row"><span>'+esc(k)+'</span><strong>'+g[k].length+'</strong></div>';
	      }).join('')+'</div></div>';
	  }
	  function abschlussSeite(sicht,res){
	    var b=document.getElementById('modalBody'); if(!b)return;
	    var titel=document.getElementById('modalTitle'); if(titel)titel.textContent='Außendienst – Datenmigration abgeschlossen';
	    res=res||{};
	    var abgelehnt=(res.rejectedRows||[]).length;
	    var umgesetzt=(res.ok||0)+(res.mailOk||0);
	    var h='<div class="ad-dialog ad-final">'
	      +'<p class="ad-intro">Die Rückgabe <b>'+esc(sicht.dateiname||'')+'</b> wurde geprüft und verarbeitet.</p>'
	      +'<div class="ad-final-grid">'
	      +abschlussZeile('Änderungen gesamt',res.total||0,'neutral')
	      +abschlussZeile('Umgesetzt',umgesetzt,'ok')
	      +abschlussZeile('Abgelehnt / nicht ausgewählt',abgelehnt,'warn')
	      +abschlussZeile('Bereits erledigt',res.already||0,'neutral')
	      +abschlussZeile('Konflikte / erneut geändert',res.stale||0,'conflict')
	      +abschlussZeile('Nicht unterstützt',res.unsupported||0,'conflict')
	      +'</div>';
	    if((res.mailOk||0)||(res.mailSkip||0)){
	      h+='<div class="ad-final-note"><b>Mail-Rückgabe:</b> '+esc(res.mailOk||0)+' in Postausgang/Entwürfe übernommen'
	        +((res.mailSkip||0)?', '+esc(res.mailSkip)+' bereits vorhanden':'')+'.</div>';
	    }
	    if(res.ledgerFallback){
	      h+='<div class="ad-final-note ad-final-warn">Der Server sollte neu gestartet werden, damit der büroweite Außendienst-Ledger dauerhaft verfügbar ist.</div>';
	    }
	    h+=gruppenListe(res.appliedRows,'Umgesetzte Änderungen nach Fall')
	      +gruppenListe(res.rejectedRows,'Abgelehnte / nicht ausgewählte Änderungen nach Fall')
	      +gruppenListe(res.staleRows,'Konflikte oder inzwischen geänderte Felder')
	      +'<div class="ad-final-actions"><button type="button" class="btn light" onclick="window.__adAbgleichNeuZeichnen&&window.__adAbgleichNeuZeichnen()">Zur Vergleichsansicht</button>'
	      +'<button type="button" class="btn" onclick="closeModal()">Schließen</button></div></div>';
	    b.innerHTML=h;
	  }
	  function addrList(v){
	    return [].concat(v||[]).map(function(a){return typeof a==='string'?a:(a&&(a.address||a.name)||'');}).filter(Boolean).join(', ');
	  }
	  async function applyMail(sicht,ledger){
	    var mail=(sicht&&sicht.mail)||{}, n=0, skip=0;
	    var sid=(sicht&&sicht.kopf&&sicht.kopf.snapshotId)||'';
	    async function one(kind,m){
	      var rawId=String(m.id||m.updated_at||m.angelegtAm||m.subject||Math.random());
	      var key='mail:'+kind+':'+sid+':'+rawId;
	      if(ledger.applied[key]){skip++;return;}
	      var data=m.data?klon(m.data):klon(m);
	      delete data.id; delete data.__ad; delete data.konto; delete data.angelegtAm; delete data.updated_at;
	      if(Array.isArray(data.to))data.to=addrList(data.to);
	      if(Array.isArray(data.cc))data.cc=addrList(data.cc);
	      if(Array.isArray(data.bcc))data.bcc=addrList(data.bcc);
	      await api('/api/mailbox/drafts',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
	        accountId:String(m.konto||m.accountId||''),
	        kind:kind==='postausgang'?'outbox':'draft',
	        data:data
	      })});
	      ledger.applied[key]={at:new Date().toISOString(),snapshotId:sid,kind:kind,subject:data.subject||''};
	      n++;
	    }
	    for(var p of (mail.postausgang||[]))await one('postausgang',p);
	    for(var d of (mail.entwuerfe||[]))await one('entwurf',d);
	    return {ok:n,skip:skip};
	  }

	  window.__adWriteHelpers={api:api,gleich:gleich,stale:stale,mark:mark,buildPatches:buildPatches,wertVon:wertVon};

  window.__adApplySelected=async function(){
	    var sicht=window.__adAbgleichStand&&window.__adAbgleichStand();
	    if(!sicht||!Array.isArray(sicht.zeilen)){msg('Keine Rückgabe geladen.',true);return;}
	    var totalRows=sicht.zeilen.filter(function(r){return r&&r.status!=='gleich';});
	    var rejectedRows=totalRows.filter(function(r){return !r.wahl;});
	    var rows=sicht.zeilen.filter(function(r){return r&&r.wahl&&r.status!=='gleich';});
	    var mails=mailCount(sicht);
	    if(!rows.length&&!mails&&!rejectedRows.length){msg('Keine Änderungen ausgewählt.',true);return;}
	    var frage=(rows.length?rows.length+' ausgewählte Änderung'+(rows.length===1?'':'en'):'keine Feldänderungen')
	      +(mails?(' und '+mails+' Mail-Rückgabe'+(mails===1?'':'n')):'')
	      +(rejectedRows.length?(' · '+rejectedRows.length+' nicht ausgewählte Änderung'+(rejectedRows.length===1?'':'en')+' als abgelehnt markieren'):'')
	      +' jetzt in die Büro-Daten schreiben?';
	    if(!confirm(frage))return;
	    try{
	      try{window.__workToast&&window.__workToast.start('ad-apply',{title:'Außendienst-Rückgabe',message:'Änderungen werden übernommen …',progress:.08});}catch(_e){}
	      msg('Ledger wird geprüft …');
	      var ledger=await ledgerLoad();
      var snapshotId=(sicht.kopf&&sicht.kopf.snapshotId)||'';
      var todo=[], schon=0;
      rows.forEach(function(r){
        if(r.changeId&&window.__ad.ledgerEntry(ledger,'applied',snapshotId,r)){schon++; r.wahl=false; r.status='gleich'; r.ledgerState='applied'; r.empfehlung='Bereits früher importiert';}
        else todo.push(r);
      });
	      rejectedRows.forEach(function(r){
	        if(!r.changeId||window.__ad.ledgerEntry(ledger,'applied',snapshotId,r))return;
	        ledger.rejected[window.__ad.ledgerKey(snapshotId,r)]={at:new Date().toISOString(),snapshotId:snapshotId,caseId:r.caseId,addr:r.addr,label:r.label||'',status:r.status||''};
	        r.ledgerState='rejected';
	        if(r.status!=='konflikt')r.empfehlung='Abgelehnt / nicht übernommen';
	      });
	      var gruppen={}, buero=[], caltodo=[];
	      todo.forEach(function(r){
	        if(r.caseId==='__buero'&&/^(calendarEvents|todos)(#|$)/.test(r.addr))caltodo.push(r);
	        else if(r.caseId==='__buero')buero.push(r);
	        else (gruppen[r.caseId]=gruppen[r.caseId]||[]).push(r);
	      });
	      var ok=0, alt=0, un=0, mailOk=0, mailSkip=0, angewendet=[], staleRows=[];
      for(var cid in gruppen){
        msg('Fall „'+(gruppen[cid][0].label||cid)+'“ wird geschrieben …');
        var res=await applyCaseRows(cid,gruppen[cid],(sicht.kopf&&sicht.kopf.snapshotId)||'');
        ok+=res.ok; alt+=res.stale;
        gruppen[cid].forEach(function(r){if(r.status==='gleich'&&r.empfehlung==='Übernommen')angewendet.push(r);});
        gruppen[cid].forEach(function(r){if(r.status==='konflikt')staleRows.push(r);});
      }
	      if(buero.length){
	        if(typeof window.__adApplyBueroRows==='function'){
	          msg('Bürodaten werden geschrieben …');
          var br=await window.__adApplyBueroRows(buero);
          ok+=br.ok||0; alt+=br.stale||0; un+=br.unsupported||0;
          (br.applied||[]).forEach(function(r){angewendet.push(r);});
          buero.forEach(function(r){if(r.status==='konflikt')staleRows.push(r);});
        }else{
          buero.forEach(function(r){r.wahl=false;r.status='konflikt';r.empfehlung='Bürodaten-Schreibpfad fehlt';});
	          un+=buero.length;
	        }
	      }
	      if(caltodo.length){
	        msg('Kalender und Aufgaben werden geschrieben …');
	        var ct=await applyCalendarTodoRows(caltodo);
	        ok+=ct.ok||0; alt+=ct.stale||0; un+=ct.unsupported||0;
	        (ct.applied||[]).forEach(function(r){angewendet.push(r);});
	        (ct.rest||[]).forEach(function(r){r.wahl=false;r.status='konflikt';r.empfehlung='Kalender/Aufgaben-Schreibpfad nicht erkannt';});
	        caltodo.forEach(function(r){if(r.status==='konflikt')staleRows.push(r);});
	      }
	      if(mails){
	        msg('Mail-Rückgabe wird in den Postausgang übernommen …');
	        var mr=await applyMail(sicht,ledger);
	        mailOk=mr.ok||0; mailSkip=mr.skip||0;
	      }
	      angewendet.forEach(function(r){
	        if(!r.changeId)return;
	        var ledgerKey=window.__ad.ledgerKey(snapshotId,r);
	        ledger.applied[ledgerKey]={at:new Date().toISOString(),snapshotId:snapshotId,caseId:r.caseId,addr:r.addr};
	        delete ledger.rejected[ledgerKey];
	        delete ledger.proposed[ledgerKey];
	        r.ledgerState='applied';
	      });
	      if(angewendet.length||schon||mailOk||mailSkip||rejectedRows.length)await ledgerSave(ledger);
	      msg(ok+' übernommen'
	        +(mailOk?(', '+mailOk+' Mail'+(mailOk===1?'':'s')+' in Postausgang/Entwürfe'):'')
	        +(schon?(', '+schon+' bereits erledigt'):'')
	        +(mailSkip?(', '+mailSkip+' Mail'+(mailSkip===1?'':'s')+' bereits übernommen'):'')
	        +(alt?(', '+alt+' inzwischen geändert'):'')
	        +(un?(', '+un+' nicht unterstützt'):'')+'.'
	        +((ledger&&ledger.__fallback)?' Hinweis: Der Server sollte neu gestartet werden, damit der büroweite Außendienst-Ledger dauerhaft genutzt wird.':''));
	      abschlussSeite(sicht,{total:totalRows.length,ok:ok,already:schon,stale:alt,unsupported:un,
	        mailOk:mailOk,mailSkip:mailSkip,rejectedRows:rejectedRows,appliedRows:angewendet,staleRows:staleRows,
	        ledgerFallback:!!(ledger&&ledger.__fallback)});
	      try{window.__workToast&&window.__workToast.success('ad-apply','Außendienst-Rückgabe übernommen.',{title:'Außendienst-Rückgabe'});}catch(_e){}
    }catch(e){
      console.error(e);
      try{window.__workToast&&window.__workToast.error('ad-apply','Schreiben fehlgeschlagen: '+(e&&e.message||e),{title:'Außendienst-Rückgabe'});}catch(_e){}
      msg('Schreiben fehlgeschlagen: '+(e&&e.message||e),true);
    }
  };
})();
