
/* Unterschriften-Speicher (Nutzerwunsch): mehrere hochladbare Signaturen statt der EINEN fest
   einkodierten SIGNATURE_DATA – je Nutzer, wahlweise privat oder büroweit geteilt.

   Zwei Wege, wie überall in dieser App:
   • ONLINE  → Server (Tabelle `signatures`, routes/signatures.js). Nur dort gibt es Nutzer und damit
     überhaupt ein sinnvolles „teilen": visibility 'public' = büroweit, 'private' = nur ich.
     Das Sichtbarkeits-Muster ist dasselbe wie bei den Kalender-Verbindungen (owner_user_id + visibility).
   • LOKAL   → localStorage. Dort gibt es KEINE Nutzer – die Datei gehört genau einer Person. „Teilen"
     hat da keine Bedeutung; die Einstellung wird bewusst ausgeblendet statt sie vorzugaukeln.

   __sigCache: die Signaturfelder rendern SYNCHRON (signatureMarkupV154). Deshalb hält der Store eine
   geladene Liste vor; __sigEnsure() lädt sie einmalig/erneut, die Renderer lesen nur __sigCached(). */
(function(){
  const SIG_KEY='betreuungsbuero.signatures.v1';
  let cache=null,loading=null;
  let caregiverCache={caseId:'',signature:null,caregiver:null,reason:''},caregiverLoading=null;
  const online=()=>window.__appMode==='online';
  function lsAll(){try{const v=JSON.parse(localStorage.getItem(SIG_KEY)||'[]');return Array.isArray(v)?v:[]}catch(_e){return []}}
  function lsSave(a){try{localStorage.setItem(SIG_KEY,JSON.stringify(a))}catch(_e){}}
  function newSigId(){try{return crypto.randomUUID()}catch(_e){return 's'+Date.now()+Math.random().toString(36).slice(2,8)}}
  // Dieselbe Prüfung wie serverseitig (routes/signatures.js) – damit der Lokal-Modus nicht großzügiger
  // ist als der Online-Modus und eine lokal angelegte Signatur später problemlos hochgeladen werden kann.
  const MAX_DATA_URL=2*1024*1024;
  const OK_URL=/^data:image\/(png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/;
  function checkDataUrl(u){
    const s=String(u||'').trim();
    if(!s)return 'Keine Bilddaten.';
    if(s.length>MAX_DATA_URL)return 'Bild zu groß (max. 2 MB).';
    if(!OK_URL.test(s))return 'Format nicht unterstützt (erlaubt: PNG, JPEG, WebP, SVG).';
    return '';
  }
  /* Doppellade-Wächter. ACHTUNG (hier lag ein Bug): der LOKALE Zweig ist komplett synchron – die
     innere async-Funktion läuft bis zum `return` durch, BEVOR die äußere Zuweisung `loading=…`
     ausgeführt ist. Ein `loading=null` INNERHALB wäre danach sofort wieder überschrieben worden, der
     Wächter bliebe für immer gesetzt und jeder spätere Aufruf bekäme das erste (leere) Ergebnis
     zurück. Deshalb wird der Wächter erst in einem `then` zurückgesetzt – das läuft garantiert NACH
     der Zuweisung. Online mit `await fetch` hätte den Fehler verdeckt. */
  function load(force){
    if(cache&&!force)return Promise.resolve(cache);
    if(loading)return loading;
    const p=(async()=>{
      if(online()){
        try{
          const r=await fetch('/api/signatures',{credentials:'same-origin'});
          cache=r.ok?(((await r.json()).signatures)||[]):[];
        }catch(_e){cache=[]}
      }else{
        // Lokal ist alles „meins"; visibility bleibt der Vollständigkeit halber im Datensatz.
        cache=lsAll().map(s=>({...s,isOwn:true}));
      }
      return cache;
    })();
    loading=p;
    p.then(()=>{loading=null},()=>{loading=null});
    return p;
  }
  /* Fallbezogene Auflösung für die dynamische Option „Unterschrift des Betreuers". Online liefert
     der Server ausschließlich die Signatur der im konkreten Fall zugeordneten Betreuungsperson;
     im lokalen Ein-Personen-Modus entspricht dies der eigenen zuletzt geladenen Signatur. */
  async function ensureCaregiver(caseId,force){
    const id=String(caseId||window.__activeServerCaseId||'');
    if(!online()){
      await load(false);
      const signature=(cache||[]).filter(item=>item.isOwn)
        .sort((a,b)=>String(b.updatedAt||'').localeCompare(String(a.updatedAt||'')))[0]
        ||(cache||[])[0]||null;
      const profile=window.officeProfile||(window.bueroLocal&&window.bueroLocal.officeProfile)||{};
      const user=window.__currentUser||{};
      const caregiverName=[user.firstName,user.lastName].filter(Boolean).join(' ').trim()
        ||String(user.displayName||profile.contactName||[profile.firstName,profile.lastName].filter(Boolean).join(' ')||'').trim();
      const caregiver=caregiverName?{userId:user.id||null,firstName:user.firstName||profile.firstName||'',lastName:user.lastName||profile.lastName||'',name:caregiverName}:null;
      caregiverCache={caseId:id,signature,caregiver,reason:signature?'':'no-signature'};
      try{window.dispatchEvent(new CustomEvent('caseCaregiverReady',{detail:caregiverCache}))}catch(_e){}
      return signature;
    }
    if(!id){caregiverCache={caseId:'',signature:null,caregiver:null,reason:'no-case'};return null}
    if(!force&&caregiverCache.caseId===id)return caregiverCache.signature;
    if(caregiverLoading&&caregiverLoading.caseId===id)return caregiverLoading.promise;
    const promise=(async()=>{
      try{
        const response=await fetch(`/api/signatures/case/${encodeURIComponent(id)}`,{credentials:'same-origin'});
        const data=await response.json().catch(()=>({}));
        caregiverCache={caseId:id,signature:response.ok?(data.signature||null):null,caregiver:response.ok?(data.caregiver||null):null,reason:data.reason||data.error||''};
      }catch(_error){caregiverCache={caseId:id,signature:null,caregiver:null,reason:'unavailable'}}
      try{window.dispatchEvent(new CustomEvent('caseCaregiverReady',{detail:caregiverCache}))}catch(_e){}
      return caregiverCache.signature;
    })();
    caregiverLoading={caseId:id,promise};
    promise.finally(()=>{if(caregiverLoading&&caregiverLoading.promise===promise)caregiverLoading=null});
    return promise;
  }
  /* Verwaltungssicht des Admins (?all=1): ALLE Signaturen inkl. der privaten anderer Nutzer, mit
     Besitzernamen. Bewusst NICHT in `cache`: der speist das Auswahl-Dropdown in Editor/Export, und dort
     haben fremde private Unterschriften nichts zu suchen – auch nicht beim Admin. */
  async function loadAll(){
    if(!online())return load(true);
    try{
      const r=await fetch('/api/signatures?all=1',{credentials:'same-origin'});
      if(!r.ok)return load(true);
      return ((await r.json()).signatures)||[];
    }catch(_e){return load(true)}
  }
  // ownerUserId (optional): nur für Admins wirksam – der Server prüft das Recht erneut und ignoriert
  // die Angabe bei Nicht-Admins. Lokal gibt es keine Nutzer, der Parameter ist dort bedeutungslos.
  async function create(name,dataUrl,visibility,ownerUserId){
    const err=checkDataUrl(dataUrl);if(err)throw new Error(err);
    name=String(name||'').trim().slice(0,80);
    if(!name)throw new Error('Bitte einen Namen für die Unterschrift angeben.');
    visibility=visibility==='public'?'public':'private';
    if(online()){
      const body={name,dataUrl,visibility};
      if(ownerUserId)body.ownerUserId=Number(ownerUserId);
      const r=await fetch('/api/signatures',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
      if(!r.ok)throw new Error(((await r.json().catch(()=>({}))).error)||'Speichern fehlgeschlagen.');
    }else{
      const a=lsAll();a.push({id:newSigId(),name,dataUrl,visibility,isOwn:true,updatedAt:new Date().toISOString()});lsSave(a);
    }
    await load(true);return true;
  }
  async function update(id,patch){
    patch=patch||{};
    if(patch.dataUrl!=null&&String(patch.dataUrl).trim()){const e=checkDataUrl(patch.dataUrl);if(e)throw new Error(e);}
    if(online()){
      const r=await fetch(`/api/signatures/${encodeURIComponent(id)}`,{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(patch)});
      if(!r.ok)throw new Error(((await r.json().catch(()=>({}))).error)||'Ändern fehlgeschlagen.');
    }else{
      const a=lsAll();const s=a.find(x=>x.id===id);if(!s)throw new Error('Unterschrift nicht gefunden.');
      if(patch.name!=null)s.name=String(patch.name).trim().slice(0,80);
      if(patch.visibility!=null)s.visibility=patch.visibility==='public'?'public':'private';
      if(patch.dataUrl!=null&&String(patch.dataUrl).trim())s.dataUrl=patch.dataUrl;
      s.updatedAt=new Date().toISOString();lsSave(a);
    }
    await load(true);return true;
  }
  async function remove(id){
    if(online()){
      const r=await fetch(`/api/signatures/${encodeURIComponent(id)}`,{method:'DELETE',credentials:'same-origin'});
      if(!r.ok)throw new Error(((await r.json().catch(()=>({}))).error)||'Löschen fehlgeschlagen.');
    }else{
      const a=lsAll().filter(x=>x.id!==id);lsSave(a);
    }
    await load(true);return true;
  }
  /* Auswahl → Bilddaten. pick: '' = freilassen (echte Unterschrift nach Druck), 'builtin' = die alte
     fest einkodierte SIGNATURE_DATA (Rückwärtskompatibilität: bestehende Dokumente haben nur ein
     boolesches „eigene Unterschrift: ja"), sonst eine Signatur-id. Unbekannte id → '' (nichts einsetzen),
     damit eine gelöschte/nicht mehr geteilte Signatur NIE still durch eine andere ersetzt wird. */
  function resolve(pick){
    if(pick===true)pick='builtin';
    const p=String(pick==null?'':pick);
    if(!p)return '';
    // 'builtin' = die frühere fest einkodierte SIGNATURE_DATA. Konstante entfernt und der Alt-Verweis
    // auf Nutzerentscheidung KOMPLETT stillgelegt („ich kuratiere alle Dokumente neu"): der Wert
    // bedeutet jetzt schlicht Freilassen – kein Bild, keine Alias-Auflösung.
    if(p==='builtin')return '';
    if(p==='caregiver')return String(caregiverCache.signature?.dataUrl||'');
    const hit=(cache||[]).find(s=>String(s.id)===p);
    return hit?String(hit.dataUrl||''):'';
  }
  function label(pick){
    if(pick===true)pick='builtin';
    const p=String(pick==null?'':pick);
    if(!p)return 'Freilassen';
    if(p==='builtin')return 'Freilassen'; // stillgelegter Alt-Wert (s. resolve)
    if(p==='defer')return 'Beim Erstellen auswählen';
    if(p==='caregiver')return 'Unterschrift des Betreuers';
    const hit=(cache||[]).find(s=>String(s.id)===p);
    return hit?hit.name:'(nicht verfügbar)';
  }
  /* Auswahl-Dropdown neben einem Unterschriftsfeld. onchangeJs bekommt this.value.
     Reihenfolge: Freilassen zuerst (bewusst der sichere Standard), dann ggf. der Alt-Verweis
     „Hinterlegte Unterschrift" (NUR wenn bereits gewählt – die einst fest einkodierte SIGNATURE_DATA
     ist entfernt), dann die eigenen, dann die büroweit geteilten. Eine gewählte, inzwischen
     verschwundene Signatur bleibt als Option sichtbar, sonst würde die Auswahl beim Rendern still
     auf „Freilassen" springen. */
  /* opts.blankValue: Wert der „Freilassen"-Option. Zwei Aufrufer mit unterschiedlicher Bedeutung:
     • Unterschriftsfeld im Editor → '' (dort wird die Linie ohnehin immer gezeichnet)
     • Dokumentoption            → 'blank', PLUS die Optionen 'none' (kein Bereich) und 'defer'
       (hinterlegte Unterschrift erst beim Erstellen festlegen). */
  function pickerHTML(pick,onchangeJs,cls,id,opts){
    opts=opts||{};
    const blankValue=opts.blankValue!==undefined?opts.blankValue:'';
    if(pick===true)pick='builtin';
    let p=String(pick==null?'':pick);
    if(p==='builtin')p=String(blankValue);
    const list=cache||[];
    const eigene=list.filter(s=>s.isOwn),geteilte=list.filter(s=>!s.isOwn);
    const opt=(v,t)=>`<option value="${escAttr(v)}" ${p===String(v)?'selected':''}>${esc(t)}</option>`;
    let html=opt(blankValue,'— Freilassen (Unterschrift nach Druck) —');
    if(opts.withNone)html+=opt('none','— Kein Unterschriftsbereich —');
    if(opts.withDeferred)html+=opt('defer','— Beim Erstellen auswählen —');
    if(opts.withCaregiver)html+=opt('caregiver','— Unterschrift des Betreuers —');
    // Kein Alt-Verweis mehr (Nutzerentscheidung: alle Dokumente werden neu kuratiert): ein noch
    // gespeichertes 'builtin' BEDEUTET Freilassen (resolve liefert '') – der Picker zeigt deshalb
    // die Freilassen-Option als gewählt, Anzeige und Wirkung stimmen überein.
    if(eigene.length)html+=`<optgroup label="Meine Unterschriften">${eigene.map(s=>opt(s.id,s.name+(s.visibility==='public'?' · büroweit':''))).join('')}</optgroup>`;
    if(geteilte.length)html+=`<optgroup label="Büroweit geteilt">${geteilte.map(s=>opt(s.id,s.name)).join('')}</optgroup>`;
    // Eine gewählte, inzwischen verschwundene Signatur sichtbar halten (sonst spränge die Auswahl beim
    // Rendern still auf „Freilassen"). 'none'/'blank'/'defer'/blankValue sind KEINE Signatur-ids.
    if(p&&p!=='builtin'&&p!=='none'&&p!=='defer'&&p!=='caregiver'&&p!==String(blankValue)&&!list.some(s=>String(s.id)===p))html+=opt(p,'(nicht mehr verfügbar)');
    return `<select ${id?`id="${escAttr(id)}" `:''}class="sig-pick ${cls||''}" title="Welche Unterschrift wird eingesetzt?"${onchangeJs?` onchange="${onchangeJs}"`:''}>${html}</select>`;
  }
  window.__sigStore={load,loadAll,create,update,remove,resolve,label,pickerHTML,ensureCaregiver,
    cached:()=>cache||[],
    caregiverCached:()=>caregiverCache,
    ensure:async()=>{await load(false);return cache||[]},
    sharingSupported:()=>online(),
    check:checkDataUrl};
  function signatureExplanation(value){
    const p=String(value==null?'':value);
    if(!p||p==='blank'||p==='builtin')return 'Am Dokumentende bleibt eine Unterschriftszeile für die eigenhändige Unterschrift nach dem Druck frei.';
    if(p==='none')return 'Am Dokumentende wird kein Unterschriftsbereich ausgegeben.';
    if(p==='defer')return 'Die konkrete hinterlegte Unterschrift wird erst beim Erstellen beziehungsweise im Exportdialog ausgewählt.';
    if(p==='caregiver')return 'Verwendet automatisch die hinterlegte Unterschrift des für diesen Fall zuständigen Betreuers.';
    const signature=(cache||[]).find(item=>String(item.id)===p);
    if(signature)return `Die hinterlegte Unterschrift „${signature.name}“ wird direkt in Ansicht, Druck und PDF-Export eingesetzt.`;
    return 'Die zuvor ausgewählte Unterschrift ist nicht mehr verfügbar. Bitte eine andere Option wählen.';
  }
  window.__refreshDocumentSignatureExplanation=function(value){
    const element=document.getElementById('docSignatureExplanation');
    if(element)element.textContent=signatureExplanation(value);
  };
  window.__documentSignatureChoiceChanged=async function(value){
    window.__refreshDocumentSignatureExplanation(value);
    if(String(value)!=='caregiver')return;
    const signature=await ensureCaregiver(window.__activeServerCaseId||'',true);
    if(!signature)try{(window.toast||toast)('Für den hinterlegten Betreuer ist noch keine Unterschrift verfügbar.')}catch(_e){}
  };

  /* ===== Gemeinsame Verwaltungs-Oberfläche =====
     EINE Implementierung, zwei Einhängepunkte (Nutzerwunsch „auch User sollten ihre Unterschrift
     speichern können"):
       • Admin-Panel → Einstellungen → „Unterschriften"  (nur Admins sehen das Panel überhaupt)
       • Nutzer-Menü → „Meine Zugangsdaten"              (JEDER Nutzer, in beiden Modi)
     Sonst hätte ein normaler Nutzer keinen Weg zu seiner eigenen Unterschrift – der Admin-Panel-Button
     wird nur bei user.isAdmin gerendert (showBadge ~23977). Zwei getrennte Oberflächen würden mit der
     Zeit auseinanderlaufen, deshalb hier gebündelt. */
  let uiHost=null,uiOpts={},uiBusy=false;
  function amAdmin(){try{return !!(window.__currentUser&&window.__currentUser.isAdmin)}catch(_e){return false}}
  async function uiUsers(){
    if(!online()||!amAdmin())return [];
    try{const r=await fetch('/api/admin/users',{credentials:'same-origin'});if(!r.ok)return [];
      return (((await r.json()).users)||[]).map(u=>({id:u.id,name:u.displayName||[u.firstName,u.lastName].filter(Boolean).join(' ')||u.username}));
    }catch(_e){return []}
  }
  function uiItem(s,verwaltung){
    const darf=s.isOwn||(verwaltung&&amAdmin());
    const teilbar=online();
    return `<div class="sig-admin-item">
      <img src="${escAttr(s.dataUrl)}" alt="${escAttr(s.name)}">
      <div class="sig-admin-meta">
        <div><strong>${esc(s.name)}</strong>
          <span class="sig-admin-badge ${s.visibility==='public'?'':'priv'}">${s.visibility==='public'?'büroweit geteilt':'nur privat'}</span>
          ${s.ownerName&&!s.isOwn?`<span class="sig-admin-badge priv">${esc(s.ownerName)}</span>`:''}
          ${s.isOwn?'<span class="sig-admin-badge priv">meine</span>':''}</div>
        ${darf?`<div class="button-row" style="margin:2px 0 0">
          <button type="button" class="btn light" onclick="window.__sigUI.rename('${escAttr(s.id)}')">Umbenennen</button>
          ${teilbar?`<button type="button" class="btn light" onclick="window.__sigUI.share('${escAttr(s.id)}','${s.visibility==='public'?'private':'public'}')">${s.visibility==='public'?'Nicht mehr teilen':'Büroweit teilen'}</button>`:''}
          <label class="btn light" style="cursor:pointer">Bild ersetzen<input type="file" hidden accept="image/png,image/jpeg,image/webp,image/svg+xml" onchange="window.__sigUI.replace('${escAttr(s.id)}',this)"></label>
          <button type="button" class="btn danger" onclick="window.__sigUI.del('${escAttr(s.id)}','${escAttr(s.name)}')">Löschen</button>
        </div>`:'<div style="font-size:12px;color:#7d8b97">Büroweit geteilt – verwendbar, aber nur vom Eigentümer änderbar.</div>'}
      </div>
    </div>`;
  }
  async function uiRender(){
    const host=uiHost&&document.getElementById(uiHost);
    if(!host)return;
    host.innerHTML='<p style="color:#7d8b97">Lade …</p>';
    const verwaltung=!!uiOpts.verwaltung&&amAdmin();
    let list=[];try{list=verwaltung?await loadAll():await load(true)}catch(_e){list=[]}
    const users=verwaltung?await uiUsers():[];
    const teilbar=online();
    const hinweis=teilbar
      ?(verwaltung
        ?'Als Administrator sehen und verwalten Sie hier <strong>alle</strong> Unterschriften – auch die privaten der anderen Nutzer – und können eine Unterschrift <strong>für</strong> eine andere Person hinterlegen.'
        :'Ihre eigenen Unterschriften und alle büroweit geteilten. <em>Büroweit teilen</em> gibt Ihre Unterschrift für die anderen Nutzer frei (verwenden ja, ändern nein).')
      :'<strong>Lokal-Modus:</strong> Diese Datei gehört genau einer Person – Nutzer und damit „teilen" gibt es hier nicht. Die Unterschriften liegen nur in diesem Browser.';
    host.innerHTML=`
      <p style="margin:0 0 12px;color:#41586b;line-height:1.5;font-size:12.5px">
        Hochgeladene Unterschriften stehen im Dokumenteneditor und im Exportmenü zur Auswahl – dort entscheiden Sie je
        Dokument, welche eingesetzt wird oder ob das Feld für die echte Unterschrift nach dem Druck <strong>frei bleibt</strong>.
        ${hinweis}
      </p>
      ${list.length?`<div class="sig-admin-list">${list.map(s=>uiItem(s,verwaltung)).join('')}</div>`:'<p style="color:#7d8b97;margin:0 0 12px">Noch keine Unterschrift hinterlegt.</p>'}
      <div style="border-top:1px solid #e3e9ef;margin:14px 0 0;padding-top:12px">
        <strong style="font-size:13px;color:#214f77">Neue Unterschrift hochladen</strong>
        <div class="review-field" style="grid-column:1/-1;margin-top:8px"><label>Bezeichnung</label>
          <input id="${uiHost}_name" placeholder="z. B. Unterschrift blau, Kürzel, Vertretung" maxlength="80"></div>
        ${users.length?`<div class="review-field" style="grid-column:1/-1"><label>Gehört zu</label>
          <select id="${uiHost}_owner">${users.map(u=>`<option value="${u.id}">${esc(u.name)}</option>`).join('')}</select></div>`:''}
        ${teilbar?`<div class="review-field" style="grid-column:1/-1"><label>Sichtbarkeit</label>
          <select id="${uiHost}_vis"><option value="private">Nur der Eigentümer</option><option value="public">Büroweit teilen</option></select></div>`:''}
        <div class="button-row" style="margin-top:8px">
          <label class="btn" style="cursor:pointer">Bilddatei wählen und hochladen<input type="file" hidden accept="image/png,image/jpeg,image/webp,image/svg+xml" onchange="window.__sigUI.upload(this)"></label>
        </div>
        <p style="margin:10px 0 0;font-size:12px;color:#7d8b97">PNG, JPEG, WebP oder SVG, max. 2 MB. Eine freigestellte PNG mit transparentem Hintergrund sieht im Dokument am besten aus.</p>
      </div>`;
  }
  function fileToDataUrl(file){
    return new Promise((resolve,reject)=>{
      const r=new FileReader();
      r.onload=()=>resolve(String(r.result||''));
      r.onerror=()=>reject(new Error('Datei konnte nicht gelesen werden.'));
      r.readAsDataURL(file);
    });
  }
  window.__sigUI={
    // hostId = id eines leeren Containers; verwaltung=true → Admin-Sicht (alle Nutzer)
    mount:async(hostId,opts)=>{uiHost=hostId;uiOpts=opts||{};await uiRender();},
    refresh:uiRender,
    upload:async(input)=>{
      const file=input&&input.files&&input.files[0];if(!file)return;input.value='';
      if(uiBusy)return;uiBusy=true;
      try{
        const name=(document.getElementById(uiHost+'_name')?.value||'').trim()||file.name.replace(/\.[A-Za-z0-9]+$/,'');
        const vis=document.getElementById(uiHost+'_vis')?.value||'private';
        const owner=document.getElementById(uiHost+'_owner')?.value||'';
        await create(name,await fileToDataUrl(file),vis,owner);
        toast('Unterschrift gespeichert.');await uiRender();
      }catch(e){toast('Hochladen fehlgeschlagen: '+String(e&&e.message||e));}
      finally{uiBusy=false}
    },
    replace:async(id,input)=>{
      const file=input&&input.files&&input.files[0];if(!file)return;input.value='';
      try{await update(id,{dataUrl:await fileToDataUrl(file)});toast('Bild ersetzt.');await uiRender();}
      catch(e){toast('Ersetzen fehlgeschlagen: '+String(e&&e.message||e));}
    },
    rename:async(id)=>{
      const cur=((cache||[]).find(s=>s.id===id)||{}).name||'';
      const name=prompt('Neue Bezeichnung für die Unterschrift:',cur);
      if(name==null)return;
      try{await update(id,{name});toast('Umbenannt.');await uiRender();}
      catch(e){toast('Umbenennen fehlgeschlagen: '+String(e&&e.message||e));}
    },
    share:async(id,visibility)=>{
      try{await update(id,{visibility});toast(visibility==='public'?'Unterschrift ist jetzt büroweit verfügbar.':'Unterschrift ist wieder privat.');await uiRender();}
      catch(e){toast('Ändern fehlgeschlagen: '+String(e&&e.message||e));}
    },
    del:async(id,name)=>{
      if(!confirm(`Unterschrift „${name}" wirklich löschen?\n\nDokumente, die sie ausgewählt haben, lassen das Feld danach frei.`))return;
      try{await remove(id);toast('Unterschrift gelöscht.');await uiRender();}
      catch(e){toast('Löschen fehlgeschlagen: '+String(e&&e.message||e));}
    }
  };
  // Beim Start einmal laden, damit die synchron rendernden Signaturfelder sofort etwas anzuzeigen haben.
  try{setTimeout(()=>{load(false).catch(()=>{})},400);}catch(_e){}
})();
