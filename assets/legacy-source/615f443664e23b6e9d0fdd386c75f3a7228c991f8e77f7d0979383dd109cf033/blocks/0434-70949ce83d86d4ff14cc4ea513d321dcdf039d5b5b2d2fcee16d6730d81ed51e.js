
/* ============================================================================
   AUSSENDIENST-MODUS · Etappe 7 — Kontaktmonitor/Qualifikationen eintragsweise
   ----------------------------------------------------------------------------
   Office-JSON hat technisch einen Blob je Schlüssel. Logisch wird trotzdem nicht
   der mitgebrachte Blob ersetzt: frisch lesen, angezeigte Zeilen revalidieren,
   nur bestätigte Einträge/Felder einsetzen, dann den aktuellen Store schreiben.
   ========================================================================== */
(function(){
  'use strict';
  if(window.__adSnapshotId)return;

  async function store(key){
    return (await window.__adWriteHelpers.api('/api/office-json/'+encodeURIComponent(key))).data||{};
  }
  async function save(key,data){
    await window.__adWriteHelpers.api('/api/office-json/'+encodeURIComponent(key),{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({data:data})});
  }
  function validate(root,rows){
    var flat=window.__ad.flatten(root), ok=[], alt=[];
    rows.forEach(function(r){
      var hat=Object.prototype.hasOwnProperty.call(flat,r.addr);
      var akt=hat?flat[r.addr]:undefined;
      if(window.__adWriteHelpers.gleich(akt,r.buero))ok.push(r);
      else {window.__adWriteHelpers.stale(r,akt); alt.push(r);}
    });
    return {ok:ok,stale:alt.length};
  }
  async function applyKontakt(rows){
    var d=await store('kontaktmonitor');
    var root={kontaktmonitor:Array.isArray(d.entries)?d.entries:(Array.isArray(d)?d:[])};
    var v=validate(root,rows);
    if(v.ok.length){
      window.__adWriteHelpers.buildPatches(root,v.ok);
      await save('kontaktmonitor',{entries:root.kontaktmonitor||[]});
      window.__adWriteHelpers.mark(v.ok,'Übernommen');
    }
    return {ok:v.ok.length,stale:v.stale,applied:v.ok};
  }
  async function applyQuali(rows){
    var d=await store('qualifikationen');
    if(!d.entries)d.entries={};
    var root={qualifikationen:d};
    var v=validate(root,rows);
    if(v.ok.length){
      window.__adWriteHelpers.buildPatches(root,v.ok);
      await save('qualifikationen',root.qualifikationen||{entries:{}});
      window.__adWriteHelpers.mark(v.ok,'Übernommen');
    }
    return {ok:v.ok.length,stale:v.stale,applied:v.ok};
  }

  /* ---- Buero-Kontakte (Kontakt-Rueckweg 30.08.2026, Nutzerauftrag "Baue das!") ----
     Muster applyRemoteList (Etappe 6), mit den drei office-contacts-Eigenheiten:
     1. GET liefert {contacts:[{id,data}]} - abflachen wie __baLoadServerBuero.
     2. Bodys sind {data:…}-verpackt; die id reist NIE im Body (Server vergibt sie).
     3. Unterwegs angelegte Kontakte tragen eine 'ba…'-Notfall-id - beim POST wird sie
        verworfen, der Server vergibt die UUID. Die Feldzeilen des Diffs setzen die
        ba-id im Zwischenobjekt selbst nach, darum findet der Schluesselabgleich sie. */
  function bkFindByKey(arr,key){
    var gesehen={},i,e,sN;
    for(i=0;i<(arr||[]).length;i++){
      e=arr[i]; if(e==null)continue;
      sN=window.__ad.listKey('bueroKontakte',e);
      if(gesehen[sN])sN=sN+'~'+(++gesehen[sN]); else gesehen[sN]=1;
      if(sN===key)return {idx:i,entry:e};
    }
    return null;
  }
  function bkTouchedKeys(rows){
    var m={};
    rows.forEach(function(r){var pp=window.__ad.parse(r.addr);if(pp.list==='bueroKontakte'&&pp.key)m[pp.key]=1;});
    return Object.keys(m);
  }
  function bkKlon(x){try{return JSON.parse(JSON.stringify(x==null?null:x));}catch(_e){return null;}}
  function bkData(entry){
    var e=bkKlon(entry)||{};
    delete e.id; delete e.__unsaved; delete e[''];
    if(!e.status)e.status='aktiv';
    return e;
  }
  async function applyBueroKontakte(rows){
    var H=window.__adWriteHelpers;
    var d=await H.api('/api/office-contacts');
    var current=((d&&d.contacts)||[]).map(function(x){return Object.assign({},x&&x.data,{id:x&&x.id});});
    var root={bueroKontakte:bkKlon(current)||[]};
    var flat=window.__ad.flatten(root), ok=[], alt=0;
    rows.forEach(function(r){
      var hat=Object.prototype.hasOwnProperty.call(flat,r.addr);
      var akt=hat?flat[r.addr]:undefined;
      if(H.gleich(akt,r.buero))ok.push(r); else {H.stale(r,akt);alt++;}
    });
    if(!ok.length)return {ok:0,stale:alt,applied:[]};
    var before=bkKlon(root.bueroKontakte)||[];
    H.buildPatches(root,ok);
    var after=root.bueroKontakte||[];
    var keys=bkTouchedKeys(ok);
    for(var i=0;i<keys.length;i++){
      var k=keys[i], b=bkFindByKey(before,k), a=bkFindByKey(after,k);
      if(b&&a){
        await H.api('/api/office-contacts/'+encodeURIComponent(b.entry.id),{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({data:bkData(a.entry)})});
      }else if(!b&&a){
        await H.api('/api/office-contacts',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({data:bkData(a.entry)})});
      }else if(b&&!a){
        await H.api('/api/office-contacts/'+encodeURIComponent(b.entry.id),{method:'DELETE'});
      }
    }
    /* Cache der Adressbuch-Ansicht nachziehen, damit das Buero die Kontakte sofort sieht. */
    try{if(typeof window.__baLoadServerBuero==='function')await window.__baLoadServerBuero();}catch(_e){}
    H.mark(ok,'Übernommen');
    return {ok:ok.length,stale:alt,applied:ok};
  }
  window.__adApplyBueroRows=async function(rows){
    var km=[], qm=[], bk=[], uns=[];
    rows.forEach(function(r){
      if(/^kontaktmonitor(#|$)/.test(r.addr))km.push(r);
      else if(/^qualifikationen(\.|#|$)/.test(r.addr))qm.push(r);
      else if(/^bueroKontakte(#|$)/.test(r.addr))bk.push(r);
      else {r.wahl=false;r.status='konflikt';r.empfehlung='Für diesen Bürodaten-Bereich gibt es noch keinen Rückschreibpfad';uns.push(r);}
    });
    var out={ok:0,stale:0,unsupported:uns.length,applied:[]}, r;
    if(km.length){r=await applyKontakt(km);out.ok+=r.ok;out.stale+=r.stale;out.applied=out.applied.concat(r.applied||[]);}
    if(qm.length){r=await applyQuali(qm);out.ok+=r.ok;out.stale+=r.stale;out.applied=out.applied.concat(r.applied||[]);}
    if(bk.length){r=await applyBueroKontakte(bk);out.ok+=r.ok;out.stale+=r.stale;out.applied=out.applied.concat(r.applied||[]);}
    return out;
  };
})();
