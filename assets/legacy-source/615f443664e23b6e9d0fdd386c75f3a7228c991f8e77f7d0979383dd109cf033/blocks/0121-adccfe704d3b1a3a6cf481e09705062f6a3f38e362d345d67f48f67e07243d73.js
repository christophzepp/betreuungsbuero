
(()=>{
  if(window.__v154Installed)return;
  window.__v154Installed=true;

  /* --- Systemdiagnose: fehlenden historischen Funktionsnamen wieder bereitstellen --- */
  window.showArchiveModal=function(reportId){
    // Nutzerwunsch: Standard-Auswahl = gerade geöffnetes Dokument (currentReport), sonst Freidokument
    // (statt des bisherigen Fallbacks "initial"/Anfangsbericht).
    const id=reportId||window.currentReport||(typeof currentReport!=='undefined'&&currentReport?currentReport:'free_document');
    if(typeof window.openArchiveView==='function')return window.openArchiveView(id);
    if(typeof openArchiveView==='function')return openArchiveView(id);
    if(typeof toast==='function')toast('Die Archivansicht ist derzeit nicht verfügbar.');
  };
  try{showArchiveModal=window.showArchiveModal}catch(_e){}

  function clearKnownDiagnosticErrorV154(){
    try{
      state.ui=state.ui||{};
      const before=Array.isArray(state.ui.systemErrors)?state.ui.systemErrors:[];
      state.ui.systemErrors=before.filter(e=>!/showArchiveModal\s+is\s+not\s+defined/i.test(String(e?.message||'')));
      if(state.ui.systemErrors.length!==before.length){
        saveState();
        document.querySelectorAll('[data-phase6-badge]').forEach(b=>{
          const hasErrors=state.ui.systemErrors.length>0;
          b.textContent=hasErrors?'!':'✓';
          b.className=`ai-status-indicator ${hasErrors?'error':'verified'}`;
          b.title=hasErrors?'Die Systemdiagnose enthält Warnungen.':'Die Systemdiagnose enthält keine Warnungen.';
        });
      }
    }catch(error){console.warn('Bekannter Diagnosefehler konnte nicht bereinigt werden.',error)}
  }
  clearKnownDiagnosticErrorV154();
  try{
    for(const c of (state.caseData?.contacts||[])){
      const active=norm(c.status)==='aktiv';
      c.active=active;c.ended=!active;
    }
    saveState();
  }catch(_e){}

  /* --- Adressbuch: Suche, mehrere Filter, Sortierung und Namensdarstellung --- */
  const collatorV154=new Intl.Collator('de-DE',{sensitivity:'base',numeric:true});
  // Fall-Umschalter im Adressbuch (Nutzerwunsch, Variante "Zum Bearbeiten laden + zurueck"): das
  // Umschalten laedt den gewaehlten Fall wirklich (ueber __onlineCaseSync.open) - dadurch ist das
  // Adressbuch dieses Falls voll bearbeitbar (alle Aktionen greifen wie gewohnt auf den aktiven Fall).
  // abReturnCaseId merkt sich den URSPRUNGSFALL beim ersten Wechsel; beim Schliessen des Adressbuchs
  // wird dieser automatisch wiederhergestellt (der "Hauptfall" bleibt also unterm Strich unveraendert).
  let abReturnCaseId=null,abSwitching=false;
  // Adressbuch-Umfang (Nutzerwunsch 3 Stufen): 'all' = alle Kontakte büroweit, 'buero' = nur büroeigene
  // (fallunabhängige) Kontakte, 'case' = Kontakte des aktuell geladenen Falls. __abBueroWide bleibt für
  // die bestehenden „wide"-Renderpfade gesetzt, sobald die Ansicht aggregiert ist (all oder buero).
  function abScopeV154(){let s=window.__abScope;if(s!=='all'&&s!=='buero'&&s!=='case')s=window.__abBueroWide?'all':'case';window.__abScope=s;window.__abBueroWide=(s==='all'||s==='buero');return s}
  /* Nutzerbefund 2026-07-21: derselbe Kontakt erschien mehrfach, obwohl er in der Datenbank nur
     EINMAL existiert (per SQL geprueft: 1 Zeile, keine Namensdubletten).
     ECHTE URSACHE (2. Meldung, jetzt behoben): das eigene WebSocket-Echo. `routes/cases.js` sendet
     den contact-create-Broadcast VOR der HTTP-Antwort und `ws.js` schliesst den Absender nicht aus
     (`broadcast(caseId,message,null)`) - das Echo trifft also ein, BEVOR die POST-Antwort dem lokal
     angelegten Datensatz seine id gibt. Der Echo-Handler fand per id nichts und legte eine zweite
     Kopie an. Repariert wird das an der Quelle im Block `online-realtime-sync-script-v1` (Adoption
     des id-losen Eintrags). Diese Entdoppelung bleibt als Sicherheitsnetz fuer die Anzeige.
     Entdoppelt wird AUSSCHLIESSLICH ueber die Datensatz-ID: fetchCaseState setzt sie aus der
     Server-Zeile (`{...c.data,id:c.id}`), neu angelegte Kontakte erhalten sie aus der POST-Antwort.
     Kontakte OHNE id bleiben bewusst unangetastet - ein Abgleich ueber Namen wuerde die 13
     namenlosen Eintraege zu einem einzigen zusammenfallen lassen und damit echte Daten verbergen. */
  function dedupeContactsByIdV162(rows){
    const seen=new Set(),out=[];
    for(const c of (rows||[])){
      const id=(c&&c.id!=null)?String(c.id):'';
      if(id){ if(seen.has(id))continue; seen.add(id); }
      out.push(c);
    }
    return out;
  }
  /* Auch der Adressverzeichnis-Excel-Export (Block `addressbook-editor-v160`) und der Echtzeit-Block
     brauchen dieses Sieb - beides sind eigene IIFEs, daher expliziter Export. */
  window.__abDedupeContactsById=dedupeContactsByIdV162;
  function contactsV154(){const scope=abScopeV154();if((scope==='all'||scope==='buero')&&typeof window.__baWideRows==='function'){const rows=window.__baWideRows()||[];return dedupeContactsByIdV162(scope==='buero'?rows.filter(r=>r&&r.__buero):rows);}const a=Array.isArray(state?.caseData?.contacts)?state.caseData.contacts:[];return dedupeContactsByIdV162(a.filter(c=>c&&!c.__merged))}
  /* Aktionen der BÜRO-Ansichten (Nutzerfrage „wieso weniger Optionen als im Fall-Adressverzeichnis?").
     Eigene Handler statt der phase5-*-Fall-Handler: die suchen per findContact NUR im geöffneten Fall
     und liefen für Fremdfall-/Büro-Kontakte ins Leere. Hier wird über die AGGREGIERTE Liste gesucht
     (contactsV154 respektiert den aktiven Umschalter „Alle/Bürokontakte"). */
  /* Die Karte schlüsselt IMMER über contactKeyV154(c) (Checkbox, Auswahl, alle Buttons) – deshalb hier
     zuerst danach suchen. Ein abweichend gespeichertes c.key (Alt-Import mit anderer Schlüsselformel)
     ließ die Aktionen (Kopieren/Fax/Mail/Bearbeiten) sonst still ins Leere laufen. c.key bleibt nur
     als zusätzlicher Fallback. */
  function abWideFindV161(key){return contactsV154().find(c=>contactKeyV154(c)===key||(c.key&&c.key===key))||null;}
  async function abWideClipboardV161(text){
    try{if(navigator.clipboard&&window.isSecureContext){await navigator.clipboard.writeText(text);return true}}catch(_e){}
    // file://-Lokalmodus hat keine Clipboard-API → textarea-Rückfall (gleiches Muster wie im Posteingang)
    try{const ta=document.createElement('textarea');ta.value=text;ta.setAttribute('readonly','');ta.style.cssText='position:fixed;top:-1000px;opacity:0';document.body.appendChild(ta);ta.select();const ok=document.execCommand('copy');ta.remove();return ok;}catch(_e){return false}
  }
  window.__abWideCopy=async function(key){
    const c=abWideFindV161(key);if(!c)return;
    const person=[c.title,c.firstName,c.lastName].filter(Boolean).join(' ');
    const adresse=[[c.street,c.house].filter(Boolean).join(' '),[c.postal,c.city].filter(Boolean).join(' ')].filter(Boolean).join(', ');
    const text=[c.institution,person,adresse,c.email,c.phone?`Tel.: ${c.phone}`:'',c.mobile?`Mobil: ${c.mobile}`:'',c.fax?`Fax: ${c.fax}`:'',c.fileNumber?`Az.: ${c.fileNumber}`:''].filter(Boolean).join('\n');
    toast((await abWideClipboardV161(text))?'Kontaktdaten wurden kopiert.':'Kopieren war nicht möglich.');
  };
  window.__abWideMailIntern=function(key){
    const c=abWideFindV161(key);if(!c||!c.email)return;
    const ref=String(c.fileNumber||c.processNumber||c.customerNumber||c.reference||'').trim();
    const fall=String(c.__cases||'').split(';')[0].trim();
    const subject=['Betreuungsangelegenheit',fall,ref].filter(Boolean).join(' ');
    const nm=[c.title,c.firstName,c.lastName].filter(Boolean).join(' ').trim()||c.institution||'';
    if(window.__mxComposeTo)window.__mxComposeTo({name:nm,email:c.email,subject});
    else toast('Das interne E-Mail-Modul ist nicht verfügbar.');
  };
  window.__abWideFax=async function(key){
    const c=abWideFindV161(key);if(!c||!c.fax)return;
    toast((await abWideClipboardV161(c.fax))?`Faxnummer ${c.fax} wurde kopiert.`:'Kopieren war nicht möglich.');
  };
  window.__abWideMail=function(key){
    const c=abWideFindV161(key);if(!c||!c.email)return;
    /* Betreff wie beim Fall-Handler (phase5MailContact), aber mit dem HERKUNFTSFALL des Kontakts:
       in der aggregierten Ansicht kann er aus einem anderen als dem geöffneten Fall stammen
       (Büro-Kontakte haben keinen – dann nur „Betreuungsangelegenheit" + Referenz). */
    const ref=String(c.fileNumber||c.processNumber||c.customerNumber||c.reference||'').trim();
    const fall=String(c.__cases||'').split(';')[0].trim();
    const subject=['Betreuungsangelegenheit',fall,ref].filter(Boolean).join(' ');
    window.location.href=`mailto:${encodeURIComponent(c.email)}?subject=${encodeURIComponent(subject)}`;
  };
  /* ---- Fall-Kontakte DIREKT aus der Gesamt-/Büroansicht bearbeiten (Nutzerwunsch 2026-07-17) ----
     Die frühere Grenze „kein Schreiben über Fallgrenzen" ist damit aufgehoben: Der einheitliche
     Editor (__baUniEditorOpen) speichert garantiert in den RICHTIGEN Fall –
     · OFFENER Fall: der normale Fall-Editor (openAddressbookContactEditor) mit voller
       Excel-Integration (Kategorie/Zeile/_pendingWrite) – kein Grund, ihn zu umgehen.
     · FREMDER Fall online: PUT /api/cases/:caseId/contacts/:id (der etablierte Posteingang-Weg,
       s. inboxApplyContact) + Fall-Cache nachziehen, damit die Ansicht sofort stimmt.
     · FREMDER Fall lokal: caseRegistry-Eintrag mutieren + saveCaseRegistry (Muster inboxLocalTarget);
       _pendingWrite markiert die Excel-Rückschreibung beim nächsten Öffnen/Export des Falls. */
  window.__abEditCaseContactV162=async function(key){
    const c=abWideFindV161(key);if(!c||c.__buero)return;
    const caseId=String(c.__caseId||'');
    const active=String(window.__activeServerCaseId||'');
    const wantKey=c.key||contactKeyV154(c);
    const caseLabel=String(c.__cases||'').split(';')[0].trim();
    // Lokal: fremder Fall = Eintrag im caseRegistry; alles andere ist der offene Fall.
    if(window.__appMode!=='online'){
      const e=(window.caseRegistry||[]).find(x=>x&&String(x.id||'')===caseId);
      if(!e){if(typeof openAddressbookContactEditor==='function')openAddressbookContactEditor(c.key||(window.phase5ContactKey?window.phase5ContactKey(c):wantKey));return;}
      const arr=e.state&&e.state.caseData&&Array.isArray(e.state.caseData.contacts)?e.state.caseData.contacts:null;
      const target=arr?arr.find(x=>x&&!x.__merged&&(x.key||contactKeyV154(x))===wantKey):null;
      if(!target){toast(`Kontakt im Fall „${caseLabel||e.label||''}“ nicht gefunden – bitte den Fall öffnen und dort bearbeiten.`);return;}
      window.__baUniEditorOpen({...target},{
        title:'Kontakt bearbeiten',
        note:`Fall-Kontakt aus <strong>${esc(caseLabel||e.label||'')}</strong> – Änderungen werden direkt in diesem Fall gespeichert.`,
        statusMode:'case',origin:'ab',
        onSave:function(vals){
          Object.assign(target,vals);
          target.key=contactKeyV154(target);
          target._pendingWrite=true;
          try{if(typeof window.saveCaseRegistry==='function')window.saveCaseRegistry();}catch(_e){}
          window.__baBack=null; // Rücksprung läuft hier direkt, nicht über closeModal – Wrapper-Rest leeren
          window.showImportedAddressbook();
          toast(`Kontakt im Fall „${caseLabel||e.label||''}“ gespeichert.`);
        }
      });
      return;
    }
    // Online, offener Fall: voller Fall-Editor.
    if(!caseId||caseId===active){
      if(typeof openAddressbookContactEditor==='function')openAddressbookContactEditor(c.key||(window.phase5ContactKey?window.phase5ContactKey(c):wantKey));
      return;
    }
    // Online, fremder Fall: Server-Datensatz holen (per id, sonst per Schlüssel), dann PUT.
    let row=null;
    try{
      const cs=await (await fetch(`/api/cases/${encodeURIComponent(caseId)}/contacts`,{credentials:'same-origin'})).json();
      const list=(cs&&cs.contacts)||[];
      const wantId=String(c.id||'');
      row=(wantId?list.find(x=>String(x.id)===wantId):null)||list.find(x=>{const d=x.data||{};return !d.__merged&&((d.key||contactKeyV154(d))===wantKey);})||null;
    }catch(_e){}
    if(!row){toast(`Kontakt im Fall „${caseLabel}“ auf dem Server nicht gefunden – bitte den Fall öffnen und dort bearbeiten.`);return;}
    window.__baUniEditorOpen({...(row.data||{})},{
      title:'Kontakt bearbeiten',
      note:`Fall-Kontakt aus <strong>${esc(caseLabel)}</strong> – Änderungen werden direkt in diesem Fall gespeichert (Excel-Zuordnung des Falls bleibt erhalten).`,
      statusMode:'case',origin:'ab',
      onSave:async function(vals){
        // Muster inboxApplyContact: bestehende Daten + geänderte Felder, id nie in den Datenblob.
        const {id:_drop,...base}={...(row.data||{})};
        const merged={...base,...vals};
        merged.key=contactKeyV154(merged);
        const res=await fetch(`/api/cases/${encodeURIComponent(caseId)}/contacts/${encodeURIComponent(row.id)}`,{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({data:merged})});
        if(!res.ok)throw new Error('Kontakt konnte nicht gespeichert werden.');
        // Fall-Cache nachziehen (Quelle der büroweiten Ansicht), sonst zeigt die Liste alte Daten.
        try{
          const entry=window.__onlineCaseCache&&window.__onlineCaseCache.get(caseId);
          const arr=entry&&entry.data&&Array.isArray(entry.data.contacts)?entry.data.contacts:null;
          if(arr){
            const i=arr.findIndex(x=>x&&((String(x.id||'')&&String(x.id||'')===String(row.id))||((x.key||contactKeyV154(x))===wantKey)));
            if(i>=0)arr[i]={...arr[i],...merged};
          }
        }catch(_e){}
        window.__baBack=null; // Rücksprung läuft hier direkt, nicht über closeModal – Wrapper-Rest leeren
        window.showImportedAddressbook();
        toast(`Kontakt im Fall „${caseLabel}“ gespeichert.`);
      }
    });
  };
  /* ---- Einzelne Kontakte in ein Online-Konto exportieren (Nutzerwunsch): Auswahl über die
     vorhandenen Häkchen (abCsvSelected, gleiche Auswahl wie der vCard-Export). Gruppiert nach
     Quelle (Büro / je Fall) und ruft die Export-Route pro Quelle mit contactIds auf – der Server
     verknüpft zurück (external_uid), damit der nächste Import sie wiedererkennt. Kontakte ohne
     Server-ID (Altbestand vor der Online-Umstellung) werden gezählt und übersprungen, nie stumm. */
  window.__abExportSelectedOnline=async function(){
    /* Demo-Modus 30.08.: der Kontakt-Fänger (s. Kontakt-Import-Ablage) simuliert den Export. */
    if(window.__appMode!=='online'&&!window.__demoModus){toast('Der Online-Export ist nur im Online-Modus verfügbar.');return;}
    if(!abCsvSelected.size){toast('Bitte zuerst Kontakte ankreuzen (Häkchen) – ganze Listen exportiert die Kontakt-Import-Ablage.');return;}
    const sel=contactsV154().filter(c=>abCsvSelected.has(contactKeyV154(c)));
    const buero=[];const faelle=new Map();let ohneId=0;
    sel.forEach(c=>{
      const id=String(c.id||'');
      if(c.__buero){if(id)buero.push(id);else ohneId++;}
      else if(c.__caseId){if(!id){ohneId++;return;}const g=faelle.get(c.__caseId)||{label:String(c.__cases||'').split(';')[0].trim(),ids:[]};g.ids.push(id);faelle.set(c.__caseId,g);}
      else ohneId++;
    });
    if(!buero.length&&!faelle.size){toast('Keiner der angekreuzten Kontakte hat eine Server-ID – bitte die Fälle einmal öffnen/speichern und erneut versuchen.');return;}
    let quellen=[];
    try{const r=await fetch('/api/office-contacts/sources',{credentials:'same-origin'});const d=await r.json().catch(()=>({}));quellen=d.sources||[];}catch(_e){}
    if(!quellen.length){toast('Kein Online-Konto mit Kontakt-Unterstützung verbunden.');return;}
    window.__abExpSelCtx={quellen,buero,faelle:[...faelle.entries()],ohneId};
    const kontoOpts=quellen.map((s,i)=>`<option value="${i}">${esc(s.displayName)}</option>`).join('');
    const teile=[];
    if(buero.length)teile.push(`${buero.length} Büro-Kontakt(e)`);
    faelle.forEach(g=>teile.push(`${g.ids.length} aus Fall „${g.label}“`));
    window.__baBack=function(){try{if(window.showImportedAddressbook)window.showImportedAddressbook();}catch(_e){}};
    document.getElementById('modalTitle').textContent='Kontakte in Online-Konto exportieren';
    document.getElementById('modalBody').innerHTML=`
      <p style="margin-top:0;color:#5c6d78">Exportiert werden <strong>${esc(teile.join(', '))}</strong>.${ohneId?` <span style="color:#a36400">${ohneId} Kontakt(e) ohne Server-ID werden übersprungen.</span>`:''}<br>Bereits mit dem gewählten Konto verknüpfte Kontakte werden übersprungen (keine Dubletten).</p>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;max-width:640px">
        <div class="review-field" style="margin:0"><label>Online-Konto</label><select id="abxKonto" onchange="window.__abxBooks()">${kontoOpts}</select></div>
        <div class="review-field" style="margin:0"><label>Kontakteliste</label><select id="abxListe"></select></div>
      </div>
      <div class="button-row" style="margin-top:14px"><button type="button" class="btn" onclick="window.__abExportSelectedRun()">Exportieren</button><button type="button" class="btn secondary" onclick="closeModal()">Abbrechen</button></div>`;
    document.getElementById('modal').classList.remove('hidden');
    window.__abxBooks();
  };
  window.__abxBooks=function(){
    const acc=document.getElementById('abxKonto'),book=document.getElementById('abxListe');
    if(!acc||!book)return;
    const s=((window.__abExpSelCtx||{}).quellen||[])[Number(acc.value)||0];
    // '' ist ein GÜLTIGER Listenwert (Microsofts Standardordner) – nie per Truthiness prüfen.
    book.innerHTML=((s&&s.addressbooks)||[]).map(b=>`<option value="${escAttr(b.remoteId)}">${esc(b.name||'Kontakte')}</option>`).join('')||'<option value="">Kontakte</option>';
  };
  window.__abExportSelectedRun=async function(){
    const ctx=window.__abExpSelCtx;if(!ctx)return;
    const acc=document.getElementById('abxKonto'),book=document.getElementById('abxListe');
    const s=(ctx.quellen||[])[Number(acc&&acc.value)||0];
    if(!s){toast('Kein Online-Konto gewählt.');return;}
    const ref=book?book.value:'';
    toast('Kontakte werden exportiert …');
    let exported=0,skipped=0;const errors=[];
    const lauf=async(source,ids)=>{
      try{
        const res=await fetch('/api/office-contacts/export',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({connectionId:s.connectionId,addressbookRef:ref,source,contactIds:ids})});
        const d=await res.json().catch(()=>({}));
        if(!res.ok){errors.push(d.error||'Export fehlgeschlagen.');return;}
        exported+=d.exported||0;skipped+=d.skipped||0;errors.push(...(d.errors||[]));
      }catch(_e){errors.push('Server nicht erreichbar.');}
    };
    if(ctx.buero.length)await lauf({kind:'office'},ctx.buero);
    for(const [caseId,g] of (ctx.faelle||[]))await lauf({kind:'case',caseId},g.ids);
    window.__abExpSelCtx=null;
    const fehler=errors.length?` Fehler (${errors.length}): ${errors.slice(0,3).join('; ')}`:'';
    toast(`Export nach „${s.displayName}": ${exported} exportiert, ${skipped} übersprungen.${fehler}`);
    window.__baBack=null; // Rücksprung läuft hier direkt, nicht über closeModal – Wrapper-Rest leeren
    try{if(window.showImportedAddressbook)window.showImportedAddressbook();}catch(_e){}
  };
  window.__abWideBueroStatus=async function(id,aktivieren){
    if(typeof window.__baUpdateBueroContact!=='function'){toast('Büroweites Adressbuch nicht verfügbar.');return}
    // __baUpdateBueroContact mischt nur NICHT-leere Felder und sendet online den vollständigen
    // Datensatz – der Status-Patch löscht also nichts (geprüft, s. Funktionskommentar dort).
    if(!await window.__baUpdateBueroContact(String(id),{status:aktivieren?'aktiv':'beendet'})){toast('Büro-Kontakt nicht gefunden.');return}
    window.showImportedAddressbook();
    toast(aktivieren?'Büro-Kontakt wieder aktiviert.':'Büro-Kontakt beendet – bleibt erhalten, wird nur ausgeblendet.');
  };
  window.__abWideBueroDelete=async function(id){
    if(typeof window.__baDeleteBueroContact!=='function'){toast('Büroweites Adressbuch nicht verfügbar.');return}
    if(!confirm('Diesen Büro-Kontakt unwiderruflich löschen?\n(Er gilt büroweit – für alle Fälle und alle Nutzer.)'))return;
    if(!await window.__baDeleteBueroContact(String(id))){toast('Büro-Kontakt nicht gefunden.');return}
    window.showImportedAddressbook();
    toast('Büro-Kontakt gelöscht.');
  };
  function contactKeyV154(c){return [c.status,c.role,c.institution,c.title,c.firstName,c.lastName,c.street,c.house,c.postal,c.city,c.email,c.fax,c.fileNumber].map(v=>String(v||'').trim().toLowerCase()).join('|')}
  function personNameV154(c,mode='firstLast'){
    const first=[c.title,c.firstName,c.lastName].filter(Boolean).join(' ').trim();
    const last=[c.lastName,[c.title,c.firstName].filter(Boolean).join(' ')].filter(Boolean).join(', ').trim();
    return mode==='lastFirst'?(last||first):(first||last);
  }
  function titleV154(c,mode){return String(c.institution||'').trim()||personNameV154(c,mode)||String(c.role||'Kontakt')}
  function addressV154(c){const street=[c.street,[c.house,c.houseLetter].filter(Boolean).join('')].filter(Boolean).join(' ').trim();const city=[c.postal,c.city].filter(Boolean).join(' ').trim();return [street||(c.postbox?`Postfach ${c.postbox}`:''),city].filter(Boolean).join(', ')}
  function referenceV154(c){return c.fileNumber||c.orderNumber||c.processNumber||c.customerNumber||c.bgNumber||c.memberNumber||c.insuranceNumber||''}
  function uniqueV154(values){return [...new Set(values.map(v=>String(v||'').trim()).filter(Boolean))].sort(collatorV154.compare)}
  function optsV154(values,current,allLabel){return `<option value="">${esc(allLabel)}</option>${values.map(v=>`<option value="${escAttr(v)}" ${v===current?'selected':''}>${esc(v)}</option>`).join('')}`}
  function viewV154(){
    state.ui=state.ui||{};
    const d=state.ui.addressbookViewV154||{};
    return state.ui.addressbookViewV154={
      query:String(d.query||''),status:d.status||'active',city:String(d.city||''),role:String(d.role||''),institution:String(d.institution||''),kind:d.kind||'all',sortBy:d.sortBy||'name',direction:d.direction||'asc',nameOrder:d.nameOrder||'firstLast',missingEmail:String(d.missingEmail||''),quick:String(d.quick||''),tag:String(d.tag||''),group:String(d.group||'')
    };
  }
  function syncViewFromControlsV154(){
    const v=viewV154();
    const ids={quick:'amQuickFilter',tag:'amTagFilter',group:'amGroupFilter',query:'phase5AddressSearchV154',status:'phase5AddressStatusV154',city:'phase5AddressCityV154',role:'phase5AddressRoleV154',institution:'phase5AddressInstitutionV154',kind:'phase5AddressKindV154',sortBy:'phase5AddressSortV154',direction:'phase5AddressDirectionV154',nameOrder:'phase5AddressNameOrderV154'};
    for(const [k,id] of Object.entries(ids)){const el=document.getElementById(id);if(el)v[k]=el.value}const missing=document.getElementById('amMissingEmail');if(missing)v.missingEmail=missing.checked?'yes':'';
    try{saveState()}catch(_e){}
    return v;
  }
  function cardV154(c,v,readOnly){
    const wide=!!window.__abBueroWide;
    const active=norm(c.status)!=='beendet',key=contactKeyV154(c),person=personNameV154(c,v.nameOrder),institution=String(c.institution||'').trim(),title=titleV154(c,v.nameOrder),address=addressV154(c),ref=referenceV154(c);
    const personLine=institution&&person&&person!==institution?`<div class="addressbook-personline-v154">${esc(person)}</div>`:'';
    // readOnly (Fremdfall-Ansicht): keine Auswahl-Checkbox und keine Aktions-Buttons - die Buttons
    // (Bearbeiten/Uebernehmen/Kopieren/Mail/Fax) loesen den Kontakt per Key im EIGENEN Fall auf und
    // wuerden fuer Fremdfall-Kontakte ins Leere laufen; hier zaehlt nur die reine Ansicht der Daten.
    const selBox=`<label class="addressbook-select" title="Für vCard-Export auswählen" onclick="event.stopPropagation()"><input type="checkbox" onclick="event.stopPropagation()" onchange="window.__abCsvToggle('${escAttr(key)}',this.checked)" ${abCsvSelected.has(key)?'checked':''}></label>`;
    // Büroweite Ansicht: Herkunftsfall anzeigen; Bearbeiten lädt den jeweiligen Fall (sicher – kein
    // Schreiben über Fallgrenzen). Büro-eigene Kontakte werden direkt im Büro-Speicher bearbeitet.
    const caseTagText=wide?(c.__buero?'Büro-Kontakt':('Fall: '+String(c.__cases||'—'))):'';
    const caseTag=caseTagText?`<div class="addressbook-casetag">${esc(caseTagText)}</div>`:'';
    let actions;
    if(wide){
      /* Optionen der Büro-Ansichten (Nutzerfrage „wieso weniger als im Fall-Adressverzeichnis?"):
         - REIN LESENDE Aktionen (Daten/Fax kopieren) gibt es jetzt für ALLE Einträge – über die
           aggregierte Liste (__abWideCopy/-Fax), denn die Fall-Handler (phase5CopyContact & Co.)
           suchen per findContact nur im GEÖFFNETEN Fall und liefen für Fremdfall-Kontakte ins Leere.
         - BÜRO-Kontakte sind hier laut Ansichtstext direkt bearbeitbar → zusätzlich Beenden/
           Aktivieren + Löschen über die headless-APIs (__baUpdateBueroContact/__baDeleteBueroContact).
         - FALL-Kontakte sind seit 2026-07-17 (Nutzerentscheid) ebenfalls DIREKT bearbeitbar:
           „Bearbeiten" öffnet den einheitlichen Editor und speichert garantiert in den richtigen
           Fall (__abEditCaseContactV162 – offener Fall über den vollen Fall-Editor, fremder Fall
           über PUT /api/cases/:id/contacts bzw. caseRegistry). „Fall öffnen & bearbeiten" bleibt
           daneben für die volle Fall-Umgebung. NUR „Für aktuelles Dokument verwenden" bleibt der
           Fall-Ansicht vorbehalten: der Empfänger wird als SCHLÜSSEL-Verweis ins Fall-Adressbuch
           gespeichert und bei jedem Rendern/Export neu aufgelöst – ein Fremdfall-Schlüssel zerbräche
           dort still. */
      const editBtn=c.__caseId?`<button class="primary" onclick="window.__abEditCaseContactV162&&window.__abEditCaseContactV162('${escAttr(key)}')">Bearbeiten</button><button onclick="window.__abSwitchCase('${escAttr(c.__caseId)}')">Fall öffnen &amp; bearbeiten</button>`:(c.__buero?`<button class="primary" onclick="window.__baEditBuero&&window.__baEditBuero('${escAttr(c.id||'')}','ab')">Büro-Kontakt bearbeiten</button>`:'');
      const bueroBtns=c.__buero?`<button onclick="window.__abWideBueroStatus('${escAttr(c.id||'')}',${active?'false':'true'})" title="${active?'Kontakt deaktivieren – bleibt erhalten, wird nur ausgeblendet':'Kontakt wieder aktivieren'}">${active?'Beenden':'Aktivieren'}</button>`:'';
      const copyBtn=`<button onclick="window.__abWideCopy('${escAttr(key)}')">Daten kopieren</button>`;
      /* Echter <button> wie die Nachbarn (der frühere <a class="addressbook-linkbtn"> fiel optisch aus
         der Reihe) – und bei fehlender E-Mail AUSGEGRAUT statt ausgeblendet, einheitlich mit
         „Faxnummer kopieren" und den Fall-Ansichten (Nutzerwunsch: überall dasselbe Muster). */
      const mailBtn=`<button ${c.email?'':'disabled'} onclick="window.__abWideMailIntern('${escAttr(key)}')">E-Mail öffnen (Intern)</button><button ${c.email?'':'disabled'} onclick="window.__abWideMail('${escAttr(key)}')">E-Mail öffnen (extern)</button>`;
      const faxBtn=`<button class="${c.__caseId&&!c.__buero?'fax-wide':''}" ${c.fax?'':'disabled'} onclick="window.__abWideFax('${escAttr(key)}')">Faxnummer kopieren</button>`;
      const delBtn=c.__buero?`<button class="danger" onclick="window.__abWideBueroDelete('${escAttr(c.id||'')}')" title="Büro-Kontakt unwiderruflich löschen">Löschen</button>`:'';
      actions=`<div class="addressbook-actions ${c.__caseId&&!c.__buero?'case-actions':'buero-actions'}">${editBtn}${bueroBtns}${copyBtn}${mailBtn}${faxBtn}${delBtn}</div>`;
    }else{
      actions=readOnly?'':`<div class="addressbook-actions current-actions"><button class="primary" onclick="phase5ApplyContact('${escAttr(key)}')">Für aktuelles Dokument verwenden</button><button onclick="openAddressbookContactEditor('${escAttr(key)}')">Bearbeiten</button><button onclick="window.__abToggleStatusV154('${escAttr(key)}')" title="${active?'Kontakt deaktivieren – bleibt erhalten, wird nur ausgeblendet':'Kontakt wieder aktivieren'}">${active?'Beenden':'Aktivieren'}</button><button class="secondary-wide" onclick="phase5CopyContact('${escAttr(key)}')">Daten kopieren</button><button ${c.email?'':'disabled'} onclick="phase5MailContactIntern('${escAttr(key)}')">E-Mail öffnen (Intern)</button><button ${c.email?'':'disabled'} onclick="phase5MailContact('${escAttr(key)}')">E-Mail öffnen (extern)</button><button class="secondary-wide" ${c.fax?'':'disabled'} onclick="phase5FaxContact('${escAttr(key)}')">Faxnummer kopieren</button><button class="danger" onclick="window.__abDeleteContactV154('${escAttr(key)}')" title="Kontakt unwiderruflich löschen">Löschen</button></div>`;
    }
    // Anschrift als anklickbaren Karten-/Navi-Link (öffnet die in den Karten-Einstellungen gewählte
    // Ort-Link-Seite); Fallback auf reinen Text, falls der Helfer (noch) nicht geladen ist.
    const addressHTML=address?((typeof window.__mapAddressLinkHTML==='function')?window.__mapAddressLinkHTML(address):esc(address)):'';
    const summarySelect=(readOnly&&!wide)?'<span class="addressbook-summary-spacer"></span>':selBox;
    const summaryMeta=[caseTagText,c.role||'Keine Rolle angegeben',personLine?person:''].filter(Boolean).join(' · ');
    const summaryPhoneLink=(label,value)=>{
      const raw=String(value||'').trim();
      if(!raw)return '';
      const ziel=(raw.startsWith('+')?'+':'')+raw.replace(/[^0-9]/g,'');
      if(ziel.replace('+','').length<3)return `<span>${esc(label)}</span>`;
      return `<a class="addressbook-summary-link" href="tel:${escAttr(ziel)}" onclick="event.stopPropagation()" title="Über das System-Telefonprogramm anrufen">${esc(label)}</a>`;
    };
    const summaryMailLink=(value)=>{
      const raw=String(value||'').trim();
      if(!raw)return '';
      const label=(window.__mailAddressLinkMode&&window.__mailAddressLinkMode.label)?window.__mailAddressLinkMode.label():'E-Mail';
      const nm=person||institution||'';
      const subj=['Betreuungsangelegenheit',(typeof fullName==='function'?fullName():''),ref].filter(Boolean).join(' ');
      return `<a class="addressbook-summary-link" href="mailto:${escAttr(raw)}" onclick="event.preventDefault();event.stopPropagation();window.__openAddressEmail&&window.__openAddressEmail(${escAttr(JSON.stringify(raw))},${escAttr(JSON.stringify(nm))},${escAttr(JSON.stringify(subj))})" title="E-Mail öffnen (${escAttr(label)})">${esc(raw)}</a>`;
    };
    const summaryAddressLink=(value)=>{
      const raw=String(value||'').trim();
      if(!raw)return '';
      if(typeof window.__mapLinkUrl!=='function')return `<span>${esc(raw)}</span>`;
      const prov=(window.__mapLinkProvider&&window.__mapLinkProvider.label)?window.__mapLinkProvider.label():'Karten';
      return `<a class="addressbook-summary-link" href="${escAttr(window.__mapLinkUrl(raw))}" target="_blank" rel="noopener" onclick="event.stopPropagation()" title="Ort in ${escAttr(prov)} öffnen">${esc(raw)}</a>`;
    };
    const summaryPreviewParts=[
      address?summaryAddressLink(address):'',
      c.phone?summaryPhoneLink('Tel. '+c.phone,c.phone):'',
      c.mobile?summaryPhoneLink('Mobil '+c.mobile,c.mobile):'',
      c.email?summaryMailLink(c.email):'',
      ref?`<span>Ref. ${esc(ref)}</span>`:''
    ].filter(Boolean);
    const summaryPreviewHTML=summaryPreviewParts.length?summaryPreviewParts.join('<span class="addressbook-preview-sep">·</span>'):'<span>Keine Kontaktdaten hinterlegt</span>';
    const detailBlock=`<div>${caseTag}${personLine}<div class="addressbook-role-v154">${esc(c.role||'Keine Rolle angegeben')}</div><div class="addressbook-details">${address?`<div class="wide"><strong>Adresse:</strong> ${addressHTML}</div>`:''}${c.email?`<div><strong>E-Mail:</strong> ${(typeof window.__abMailLinkHTML==='function')?window.__abMailLinkHTML(c.email):esc(c.email)}</div>`:''}${c.phone?`<div><strong>Telefon:</strong> ${(typeof window.__abTelLinkHTML==='function')?window.__abTelLinkHTML(c.phone):esc(c.phone)}</div>`:''}${c.mobile?`<div><strong>Mobil:</strong> ${(typeof window.__abTelLinkHTML==='function')?window.__abTelLinkHTML(c.mobile):esc(c.mobile)}</div>`:''}${c.fax?`<div><strong>Fax:</strong> ${esc(c.fax)}</div>`:''}${ref?`<div class="wide"><strong>Referenz:</strong> ${esc(ref)}</div>`:''}</div></div>`;
    return `<details class="addressbook-card ${active?'':'ended'}" data-ab-letter="${abLetterOf(c,v)}"><summary class="addressbook-card-summary">${summarySelect}<div class="addressbook-summary-main"><div class="addressbook-summary-title"><span class="addressbook-card-title">${esc(title)}</span><span class="addressbook-badge">${active?'Aktiv':'Beendet'}</span></div><div class="addressbook-summary-meta">${esc(summaryMeta)}</div></div><div class="addressbook-summary-preview">${summaryPreviewHTML}</div><span class="addressbook-expand-chip">Details</span></summary><div class="addressbook-card-body ${actions?'':'view-only'}">${detailBlock}${actions||''}</div></details>`;
  }
  function sortValueV154(c,v){
    if(v.sortBy==='institution')return String(c.institution||personNameV154(c,v.nameOrder)||'');
    if(v.sortBy==='city')return String(c.city||'');
    if(v.sortBy==='role')return String(c.role||'');
    return personNameV154(c,v.nameOrder)||String(c.institution||c.role||'');
  }
  // A–Z-Schnellsprungleiste (Nutzerwunsch): Anfangsbuchstabe des Sortierwerts je Kontakt.
  function abLetterOf(c,v){let s=String(sortValueV154(c,v)||titleV154(c,v.nameOrder)||'').trim();if(!s)return '#';let ch=s.normalize('NFD').replace(/[̀-ͯ]/g,'').charAt(0).toUpperCase();return /[A-Z]/.test(ch)?ch:'#';}
  const AB_LETTERS=['#','A','B','C','D','E','F','G','H','I','J','K','L','M','N','O','P','Q','R','S','T','U','V','W','X','Y','Z'];
  window.__abJumpToLetter=function(L){if(window.__abModern?.active()){window.__abModern.jumpToLetter(L);return;}const list=document.getElementById('phase5AddressListV154');if(!list)return;const card=list.querySelector('.addressbook-card[data-ab-letter="'+L+'"]');if(!card)return;
    // Die A–Z-Leiste ist sticky (top:0) und würde die oberste Zeile der Zielgruppe überdecken.
    // scroll-margin-top = tatsächliche Leistenhöhe (inkl. evtl. Umbruch) + kleiner Abstand.
    const bar=document.getElementById('abLetterBar');const off=(bar?Math.ceil(bar.getBoundingClientRect().height):44)+10;card.style.scrollMarginTop=off+'px';
    // Buchstaben nahe dem Listenende (z. B. R/S/… bei langen Kontaktlisten) erreichen den Haltepunkt sonst nicht,
    // weil der maximale Scrollweg begrenzt ist – darüber bleiben frühere Karten stehen. Exakt so viel
    // Platz am Listenende ergänzen, dass die Zielgruppe bündig unter die Leiste scrollen kann. Frühere
    // Buchstaben (genug Inhalt darunter) brauchen nichts → need<=0, kein Zusatzabstand.
    const box=list.closest('.modal-box');
    if(box){const cardTop=card.getBoundingClientRect().top-box.getBoundingClientRect().top+box.scrollTop;const contentBelow=box.scrollHeight-cardTop;const need=Math.ceil(box.clientHeight-off-contentBelow);if(need>0){const curPad=parseInt(getComputedStyle(list).paddingBottom,10)||0;list.style.paddingBottom=(curPad+need)+'px';}}
    card.scrollIntoView({behavior:'smooth',block:'start'});};
  function abRenderLetterBar(present){const bar=document.getElementById('abLetterBar');if(!bar)return;
    // Leere Ergebnisliste: nichts zum Anspringen → Leiste ausblenden. Sonst wirkt ihr Schatten wie eine
    // Kartenkante und die Leermeldung erscheint darunter abgesetzt (Nutzerhinweis zum Spacing).
    if(!present||present.size===0){bar.style.display='none';bar.innerHTML='';return;}
    bar.style.display='';
    bar.innerHTML=AB_LETTERS.map(L=>present.has(L)?`<button type="button" class="ab-letter" onclick="window.__abJumpToLetter('${L}')">${L}</button>`:`<span class="ab-letter ab-letter-off">${L}</span>`).join('');}
  window.phase5RenderAddressbookV154=function(){
    const list=document.getElementById('phase5AddressListV154');
    if(!list){if(abMobileActive()&&document.querySelector('#modalBody .ab-mobile-view[data-mobile-screen=detail]'))window.showImportedAddressbook();return;}
    const v=syncViewFromControlsV154(),q=norm(v.query),all=contactsV154();
    let filtered=all.filter(c=>{
      const active=norm(c.status)!=='beendet';// leere/fehlende Status (z. B. importierte Kontakte) gelten als aktiv
      if(v.status==='active'&&!active)return false;if(v.status==='ended'&&active)return false;
      if(v.missingEmail==='yes'&&(c.email||(c.people||[]).some(p=>p.email)))return false;
      if(v.city&&String(c.city||'')!==v.city)return false;
      if(v.role&&String(c.role||'')!==v.role)return false;
      if(v.institution&&String(c.institution||'')!==v.institution)return false;
      if(v.kind==='institution'&&!String(c.institution||'').trim())return false;
      if(v.kind==='person'&&!personNameV154(c,v.nameOrder))return false;
      if(q){const hay=norm([c.status,c.role,c.institution,c.title,c.firstName,c.lastName,c.street,c.house,c.postal,c.city,c.email,c.phone,c.mobile,c.fax,c.customerNumber,c.processNumber,c.fileNumber,referenceV154(c),...(c.tags||[]),...(c.groups||[]),...(c.customFields||[]).flatMap(f=>[f.label,f.value]),...(c.addresses||[]).flatMap(a=>[a.label,a.street,a.postal,a.city,a.country]),...(c.contactWays||[]).flatMap(w=>[w.label,w.value]),...(c.people||[]).flatMap(p=>[p.name,p.department,p.role,p.email,p.phone,p.fax,...(p.contactWays||[]).flatMap(w=>[w.label,w.value])])].join(' '));if(!hay.includes(q))return false}
      return true;
    });
    filtered.sort((a,b)=>{
      const primary=collatorV154.compare(sortValueV154(a,v),sortValueV154(b,v));
      const tie=collatorV154.compare(titleV154(a,v.nameOrder),titleV154(b,v.nameOrder));
      return (v.direction==='desc'?-1:1)*(primary||tie);
    });
    if(window.__abModern?.active()){filtered=window.__abModern.extraFilter(filtered,v);window.__abModern.render(filtered,v);}
    else if(abMobileActive()&&abMobile.view?.root.isConnected)abMobileDrawRows(filtered,v);
    else list.innerHTML=filtered.length?filtered.map(c=>cardV154(c,v)).join(''):'<div class="addressbook-empty">Für die gewählten Such- und Filterkriterien wurden keine Adressen gefunden.</div>';
    const count=document.getElementById('phase5AddressCountV154');if(count)count.textContent=`${filtered.length} Treffer`;
    // Merkt sich die aktuell gefilterte Liste fuer "Alle auswaehlen" des CSV-Exports.
    abLastFilteredKeys=filtered.map(c=>contactKeyV154(c));
    abRenderLetterBar(new Set(filtered.map(c=>abLetterOf(c,v))));
    abCsvUpdateCount();
  };
  window.phase5AddressbookControlV154=function(){window.phase5RenderAddressbookV154()};
  // Filter zurücksetzen (wie in der Dokumentation): View-State auf Standard und Adressbuch neu rendern.
  window.__abResetFilters=function(){
    state.ui=state.ui||{};
    state.ui.addressbookViewV154={query:'',status:'active',city:'',role:'',institution:'',kind:'all',sortBy:'name',direction:'asc',nameOrder:'firstLast'};
    if(typeof saveState==='function')saveState();
    if(typeof window.showImportedAddressbook==='function')window.showImportedAddressbook();
  };
  window.__abToggleMobileFilters=function(button){
    const modal=document.getElementById('modal');if(!modal)return;
    const collapsed=modal.classList.toggle('addressbook-mobile-filters-collapsed');
    if(button){button.setAttribute('aria-expanded',String(!collapsed));const label=button.querySelector('[data-addressbook-filter-label]');if(label)label.textContent=collapsed?'Filter anzeigen':'Filter ausblenden';}
  };

  /* --- Fall-Umschalter (laedt den Fall zum Bearbeiten) ---
     Baut die Auswahl aus dem beim Login vorgeladenen Fall-Cache (window.__onlineCaseCache). Der aktuell
     geladene Fall ist vorausgewaehlt; ein anderer Fall wird per __onlineCaseSync.open wirklich geladen
     (voll bearbeitbar). Beim ersten Wechsel wird der Ursprungsfall gemerkt und beim Schliessen des
     Adressbuchs wiederhergestellt. Nur im Online-Modus. */
  function abForeignSwitcherHTML(){
    if(!window.__wieOnline())return ''; /* Demo: Cache+open() kommen aus der RAM-Registry */
    const cache=window.__onlineCaseCache;
    const activeId=window.__offenerFallId?window.__offenerFallId():(window.__activeServerCaseId||'');
    const scope=abScopeV154();
    const items=cache?[...cache.entries()].map(([id,e])=>({id,label:(e&&e.label)||'(ohne Bezeichnung)'})):[];
    items.sort((a,b)=>String(a.label).localeCompare(String(b.label),'de',{sensitivity:'base'}));
    // 3 Stufen (Nutzerwunsch): Alle Kontakte / Bürokontakte / Fallbezogene Kontakte → einzelne Fälle.
    const caseOpts=items.map(it=>`<option value="${escAttr(it.id)}" ${(scope==='case'&&it.id===activeId)?'selected':''}>${esc(it.label)}</option>`).join('');
    const opts=`<option value="__all" ${scope==='all'?'selected':''}>Alle Kontakte (büroweit)</option>`
      +`<option value="__buero" ${scope==='buero'?'selected':''}>Bürokontakte (fallunabhängig)</option>`
      +`<optgroup label="Fallbezogene Kontakte">${caseOpts||'<option disabled>Keine Fälle geladen</option>'}</optgroup>`;
    const note=abReturnCaseId?' <span class="ab-return-note">– beim Schließen zurück zum Ursprungsfall</span>':'';
    return `<div class="review-field ab-case-switcher"><label>Adressbuch anzeigen${note}</label><select id="abCaseSwitcherSel" class="mobile-case-picker-v171" onchange="window.__abSwitchCase(this.value)">${opts}</select></div>`;
  }
  // Vollstaendiges Laden des gewaehlten Falls (voll bearbeitbar). Ursprungsfall beim ERSTEN Wechsel
  // merken (abReturnCaseId) - beim Schliessen des Adressbuchs wird er wiederhergestellt.
  window.__abSwitchCase=async function(id){
    // Aggregierte Ansichten (alle Kontakte / nur Bürokontakte): kein Fall laden, nur umschalten.
    if(id==='__all'||id==='__buerowide'||id==='__buero'){window.__abScope=(id==='__buero')?'buero':'all';window.__abBueroWide=true;abCsvSelected.clear();await Promise.resolve(window.__baLoadServerBuero&&window.__baLoadServerBuero());window.showImportedAddressbook();return;}
    window.__abScope='case';const wasWide=!!window.__abBueroWide;window.__abBueroWide=false;
    const activeId=window.__offenerFallId?window.__offenerFallId():(window.__activeServerCaseId||'');
    if(!id||id===activeId){if(wasWide){abCsvSelected.clear();window.showImportedAddressbook();}return;}
    const selEl=document.getElementById('abCaseSwitcherSel');if(selEl)selEl.disabled=true;
    abSwitching=true; // verhindert, dass ein evtl. closeModal WAEHREND des Ladens die Wiederherstellung ausloest
    try{
      if(abReturnCaseId===null)abReturnCaseId=activeId; // Ursprungsfall festhalten
      if(window.__onlineCaseSync&&typeof window.__onlineCaseSync.open==='function'){
        await window.__onlineCaseSync.open(id);
        await new Promise(r=>setTimeout(r,140)); // State-/Render-Zyklus abwarten
      }
      window.showImportedAddressbook(); // Adressbuch des jetzt geladenen Falls erneut oeffnen
    }catch(_e){
      if(selEl)selEl.disabled=false;
      if(window.toast)toast('Der Fall konnte nicht geladen werden.');
    }finally{abSwitching=false;}
  };
  // Wiederherstellung des Ursprungsfalls beim Schliessen des Adressbuchs (Nutzerwunsch). Nur wenn NICHT
  // gerade umgeschaltet wird (waehrend __abSwitchCase kann __onlineCaseSync.open das Modal kurz schliessen).
  window.__abRestoreOriginCase=function(){
    if(abSwitching)return;
    const back=abReturnCaseId;abReturnCaseId=null;
    if(back&&back!==(window.__activeServerCaseId||'')&&window.__onlineCaseSync&&typeof window.__onlineCaseSync.open==='function'){
      window.__onlineCaseSync.open(back).catch(()=>{});
    }
  };
  // closeModal wrappen: schliesst der Nutzer das Adressbuch (oder irgendein Modal), wird der Ursprungsfall
  // wiederhergestellt, falls im Adressbuch ein Fall gewechselt wurde. No-Op, wenn kein Wechsel stattfand.
  (function(){const orig=window.closeModal;window.closeModal=function(){const r=orig?orig.apply(this,arguments):undefined;try{window.__abRestoreOriginCase&&window.__abRestoreOriginCase()}catch(_e){}return r;};})();

  /* --- CSV-Import/-Export (Nutzerwunsch): Einzel- oder Bulk-Export der per Checkbox
     AUSGEWAEHLTEN Kontakte (keine Auswahl = alle), Import ueber dieselben deutschen
     Spaltentitel wie der Excel-/CSV-Export (CONTACT_COLUMN_LABELS, csv-ods-export-script). --- */
  let abCsvSelected=new Set();
  let abLastFilteredKeys=[];
  function abCsvUpdateCount(){if(abMobileActive())abMobileUpdateCount();const el=document.getElementById('abCsvCount');if(el)el.textContent=String(abCsvSelected.size);const m=document.getElementById('abMergeCount');if(m)m.textContent=abCsvSelected.size?` (${abCsvSelected.size})`:''}
  window.__abCsvToggle=function(key,checked){
    if(checked)abCsvSelected.add(key);else abCsvSelected.delete(key);
    abCsvUpdateCount();
  };
  // "Alle auswaehlen" waehlt bewusst die aktuell GEFILTERTE Liste (abLastFilteredKeys, siehe
  // phase5RenderAddressbookV154) - so laesst sich z. B. nach Ort filtern und nur diese Kontakte
  // exportieren.
  window.__abCsvSelectAll=function(on){
    if(on)abLastFilteredKeys.forEach(k=>abCsvSelected.add(k));
    else abCsvSelected.clear();
    window.phase5RenderAddressbookV154();
    abCsvUpdateCount();
  };
  // Bulk-Statusaenderung (Nutzerwunsch): dieselbe Auswahl wie beim CSV-Export nutzen, um mehrere
  // Kontakte auf einmal auf "Aktiv" bzw. "Beendet" zu setzen. Die Auswahl-Schluessel basieren auf
  // contactKeyV154 (enthaelt u.a. den Status) - nach der Aenderung sind sie veraltet, daher wird die
  // Auswahl anschliessend geleert. _pendingWrite markiert die Zeilen fuer den Excel-Rueckschreib-Export;
  // im Online-Modus wird jeder geaenderte Kontakt zusaetzlich per PUT an den Server gespiegelt.
  window.__abBulkStatus=function(statusLabel){
    const targetKeys=new Set(abCsvSelected);
    if(!targetKeys.size){if(window.toast)toast('Bitte zuerst Kontakte auswählen.');return;}
    const list=(state.caseData&&state.caseData.contacts)||[];
    const online=window.__appMode==='online'&&window.__activeServerCaseId;
    let n=0;
    list.forEach(c=>{
      if(!targetKeys.has(contactKeyV154(c)))return;
      c.status=statusLabel;c._pendingWrite=true;n++;
      if(online&&c.id){
        const payload=JSON.stringify({data:(({id,...rest})=>rest)(c)});
        fetch(`/api/cases/${window.__activeServerCaseId}/contacts/${encodeURIComponent(c.id)}`,{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:payload}).catch(()=>{});
      }
    });
    abCsvSelected.clear();
    if(typeof saveState==='function')saveState();
    window.phase5RenderAddressbookV154();
    abCsvUpdateCount();
    if(window.toast)toast(`${n} Kontakt(e) auf „${statusLabel}“ gesetzt.`);
  };
  // Status eines EINZELNEN Kontakts umschalten (Nutzerwunsch: „beenden" = inaktiv, nicht löschen).
  // Beendete Kontakte verschwinden aus der Standardansicht (nur Aktive), bleiben aber erhalten.
  window.__abToggleStatusV154=function(key){
    const list=(state.caseData&&state.caseData.contacts)||[];
    const c=list.find(x=>contactKeyV154(x)===key);if(!c)return;
    const wasActive=norm(c.status)==='aktiv';
    c.status=wasActive?'Beendet':'Aktiv';c._pendingWrite=true;
    if(window.__appMode==='online'&&window.__activeServerCaseId&&c.id){
      const payload=JSON.stringify({data:(({id,...rest})=>rest)(c)});
      fetch(`/api/cases/${window.__activeServerCaseId}/contacts/${encodeURIComponent(c.id)}`,{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:payload}).catch(()=>{});
    }
    if(typeof saveState==='function')saveState();
    window.phase5RenderAddressbookV154&&window.phase5RenderAddressbookV154();
    if(window.toast)toast(wasActive?'Kontakt auf „Beendet" gesetzt (aus Standardansicht ausgeblendet).':'Kontakt reaktiviert.');
  };
  // Einen falsch angelegten Kontakt UNWIDERRUFLICH löschen (Nutzerwunsch: normal wird „beendet", aber
  // Fehleinträge sollen entfernbar sein). Lokal aus state.caseData.contacts, online zusätzlich per
  // DELETE /api/cases/:id/contacts/:id (Realtime-Broadcast entfernt ihn bei allen Mitbetrachtern).
  window.__abDeleteContactV154=function(key){
    const list=(state.caseData&&state.caseData.contacts)||[];
    const idx=list.findIndex(c=>contactKeyV154(c)===key);if(idx<0){if(window.toast)toast('Kontakt nicht gefunden.');return;}
    const c=list[idx],nm=[c.firstName,c.lastName].filter(Boolean).join(' ')||c.institution||'diesen Kontakt';
    if(!confirm(`Kontakt „${nm}" wirklich UNWIDERRUFLICH löschen?\n\nZum bloßen Deaktivieren stattdessen „Beenden" verwenden – dann bleibt der Kontakt erhalten und wird nur ausgeblendet.`))return;
    if(window.__appMode==='online'&&window.__activeServerCaseId&&c.id){
      fetch(`/api/cases/${window.__activeServerCaseId}/contacts/${encodeURIComponent(c.id)}`,{method:'DELETE',credentials:'same-origin'}).catch(()=>{});
    }
    list.splice(idx,1);
    try{abCsvSelected.delete(key)}catch(_e){}
    try{if(typeof deriveCaseData==='function')deriveCaseData()}catch(_e){}
    if(typeof saveState==='function')saveState();
    window.phase5RenderAddressbookV154&&window.phase5RenderAddressbookV154();
    try{if(typeof abCsvUpdateCount==='function')abCsvUpdateCount()}catch(_e){}
    if(window.toast)toast('Kontakt gelöscht.');
  };
  // ===== Kontakte zusammenführen + Duplikatefinder (Nutzerwunsch: im HAUPT-Adressbuch, in der
  // schmalen Auswahl-Leiste – nicht im büroweiten Unter-Adressbuch). Arbeitet direkt auf
  // state.caseData.contacts; im Online-Modus führt der Server den vollständigen Vorgang atomar
  // aus und verwahrt die Originaldaten zum späteren Trennen. Jeder Kontakt hat eine stabile id. =====
  function abEnsureId(c){if(c&&!c.id){try{c.id=crypto.randomUUID?crypto.randomUUID():'c-'+Date.now()+'-'+Math.random().toString(16).slice(2)}catch(_e){c.id='c-'+Date.now()+'-'+Math.random().toString(16).slice(2)}}return c&&c.id}
  window.__abEnsureContactIds=function(){let n=0;(state.caseData?.contacts||[]).forEach(c=>{if(c&&!c.id){abEnsureId(c);c._pendingWrite=true;n++}});return n};
  function abNorm(s){return String(s==null?'':s).toLowerCase().replace(/[^a-z0-9äöüß]+/gi,'').trim()}
  function abFillScore(c){let n=0;['institution','firstName','lastName','role','email','phone','mobile','street','city','postal','fileNumber','iban'].forEach(k=>{if(String(c[k]||'').trim())n++});return n}
  function abEmptyVal(v){return v==null||v===''||(Array.isArray(v)&&v.length===0)}
  function abContactLabel(c){return [c.institution,[c.title,c.firstName,c.lastName].filter(Boolean).join(' ')].filter(Boolean).join(' – ')||c.role||c.email||'Kontakt'}
  // Konservative Duplikaterkennung: NIE nur anhand der E-Mail (Behörden/Firmen teilen sich oft eine
  // zentrale Adresse wie stadtverwaltung@stadt.de – das darf keine Zusammenführung auslösen!). Es muss
  // immer der Name (Person) bzw. der Institutionsname übereinstimmen UND ein bestätigendes Merkmal
  // (E-Mail, PLZ, Ort, Straße). So gelten z. B. „Stadt Frankenthal – Betreuungsbehörde" und
  // „Stadt Frankenthal – Einrichtungsträger" trotz gleicher E-Mail NICHT als Doppelte.
  function abDupSignatures(c){
    const sig=[];const ln=abNorm(c.lastName),fn=abNorm(c.firstName),inst=abNorm(c.institution),email=abNorm(c.email),city=abNorm(c.city),postal=abNorm(c.postal),street=abNorm(c.street);
    if(ln){
      if(email)sig.push('pe:'+fn+'#'+ln+'#'+email);
      if(inst)sig.push('pi:'+fn+'#'+ln+'#'+inst);
      if(postal)sig.push('pp:'+fn+'#'+ln+'#'+postal);
      if(street)sig.push('ps:'+fn+'#'+ln+'#'+street);
      if(!email&&!inst&&!postal&&!street)sig.push('pn:'+fn+'#'+ln);
    }else if(inst){
      if(email)sig.push('ie:'+inst+'#'+email);
      if(postal)sig.push('ip:'+inst+'#'+postal);
      if(city)sig.push('ic:'+inst+'#'+city);
      if(street)sig.push('is:'+inst+'#'+street);
      if(!email&&!postal&&!city&&!street)sig.push('in:'+inst);
    }
    return sig;
  }
  function abGroupDuplicates(list){
    const byS=new Map();
    list.forEach(c=>{if(c&&!c.__merged)abDupSignatures(c).forEach(s=>{if(!byS.has(s))byS.set(s,[]);byS.get(s).push(c)})});
    const groups=[];
    byS.forEach(arr=>{
      const uniqArr=[...new Set(arr)];if(uniqArr.length<2)return;
      const matches=groups.filter(gr=>gr.some(m=>uniqArr.includes(m)));
      if(matches.length){const g=matches[0];for(const m of [...uniqArr,...matches.slice(1).flat()])if(!g.includes(m))g.push(m);for(const other of matches.slice(1))groups.splice(groups.indexOf(other),1)}else groups.push(uniqArr);
    });
    return groups.filter(g=>g.length>=2);
  }
  const AB_SYS_KEYS=new Set(['id','_row','_pendingWrite','key','__merged','__mergedInto']);
  function abCloneData(c){const o={};Object.keys(c||{}).forEach(k=>{if(!AB_SYS_KEYS.has(k))o[k]=c[k];});return o;}
  // UMKEHRBARES Zusammenführen: der/die Doppelte wird aus contacts entfernt (bleibt überall sauber –
  // keine Phantom-Duplikate), aber Volldaten + „Vorher-Stand" des Überlebenden werden in
  // state.caseData.contactMerges ausgelagert. __abUnmergeContacts stellt daraus alles wieder her.
  function abMergeGroup(group){
    const survivor=group.slice().sort((a,b)=>((b.centralContactId?1:0)-(a.centralContactId?1:0))||((b.id?1:0)-(a.id?1:0))||(abFillScore(b)-abFillScore(a)))[0];
    abEnsureId(survivor);
    const survivorBefore=abCloneData(survivor);
    const others=group.filter(c=>c!==survivor);
    const removedSnap=others.map(o=>{const x=Object.assign({},o);delete x.__merged;delete x.__mergedInto;return x;});
    others.forEach(o=>{
      Object.keys(o).forEach(k=>{
        if(AB_SYS_KEYS.has(k))return;
        if(abEmptyVal(survivor[k])&&!abEmptyVal(o[k]))survivor[k]=o[k];
      });
      if(abNorm(o.status)==='aktiv')survivor.status='Aktiv';
      if(Array.isArray(o.caseRefs)&&o.caseRefs.length)survivor.caseRefs=[...new Set([...(survivor.caseRefs||[]),...o.caseRefs])];
      const on=String(o.notes||'').trim(),sn=String(survivor.notes||'').trim();
      if(on&&on!==sn)survivor.notes=sn?sn+' | '+on:on;
    });
    survivor._pendingWrite=true;
    state.caseData.contactMerges=Array.isArray(state.caseData.contactMerges)?state.caseData.contactMerges:[];
    state.caseData.contactMerges.push({
      id:'cm'+Date.now().toString(36)+Math.random().toString(36).slice(2,6),
      at:new Date().toISOString(),
      survivorId:survivor.id||'',
      survivorKey:contactKeyV154(survivor),
      survivorLabel:abContactLabel(survivor),
      survivorBefore,
      removed:removedSnap
    });
    const list=state.caseData.contacts;
    others.forEach(o=>{
      o.__merged=true;o.__mergedInto=survivor.id||contactKeyV154(survivor);
      const i=list.indexOf(o);if(i>=0)list.splice(i,1);
    });
    return survivor;
  }
  // „Trennen": einen Zusammenführungs-Datensatz vollständig rückgängig machen (lokal + Server).
  window.__abUnmergeContacts=async function(recordId,afterRender){
    const merges=Array.isArray(state.caseData.contactMerges)?state.caseData.contactMerges:[];
    const rec=merges.find(m=>m.id===recordId);if(!rec)return;
    const online=window.__appMode==='online'&&window.__activeServerCaseId,caseId=window.__activeServerCaseId;
    if(online){try{await window.__abModernUnmerge(rec,caseId);if(typeof afterRender==='function')afterRender();toast('Zusammenführung vollständig getrennt.');}catch(e){toast(e.message+' Die Zusammenführung bleibt erhalten.')}return;}
    const list=(state.caseData.contacts||[]).map(c=>({...c}));
    const survivor=list.find(c=>c&&((rec.survivorId&&c.id===rec.survivorId)||contactKeyV154(c)===rec.survivorKey));
    const restored=[];
    if(survivor&&rec.survivorBefore){const old={...survivor};Object.keys(survivor).forEach(k=>{if(!AB_SYS_KEYS.has(k))survivor[k]=Array.isArray(old[k])?[]:''});Object.assign(survivor,rec.survivorBefore);survivor._pendingWrite=true;restored.push(survivor)}
    for(const r of rec.removed||[]){const c={...r};delete c.__merged;delete c.__mergedInto;const found=list.find(x=>c.id&&x.id===c.id);if(found)Object.assign(found,c);else list.push(c);restored.push(c)}
    try{
      state.caseData.contacts=list;state.caseData.contactMerges=merges.filter(m=>m.id!==recordId);saveState();if(typeof afterRender==='function')afterRender();toast('Zusammenführung getrennt: '+(rec.removed||[]).length+' Kontakt(e) wiederhergestellt.');
    }catch(e){toast(e.message+' Die Zusammenführung bleibt zur erneuten Wiederherstellung erhalten.')}
  };
  // „Zusammenführen" ist GRUPPEN-BEWUSST: Die Auswahl wird nach Duplikat-Signatur partitioniert, damit
  // NIE verschiedene reale Kontakte über Gruppengrenzen hinweg zu einem verschmolzen werden. Erkennt die
  // Auswahl keine automatischen Doppelten (manuelle Auswahl), wird sie als EINE Gruppe behandelt
  // (Nutzerabsicht: „diese ausgewählten sind derselbe Kontakt"). Vor jeder Änderung ein klarer Dialog.
  function abMergePlan(chosen){
    const groups=abGroupDuplicates(chosen);
    if(!groups.length)return {plan:[chosen],singletons:[]};
    const grouped=new Set();groups.forEach(g=>g.forEach(c=>grouped.add(c)));
    return {plan:groups,singletons:chosen.filter(c=>!grouped.has(c))};
  }
  window.__abMergeSelected=async function(){
    if(window.__abMergeBusy)return;
    const keys=new Set(abCsvSelected);
    const list=(state.caseData?.contacts)||[];
    const chosen=list.filter(c=>c&&!c.__merged&&keys.has(contactKeyV154(c)));
    if(chosen.length<2){if(window.toast)toast('Bitte mindestens zwei Kontakte auswählen, die zusammengeführt werden sollen.');return}
    const {plan,singletons}=abMergePlan(chosen);
    const removeCount=plan.reduce((n,g)=>n+g.length-1,0);
    if(!removeCount){if(window.toast)toast('Aus der Auswahl ergeben sich keine Zusammenführungen.');return}
    const survivorLabels=plan.filter(g=>g.length>1).map(g=>{const s=g.slice().sort((a,b)=>((b.id?1:0)-(a.id?1:0))||(abFillScore(b)-abFillScore(a)))[0];return `• „${abContactLabel(s)}" (${g.length} → 1)`;});
    const msg=`Folgende Kontakte werden zusammengeführt (leere Felder werden ergänzt):\n\n${survivorLabels.join('\n')}\n\nDabei werden ${removeCount} Doppelkontakt(e) entfernt.`+(singletons.length?`\n\n${singletons.length} ausgewählte(r) Kontakt(e) sind KEINE erkannten Doppelten und bleiben unverändert.`:'')+`\n\nFortfahren?`;
    if(!confirm(msg))return;
    const online=window.__appMode==='online'&&window.__activeServerCaseId;
    if(plan.some(g=>new Set(g.map(c=>c.centralContactId).filter(Boolean)).size>1)){toast('Diese Kontakte haben unterschiedliche zentrale Zuordnungen. Bitte die Zuordnungen vor dem Zusammenführen im Adressbuch lösen.');return}
    try{if(online)await window.__abModernMerge(plan.filter(g=>g.length>1),window.__activeServerCaseId);else plan.forEach(g=>{if(g.length>1)abMergeGroup(g)});}catch(e){toast(e.message+' Die Auswahl bleibt erhalten.');return}
    abCsvSelected.clear();
    if(typeof saveState==='function')saveState();
    window.phase5RenderAddressbookV154();abCsvUpdateCount();
    if(window.toast)toast(`${plan.filter(g=>g.length>1).length} Zusammenführung(en) durchgeführt, ${removeCount} Doppelkontakt(e) entfernt.`);
  };
  // „Doppelte finden" ist bewusst NUR MARKIEREN (keine automatische, unkontrollierte Zusammenführung):
  // markiert die wahrscheinlichen Doppelten, danach prüft der Nutzer und klickt „Zusammenführen"
  // (führt dank Gruppen-Logik jede Gruppe einzeln zusammen).
  window.__abFindDuplicates=function(){
    const list=(state.caseData?.contacts||[]).filter(c=>c&&!c.__merged);
    const groups=abGroupDuplicates(list);
    if(!groups.length){abCsvSelected.clear();window.phase5RenderAddressbookV154();abCsvUpdateCount();if(window.toast)toast('Keine wahrscheinlichen Doppelkontakte gefunden.');return}
    const total=groups.reduce((n,g)=>n+g.length,0);
    abCsvSelected.clear();
    groups.forEach(g=>g.forEach(c=>abCsvSelected.add(contactKeyV154(c))));
    window.phase5RenderAddressbookV154();abCsvUpdateCount();
    if(window.toast)toast(`${total} mögliche Doppelkontakte in ${groups.length} Gruppe(n) markiert. Bitte prüfen und „Zusammenführen“ klicken – jede Gruppe wird einzeln zusammengeführt.`);
  };
  // ===== Einheitliches Untermenü „Duplikate & Kontakte zusammenführen" – FALL-Modus. Umschalter zu
  // „Büroweit" (openBueroAddressModal). Gleiche Karten-Optik (ba-*) wie das büroweite Fenster; nutzt die
  // umkehrbare Merge-Engine (abMergeGroup/__abUnmergeContacts). Ersetzt die alten Inline-Merge-Buttons. =
  let abcmQuery='',abcmStatus='all';
  function abcmContacts(){return (state.caseData?.contacts||[]).filter(c=>c&&!c.__merged);}
  function abcmVisible(){
    const q=abNorm(abcmQuery);
    return abcmContacts().filter(c=>{
      const st=String(c.status||'').toLowerCase();const active=st==='aktiv'||st==='';
      if(abcmStatus==='active'&&!active)return false;
      if(abcmStatus==='ended'&&active)return false;
      if(q){const hay=abNorm([abContactLabel(c),c.role,c.institution,c.email,c.phone,c.mobile,c.city,c.street,c.fileNumber].filter(Boolean).join(' '));if(!hay.includes(q))return false;}
      return true;
    });
  }
  function abcmSub(c){
    const street=[c.street,[c.house,c.houseLetter].filter(Boolean).join('')].filter(Boolean).join(' ').trim()||(c.postbox?('Postfach '+c.postbox):'');
    const addr=[street,[c.postal,c.city].filter(Boolean).join(' ')].filter(Boolean).join(', ');
    return [c.role,addr,c.email,c.phone||c.mobile].filter(Boolean).join(' · ');
  }
  function abcmCard(c){
    const key=contactKeyV154(c);const st=String(c.status||'').toLowerCase();const active=st==='aktiv'||st==='';
    return `<div class="ba-card"><input type="checkbox" ${abCsvSelected.has(key)?'checked':''} onchange="window.__abcmToggle('${escAttr(key)}',this.checked)"><div class="ba-main"><span class="ba-name">${esc(abContactLabel(c))}${active?'':' <span style="font-weight:500;color:#8a6a5c;font-size:11px">(beendet)</span>'}</span> <span class="ba-sub">${esc(abcmSub(c))}</span></div><div class="ba-cardact"></div></div>`;
  }
  function abcmMergedHTML(){
    const merges=Array.isArray(state.caseData.contactMerges)?state.caseData.contactMerges:[];
    if(!merges.length)return '';
    const rows=merges.map(m=>{
      const names=(m.removed||[]).map(r=>abContactLabel(r)).filter(Boolean).join(', ');
      return `<div class="ba-card ba-merged"><div class="ba-main"><span class="ba-name">${esc(m.survivorLabel||'Kontakt')} <span style="color:#6a3fa0;font-size:11px">· ${(m.removed||[]).length} zusammengeführt</span></span> <span class="ba-sub">Enthält jetzt auch: ${esc(names||'—')}</span></div><div class="ba-cardact"><button class="ba-mini" title="Zusammenführung aufheben – Kontakte werden vollständig wiederhergestellt" onclick="window.__abcmUnmerge('${escAttr(m.id)}')">Trennen</button></div></div>`;
    }).join('');
    return `<div class="abcm-merged"><h5 style="margin:14px 0 6px;color:#6a3fa0;font-size:12.5px">Zusammengeführt (${merges.length}) – jederzeit umkehrbar</h5>${rows}</div>`;
  }
  // Nur Liste + Merge-Sektion + Zähler neu rendern (Such-/Status-Feld behält Fokus).
  function abcmRenderList(){
    const listEl=document.getElementById('abcmList');if(!listEl)return;
    const vis=abcmVisible();
    listEl.innerHTML=vis.length?vis.map(abcmCard).join(''):'<div style="color:#6a7c8b;padding:12px;text-align:center">Für die aktuelle Suche wurden keine Kontakte gefunden.</div>';
    const mergedEl=document.getElementById('abcmMerged');if(mergedEl)mergedEl.innerHTML=abcmMergedHTML();
    const cnt=document.getElementById('abcmSelCount');
    if(cnt){const total=abcmContacts().length;const sel=abcmContacts().filter(c=>abCsvSelected.has(contactKeyV154(c))).length;cnt.textContent=`${vis.length} von ${total} Kontakten · ${sel} ausgewählt`;}
  }
  window.openContactMergeCase=function(){
    window.__abBueroWide=false;
    window.__baBack=function(){window.showImportedAddressbook&&window.showImportedAddressbook();}; // „Schließen" führt zurück ins Adressbuch
    abcmQuery='';abcmStatus='all';
    document.getElementById('modalTitle').textContent='Duplikate & Kontakte zusammenführen';
    const caseLabel=(typeof fullName==='function'&&fullName())||'';
    document.getElementById('modalBody').innerHTML=`<div class="ba-view">
      <div class="ab-scope-row"><span class="ab-scope-lbl">Ansicht:</span><button type="button" class="ab-scope-btn active">Aktueller Fall${caseLabel?' ('+esc(caseLabel)+')':''}</button><button type="button" class="ab-scope-btn" onclick="window.openBueroAddressModal&&window.openBueroAddressModal()">Alle Kontakte / büroweit</button></div>
      <div class="ba-hint">Doppelte Kontakte dieses Falls finden und zusammenführen. „Doppelte finden" markiert wahrscheinliche Doppelte; „Ausgewählte zusammenführen" fasst sie zu einem zusammen (leere Felder werden ergänzt). Jede Zusammenführung ist über „Trennen" vollständig umkehrbar – es gehen keine Daten verloren.</div>
      <div class="ba-toolbar"><input id="abcmSearch" type="search" placeholder="Suche: Name, Institution, Ort, Rolle …" oninput="window.__abcmSearch(this.value)" style="flex:1;min-width:200px"><label>Status <select id="abcmStatusSel" onchange="window.__abcmStatus(this.value)"><option value="all">alle</option><option value="active">nur aktive</option><option value="ended">nur beendete</option></select></label></div>
      <div class="ba-actions">
        <button class="ba-btn" onclick="window.__abcmSelectAll(true)">Alle auswählen</button>
        <button class="ba-btn" onclick="window.__abcmSelectAll(false)">Keine</button>
        <button class="ba-btn primary" onclick="window.__abcmMerge()">Ausgewählte zusammenführen</button>
        <button class="ba-btn" onclick="window.__abcmFindDup()">Doppelte finden</button>
        <span class="ba-count" id="abcmSelCount"></span>
      </div>
      <div id="abcmList" class="ba-list"></div>
      <div id="abcmMerged"></div>
    </div>`;
    document.getElementById('modal').classList.remove('hidden');
    abcmRenderList();
    if(window.__appMode==='online'){const caseId=window.__activeServerCaseId;window.__abLoadModernMerges(caseId).then(()=>{if(window.__activeServerCaseId===caseId)abcmRenderList()}).catch(e=>toast(e.message));}
  };
  window.__abcmSearch=function(v){abcmQuery=v||'';abcmRenderList();};
  window.__abcmStatus=function(v){abcmStatus=v||'all';abcmRenderList();};
  window.__abcmToggle=function(key,checked){if(checked)abCsvSelected.add(key);else abCsvSelected.delete(key);abcmRenderList();};
  window.__abcmSelectAll=function(on){const vis=abcmVisible();if(on)vis.forEach(c=>abCsvSelected.add(contactKeyV154(c)));else abCsvSelected.clear();abcmRenderList();};
  window.__abcmFindDup=function(){
    const groups=abGroupDuplicates(abcmContacts());
    abCsvSelected.clear();
    if(!groups.length){abcmRenderList();if(window.toast)toast('Keine wahrscheinlichen Doppelkontakte gefunden.');return;}
    groups.forEach(g=>g.forEach(c=>abCsvSelected.add(contactKeyV154(c))));
    const total=groups.reduce((n,g)=>n+g.length,0);
    abcmRenderList();
    if(window.toast)toast(`${total} mögliche Doppelkontakte in ${groups.length} Gruppe(n) markiert. Bitte prüfen und „Ausgewählte zusammenführen" klicken.`);
  };
  window.__abcmMerge=async function(){
    if(window.__abMergeBusy)return;
    const keys=new Set(abCsvSelected);const list=abcmContacts();
    const chosen=list.filter(c=>keys.has(contactKeyV154(c)));
    if(chosen.length<2){if(window.toast)toast('Bitte mindestens zwei Kontakte auswählen, die zusammengeführt werden sollen.');return;}
    const {plan,singletons}=abMergePlan(chosen);
    const removeCount=plan.reduce((n,g)=>n+g.length-1,0);
    if(!removeCount){if(window.toast)toast('Aus der Auswahl ergeben sich keine Zusammenführungen.');return;}
    const survivorLabels=plan.filter(g=>g.length>1).map(g=>{const s=g.slice().sort((a,b)=>((b.id?1:0)-(a.id?1:0))||(abFillScore(b)-abFillScore(a)))[0];return `• „${abContactLabel(s)}" (${g.length} → 1)`;});
    const msg=`Folgende Kontakte werden zusammengeführt (leere Felder werden ergänzt – umkehrbar über „Trennen"):\n\n${survivorLabels.join('\n')}\n\nDabei werden ${removeCount} Doppelkontakt(e) ausgelagert (nicht gelöscht).`+(singletons.length?`\n\n${singletons.length} ausgewählte(r) Kontakt(e) sind KEINE erkannten Doppelten und bleiben unverändert.`:'')+`\n\nFortfahren?`;
    if(!confirm(msg))return;
    const online=window.__appMode==='online'&&window.__activeServerCaseId;
    if(plan.some(g=>new Set(g.map(c=>c.centralContactId).filter(Boolean)).size>1)){toast('Diese Kontakte haben unterschiedliche zentrale Zuordnungen. Bitte die Zuordnungen vor dem Zusammenführen im Adressbuch lösen.');return}
    try{if(online)await window.__abModernMerge(plan.filter(g=>g.length>1),window.__activeServerCaseId);else plan.forEach(g=>{if(g.length>1)abMergeGroup(g)});}catch(e){toast(e.message+' Die Auswahl bleibt erhalten.');return}
    abCsvSelected.clear();
    if(typeof saveState==='function')saveState();
    abcmRenderList();
    if(window.toast)toast(`${plan.filter(g=>g.length>1).length} Zusammenführung(en) durchgeführt, ${removeCount} Doppelkontakt(e) ausgelagert (über „Trennen" wiederherstellbar).`);
  };
  window.__abcmUnmerge=function(id){window.__abUnmergeContacts&&window.__abUnmergeContacts(id,abcmRenderList);};
  // vCard-Export/-Import (Nutzerwunsch: statt CSV → vCard). Kontakt ↔ VCARD 3.0.
  function __abContactToVcard(c){return window.__abVcardCodec.stringify(c)}
  function __abParseVcards(text){return window.__abVcardCodec.parse(text)}
  window.__abVcfExport=function(){
    const all=contactsV154();
    const useSelection=abCsvSelected.size>0;
    const chosen=useSelection?all.filter(c=>abCsvSelected.has(contactKeyV154(c))):all;
    if(!chosen.length){toast('Keine Kontakte zum Exportieren vorhanden.');return}
    const stamp=new Date().toISOString().slice(0,10);
    let fname=`Adressbuch_${useSelection?'Auswahl_':''}${stamp}.vcf`;
    try{if(typeof window.__fnTplName==='function'){const n=window.__fnTplName('adressbuchVcf',{REST:useSelection?'Auswahl':''});if(n)fname=(n+'.vcf').replace(/\s+/g,'_').replace(/__+/g,'_').replace(/_+(\.vcf)$/,'$1');}}catch(_e){}
    downloadText(fname,chosen.map(__abContactToVcard).join('\r\n')+'\r\n','text/vcard');
    toast(useSelection?`${chosen.length} ausgewählte(r) Kontakt(e) als vCard exportiert.`:`Alle ${chosen.length} Kontakte als vCard exportiert.`);
  };
  /* target 'buero' (Nutzerfund: der Knopf fehlte in den Büro-Ansichten): Import in die BÜRO-Kontakte
     statt in den Fall – die büroweite Ansicht darf nicht über Fallgrenzen schreiben, und der Fall-
     Zweig unten schriebe in den zufällig geöffneten Fall. __baImportBueroContacts bringt die
     Dubletten-Prüfung (added/skipped) und beide Modi (online Server / lokal baStore) bereits mit. */
  window.__abVcfImport=function(input,target){
    const file=input.files&&input.files[0];input.value='';if(!file)return;
    const reader=new FileReader();
    reader.onload=async()=>{
      try{
        const recs=__abParseVcards(String(reader.result||''));
        if(!recs.length){toast('Keine Kontakte in der vCard-Datei gefunden.');return}
        for(const rec of recs){window.__abValidateImport?.(rec);if(!rec._category){const cat=ADDRESSBOOK_CATEGORIES.find(c2=>c2.rolle.some(role=>norm(role)===norm(rec.role)));if(cat)rec._category=cat.id;}}
        if(window.__appMode==='online'){
          const scope=target==='buero'?'office':'case',caseId=scope==='case'?String(window.__activeServerCaseId||''):'';
          if(scope==='case'&&!caseId)throw Error('Bitte zuerst den Zielfall auswählen.');
          const response=await fetch('/api/addressbook/import-vcards',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({scope,caseId,records:recs})});
          const result=await response.json();if(!response.ok)throw Error(result.error||'vCard-Import konnte nicht gespeichert werden.');
          if(scope==='case'&&caseId===String(window.__activeServerCaseId||'')){state.caseData.contacts=result.contacts.map(r=>({...r.data,id:r.id}));try{deriveCaseData();saveState()}catch(_e){}}
          else if(scope==='office')await window.__baBueroContacts?.();
          window.showImportedAddressbook();toast(`${result.added} Kontakt(e) aus vCard importiert${result.skipped?`, ${result.skipped} Duplikat(e) übersprungen`:''}.${result.warnings?.length?' '+result.warnings.join(' '):''}`);return;
        }
        if(target==='buero'){
          if(typeof window.__baImportBueroContacts!=='function'){toast('Büroweites Adressbuch nicht verfügbar.');return}
          const r=await window.__baImportBueroContacts(recs);
          window.showImportedAddressbook();
          toast(`${(r&&r.added)||0} Büro-Kontakt(e) aus vCard importiert${r&&r.skipped?`, ${r.skipped} Duplikat(e) übersprungen`:''}.`);
          return;
        }
        const list=state.caseData.contacts=state.caseData.contacts||[];
        const existingKeys=new Set(list.map(c=>contactKeyV154(c)));
        let imported=0,skipped=0,unplaced=0;
        for(const rec of recs){
          if(!rec.status)rec.status='Aktiv';
          // Kategorie per Rolle erraten + freie Excel-Zielzeile (wie beim bisherigen Import).
          const cat=ADDRESSBOOK_CATEGORIES.find(c2=>c2.rolle.some(role=>norm(role)===norm(rec.role)));
          const row=cat&&typeof window.__abFirstFreeRowInCategory==='function'?window.__abFirstFreeRowInCategory(cat):null;
          rec._category=rec._category||(cat&&row?cat.id:'');
          rec._row=cat&&row?row:null;
          if(!rec._row)unplaced++;
          delete rec._vcardSourceId;rec._pendingWrite=true;
          rec.key=contactKeyV154(rec);
          if(existingKeys.has(rec.key)){skipped++;continue}
          if(window.__appMode==='online'&&window.__activeServerCaseId){const response=await fetch('/api/cases/'+encodeURIComponent(window.__activeServerCaseId)+'/contacts',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({data:rec})});if(!response.ok)throw new Error('Import nach '+imported+' Kontakt(en) angehalten: Server nicht erreichbar. Bitte die Datei erneut auswählen; bereits importierte Kontakte werden übersprungen.');const saved=await response.json();rec.id=saved.id;}
          existingKeys.add(rec.key);list.push(rec);imported++;
        }
        if(imported){try{deriveCaseData()}catch(_e){}try{saveState()}catch(_e){}try{phase5UpdateAddressButtons()}catch(_e){}}
        window.showImportedAddressbook();
        toast(`${imported} Kontakt(e) aus vCard importiert${skipped?`, ${skipped} Duplikat(e) übersprungen`:''}${unplaced?` (${unplaced} ohne erkannte Kategorie – bitte im Editor zuordnen)`:''}.`);
      }catch(_e){window.showImportedAddressbook();toast(_e.message||'vCard-Datei konnte nicht gelesen werden.')}
    };
    reader.readAsText(file,'utf-8');
  };

  /* ===== Adressbuch: mobile Liste, Kontaktseite und originale Werkzeuge ===== */
  const abMobile={view:null,controls:null,toolbar:null,actions:null,selection:null,note:null,scroll:0,searchOpen:false,selected:null};
  function abMobileActive(){return document.documentElement.classList.contains('mobile-online-active')&&!!window.__mobileUI}
  function abMobileMount(){
    if(!abMobileActive())return;
    const ui=window.__mobileUI,body=document.getElementById('modalBody'),list=body.querySelector('#phase5AddressListV154');if(!list)return;
    abMobile.toolbar=body.querySelector('.addressbook-toolbar-v154');abMobile.actions=body.querySelector('.addressbook-action-row');abMobile.selection=body.querySelector('.addressbook-select-row');abMobile.note=body.querySelector('.addressbook-source-note');
    const casePicker=body.querySelector('.ab-case-switcher'),letters=body.querySelector('#abLetterBar'),search=body.querySelector('#phase5AddressSearchV154')?.parentElement,count=body.querySelector('#phase5AddressCountV154');
    const storage=ui.node('div');storage.hidden=true;storage.dataset.abMobileControls='true';storage.append(...[abMobile.toolbar,abMobile.actions,abMobile.selection,abMobile.note,casePicker].filter(Boolean));
    const rows=ui.node('div','mobile-module-rows');rows.append(letters,list);
    const view=ui.mount('contacts',ui.createView({kind:'list',title:'Adressbuch',subtitle:abScopeV154()==='all'?'Alle Kontakte · büroweit':abScopeV154()==='buero'?'Bürokontakte':fullName()||'Dieser Fall',body:rows,actions:[
      {label:'Kontakte durchsuchen',icon:'search',iconOnly:true,onClick:()=>{abMobile.searchOpen=!abMobile.searchOpen;search.hidden=!abMobile.searchOpen;search.querySelector('input')?.focus()}},
      {label:'Kontakte filtern',icon:'filter',iconOnly:true,onClick:abMobileFilter},
      {label:'Adressbuchaktionen',icon:'more',iconOnly:true,onClick:abMobileMore}
    ]}),'ab-mobile-view');abMobile.view=view;view.root.append(storage);
    const controls=ui.node('div','mobile-module-controls');abMobile.controls=controls;view.header.after(controls);
    if(search){search.className='mobile-module-search';search.querySelector('label')?.remove();search.querySelector('input')?.setAttribute('aria-label','Kontakte durchsuchen');search.hidden=!abMobile.searchOpen&&!viewV154().query;controls.append(search)}
    const segments=ui.node('div','mobile-module-segments');[['all','Alle'],['person','Personen'],['institution','Institutionen']].forEach(([value,label])=>{const b=ui.button({label,onClick:()=>{document.getElementById('phase5AddressKindV154').value=value;window.phase5RenderAddressbookV154()}});b.dataset.abKind=value;segments.append(b)});controls.append(segments);if(count){count.className='mobile-module-count';count.setAttribute('role','status');controls.append(count)}
    const selected=ui.node('button','mobile-ui-button ab-mobile-selection');selected.type='button';selected.id='abMobileSelected';selected.onclick=abMobileMore;controls.append(selected);
    const fab=ui.button({label:window.__abBueroWide?'Neuer Büro-Kontakt':'Neuer Kontakt',icon:'plus',iconOnly:true,primary:true,onClick:()=>abMobile.actions?.querySelector('button')?.click()});fab.classList.add('mobile-module-fab');view.root.append(fab);
    document.getElementById('modal').classList.remove('addressbook-mobile-filters-collapsed');
  }
  function abMobileDrawRows(filtered,v){
    const ui=window.__mobileUI,list=document.getElementById('phase5AddressListV154');if(!list)return;
    list.replaceChildren();abMobile.selected=null;
    filtered.forEach(c=>{
      const holder=ui.node('div');holder.innerHTML=cardV154(c,v);const card=holder.firstElementChild,summary=card.querySelector('summary'),check=summary.querySelector('.addressbook-select');
      const row=ui.node('article','mobile-module-row addressbook-card');row.dataset.abLetter=abLetterOf(c,v);
      if(check){check.querySelector('input')?.setAttribute('aria-label','Auswählen: '+titleV154(c,v.nameOrder));row.append(check)}
      const open=ui.node('button','ab-mobile-row-open');open.type='button';open.setAttribute('aria-label','Details: '+titleV154(c,v.nameOrder));open.onclick=()=>{abMobile.scroll=abMobile.view.content.scrollTop;abMobileDetail(c,v,card)};
      const copy=ui.node('span','mobile-module-row-copy');copy.append(ui.node('strong','',titleV154(c,v.nameOrder)),ui.node('small','',[c.role,c.city,c.__buero?'Büro':c.__cases].filter(Boolean).join(' · ')),ui.node('small','',[c.phone||c.mobile,c.email,norm(c.status)==='beendet'?'Beendet':''].filter(Boolean).join(' · ')));open.append(copy);row.append(open);list.append(row);
    });
    if(!filtered.length)list.append(ui.node('p','mobile-module-empty','Keine Kontakte für diese Suche und Filter.'));
    abMobile.controls?.querySelectorAll('[data-ab-kind]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.abKind===v.kind)));
    abMobileUpdateCount();
  }
  function abMobileUpdateCount(){const el=document.getElementById('abMobileSelected');if(el){el.textContent=abCsvSelected.size+' ausgewählt · Auswahlaktionen';el.hidden=!abCsvSelected.size;el.setAttribute('aria-label',el.textContent)}}
  function abMobileFilter(){
    const ui=window.__mobileUI,toolbar=abMobile.toolbar;if(!toolbar)return;
    const oldParent=toolbar.parentElement,body=ui.node('div','mobile-module-filter');const picker=oldParent.querySelector('.ab-case-switcher');
    toolbar.querySelectorAll(':scope>div').forEach(field=>{const label=field.querySelector('label'),input=field.querySelector('input,select');if(label&&input){label.htmlFor=input.id;field.classList.add('mobile-module-field')}});
    if(picker){
      const select=picker.querySelector('select'),label=picker.querySelector('label');if(select&&label)label.htmlFor=select.id;
      if(select&&!select.dataset.abMobileCloseBound){select.dataset.abMobileCloseBound='true';select.addEventListener('change',()=>ui.closeSheet(),{capture:true});}
      body.append(picker);
    }body.append(toolbar);
    ui.openFilter({title:'Kontakte filtern',content:body,applyLabel:'Anwenden',onReset:()=>{
      const defaults={Status:'active',City:'',Role:'',Institution:'',Kind:'all',Sort:'name',Direction:'asc',NameOrder:'firstLast'};
      for(const [key,value] of Object.entries(defaults)){const el=document.getElementById('phase5Address'+key+'V154');if(el)el.value=value}const search=document.getElementById('phase5AddressSearchV154');if(search)search.value='';window.phase5RenderAddressbookV154();
    },onApply:()=>{},cleanup:()=>{oldParent.append(toolbar);if(picker)oldParent.append(picker)}});
  }
  function abMobileMore(){
    const ui=window.__mobileUI,actions=abMobile.actions,selection=abMobile.selection,note=abMobile.note;if(!actions)return;
    const oldParent=actions.parentElement;ui.openSheet('Adressbuchaktionen',body=>{body.classList.add('mobile-module-menu');body.append(actions);if(selection)body.append(selection);if(note)body.append(note)}, {cleanup:()=>{oldParent.append(actions);if(selection)oldParent.append(selection);if(note)oldParent.append(note)}});
    // Das ursprüngliche Element ausführen: Auswahl, Dateifeld, Exportkontext und Listener bleiben echt.
    for(const control of [...actions.querySelectorAll('button,input[type=file]'),...selection?.querySelectorAll('button')||[]]){
      if(control.dataset.abMobileCloseBound)continue;control.dataset.abMobileCloseBound='true';
      control.addEventListener(control.matches('input')?'change':'click',()=>ui.closeSheet(),{capture:true});
    }
  }
  function abMobileDetail(c,v,card){
    const ui=window.__mobileUI,content=card.querySelector('.addressbook-card-body'),actions=content.querySelector('.addressbook-actions'),originals=[...actions?.querySelectorAll('button')||[]];actions?.remove();
    const body=ui.node('div');body.append(ui.section(titleV154(c,v.nameOrder),[['Status',norm(c.status)==='beendet'?'Beendet':'Aktiv'],['Rolle',c.role],['Person',personNameV154(c,v.nameOrder)],['Institution',c.institution]]));content.className='mobile-module-section ab-mobile-contact-data';body.append(content);
    // Referenzen, die auf der kompakten Desktopkarte nicht stehen, sind in der Kontaktseite lesbar.
    body.append(ui.section('Referenzen',[['Aktenzeichen',c.fileNumber],['Vorgangsnummer',c.processNumber],['IBAN',c.iban],['BIC',c.bic],['Bank',c.bankName]]));
    const edit=originals.find(b=>/^(Büro-Kontakt bearbeiten|Bearbeiten)$/.test(b.textContent.trim())),mail=originals.find(b=>/E-Mail öffnen \(Intern\)/.test(b.textContent));
    const footer=[];if(c.phone||c.mobile){const tel=ui.node('a','mobile-ui-button','Anrufen');tel.href='tel:'+String(c.phone||c.mobile).replace(/[^+\d]/g,'');footer.push(tel)}
    if(mail)footer.push(ui.button({label:'E-Mail',disabled:mail.disabled,onClick:()=>mail.click()}));if(edit)footer.push(ui.button({label:'Bearbeiten',primary:true,onClick:()=>edit.click()}));
    const view=ui.mount('contacts',ui.createView({kind:'detail',title:'Kontakt',subtitle:c.__buero?'Bürokontakt':c.__cases||fullName(),onBack:()=>{window.showImportedAddressbook();if(abMobile.view)abMobile.view.content.scrollTop=abMobile.scroll},body,footer,actions:[{label:'Weitere Kontaktaktionen',icon:'more',iconOnly:true,onClick:()=>ui.openSheet('Kontaktaktionen',host=>{host.classList.add('mobile-module-menu');for(const original of originals)host.append(ui.button({label:original.textContent.trim(),disabled:original.disabled,onClick:()=>{ui.closeSheet();original.click()}}))})}]}),'ab-mobile-view');
    abMobile.selected=contactKeyV154(c);
  }
  /* ===== Ende Adressbuch-Modulpaket ===== */

  window.__abModernLegacy={key:contactKeyV154,title:titleV154,person:personNameV154,address:addressV154,letter:abLetterOf,selected:()=>abCsvSelected,contacts:contactsV154};
  window.showImportedAddressbook=function(){
    if(window.__abModern?.hold())return;
    const all=contactsV154(),active=all.filter(c=>norm(c.status)!=='beendet').length,ended=all.length-active,v=viewV154();
    const cities=uniqueV154(all.map(c=>c.city)),roles=uniqueV154(all.map(c=>c.role)),institutions=uniqueV154(all.map(c=>c.institution));
    const wide=!!window.__abBueroWide;
    const scope=(typeof abScopeV154==='function')?abScopeV154():(wide?'all':'case');
    const abNote=scope==='buero'?`<strong>Bürokontakte:</strong> die büroeigenen, fallunabhängigen Kontakte – hier direkt bearbeitbar. Sie werden ${window.__appMode==='online'?'auf dem Server gespeichert und mit allen Nutzern geteilt':window.__demoModus?'nur im Arbeitsspeicher dieser Vorführung gehalten':'lokal in dieser Installation gespeichert'}.`:wide?`<strong>Alle Kontakte (büroweit):</strong> alle Kontakte aus allen geladenen Fällen und die büroeigenen Kontakte. Identische Kontakte aus mehreren Fällen sind automatisch zusammengefasst. Büro-Kontakte sind hier direkt bearbeitbar; fallbezogene Kontakte zum Ändern über „Fall öffnen &amp; bearbeiten“ laden (kein Schreiben über Fallgrenzen).`:`${window.__appMode==='online'?`Neue oder geänderte Kontakte werden automatisch auf dem Server gespeichert und mit allen Nutzern synchronisiert.`:`Neue oder geänderte Kontakte werden zunächst nur in dieser Sitzung übernommen. Nutze „Adressbuch als Excel herunterladen“, um sie dauerhaft in einer aktualisierten Adressverzeichnis-Datei zu speichern.`}${state.files?.address?`<br><strong>Quelle:</strong> ${esc(state.files.address)}`:''}`;
    const abActionRow=wide?`<button type="button" class="btn" onclick="window.__baAddBuero&&window.__baAddBuero('ab')">+ Neuer Büro-Kontakt</button>${window.__wieOnline()?`<button type="button" class="btn light" onclick="window.__openContactImports&&window.__openContactImports()" title="Online synchronisierte Kontakte (CardDAV/Google/Microsoft) übernehmen">↧ Online-Kontakte importieren</button>`:''}<button type="button" class="btn light" onclick="window.__abVcfExport()">vCard exportieren${abCsvSelected.size?` (${abCsvSelected.size} ausgewählt)`:''}</button>${window.__wieOnline()?`<button type="button" class="btn light" onclick="window.__abExportSelectedOnline&&window.__abExportSelectedOnline()" title="Angekreuzte Kontakte in ein Online-Konto exportieren – einzelne Kontakte statt ganzer Listen (ganze Listen: Kontakt-Import-Ablage)">In Online-Konto exportieren${abCsvSelected.size?` (${abCsvSelected.size} ausgewählt)`:''}</button>`:''}<label class="btn light" style="cursor:pointer" title="Kontakte aus einer vCard-Datei (.vcf) als BÜRO-Kontakte übernehmen – fallunabhängig; Duplikate werden übersprungen">vCard importieren<input type="file" accept=".vcf,text/vcard" style="display:none" onchange="window.__abVcfImport(this,'buero')"></label><button type="button" class="btn light" onclick="window.openBueroAddressModal&&window.openBueroAddressModal()" title="Duplikate finden und Kontakte zusammenführen – mit Umschalter Aktueller Fall ↔ büroweit">Duplikate &amp; Kontakte zusammenführen</button>`:`<button type="button" class="btn" onclick="openAddressbookContactEditor('')">+ Neuer Kontakt</button><button type="button" class="btn light" onclick="addressbookDownloadUpdated()">Adressbuch als Excel herunterladen</button><button type="button" class="btn light" onclick="window.__abVcfExport()">vCard exportieren${abCsvSelected.size?` (${abCsvSelected.size} ausgewählt)`:''}</button><label class="btn light" style="cursor:pointer">vCard importieren<input type="file" accept=".vcf,text/vcard" style="display:none" onchange="window.__abVcfImport(this)"></label><button type="button" class="btn light" onclick="window.openContactMergeCase&&window.openContactMergeCase()" title="Duplikate finden und Kontakte zusammenführen – umkehrbar; mit Umschalter Aktueller Fall ↔ büroweit">Duplikate &amp; Kontakte zusammenführen</button>`;
    const abSelectRow=wide?`<div class="addressbook-select-row addressbook-select-row-wide"><span>Auswahl (vCard-Export):</span><button type="button" class="ab-link-btn" onclick="window.__abCsvSelectAll(true)">Alle auswählen</button><span class="ab-sep">·</span><button type="button" class="ab-link-btn" onclick="window.__abCsvSelectAll(false)">Auswahl aufheben</button><span class="ab-sep">·</span><span class="ab-wide-hint">Zusammenführen &amp; Doppelte-Suche über „Duplikate &amp; Kontakte zusammenführen“ (Umschalter Fall ↔ büroweit).</span></div>`:`<div class="addressbook-select-row addressbook-select-row-case"><span>Auswahl (vCard-Export &amp; Status):</span><button type="button" class="ab-link-btn" onclick="window.__abCsvSelectAll(true)">Alle auswählen</button><span class="ab-sep">·</span><button type="button" class="ab-link-btn" onclick="window.__abCsvSelectAll(false)">Auswahl aufheben</button><span class="ab-sep">·</span><button type="button" class="ab-link-btn" onclick="window.__abBulkStatus('Aktiv')">Als „Aktiv“ markieren</button><span class="ab-sep">·</span><button type="button" class="ab-link-btn" onclick="window.__abBulkStatus('Beendet')">Als „Beendet“ markieren</button></div>`;
    document.getElementById('modalTitle').textContent=window.__wieOnline()?'Adressbuch':'Adressbuch aus Excel';
    document.getElementById('modalBody').innerHTML=`${abForeignSwitcherHTML()}<div class="addressbook-source-note">${abNote}</div><div class="addressbook-action-row ${wide?'addressbook-action-row-wide':'addressbook-action-row-case'}">${abActionRow}</div><button type="button" class="addressbook-mobile-filter-toggle" style="display:none" aria-expanded="false" onclick="window.__abToggleMobileFilters(this)"><span data-addressbook-filter-label>Filter anzeigen</span><span aria-hidden="true">⌄</span></button><div class="addressbook-toolbar-v154"><div class="span-2"><label>Suche</label><input id="phase5AddressSearchV154" type="search" value="${escAttr(v.query)}" oninput="phase5AddressbookControlV154()" placeholder="Name, Institution, Rolle, Ort, Aktenzeichen …"></div><div><label>Status</label><select id="phase5AddressStatusV154" onchange="phase5AddressbookControlV154()"><option value="active" ${v.status==='active'?'selected':''}>Nur aktive (${active})</option><option value="all" ${v.status==='all'?'selected':''}>Aktive und beendete (${all.length})</option><option value="ended" ${v.status==='ended'?'selected':''}>Nur beendete (${ended})</option></select></div><div id="phase5AddressCountV154" class="addressbook-count">0 Treffer</div><div><label>Ort</label><select id="phase5AddressCityV154" onchange="phase5AddressbookControlV154()">${optsV154(cities,v.city,'Alle Orte')}</select></div><div><label>Rolle</label><select id="phase5AddressRoleV154" onchange="phase5AddressbookControlV154()">${optsV154(roles,v.role,'Alle Rollen')}</select></div><div><label>Institution</label><select id="phase5AddressInstitutionV154" onchange="phase5AddressbookControlV154()">${optsV154(institutions,v.institution,'Alle Institutionen')}</select></div><div><label>Kontaktart</label><select id="phase5AddressKindV154" onchange="phase5AddressbookControlV154()"><option value="all" ${v.kind==='all'?'selected':''}>Alle Kontakte</option><option value="institution" ${v.kind==='institution'?'selected':''}>Nur Institutionen</option><option value="person" ${v.kind==='person'?'selected':''}>Nur Personen</option></select></div><div><label>Sortieren nach</label><select id="phase5AddressSortV154" onchange="phase5AddressbookControlV154()"><option value="name" ${v.sortBy==='name'?'selected':''}>Name</option><option value="institution" ${v.sortBy==='institution'?'selected':''}>Institution</option><option value="city" ${v.sortBy==='city'?'selected':''}>Ort</option><option value="role" ${v.sortBy==='role'?'selected':''}>Rolle</option></select></div><div><label>Reihenfolge</label><select id="phase5AddressDirectionV154" onchange="phase5AddressbookControlV154()"><option value="asc" ${v.direction==='asc'?'selected':''}>A–Z</option><option value="desc" ${v.direction==='desc'?'selected':''}>Z–A</option></select></div><div><label>Namensdarstellung</label><select id="phase5AddressNameOrderV154" onchange="phase5AddressbookControlV154()"><option value="firstLast" ${v.nameOrder==='firstLast'?'selected':''}>Vorname Nachname</option><option value="lastFirst" ${v.nameOrder==='lastFirst'?'selected':''}>Nachname, Vorname</option></select></div><div class="ab-filter-reset-v154"><button type="button" onclick="window.__abResetFilters()">Filter zurücksetzen</button></div></div>${abSelectRow}<div class="ab-letterbar" id="abLetterBar"></div><div class="addressbook-list" id="phase5AddressListV154"></div>`;
    const modal=document.getElementById('modal');
    modal.classList.toggle('addressbook-mobile-filters-collapsed',document.documentElement.classList.contains('mobile-online-active'));
    modal.classList.remove('hidden');
    if(window.__abModern)window.__abModern.mount();else abMobileMount();
    window.phase5RenderAddressbookV154();
  };
  try{showImportedAddressbook=window.showImportedAddressbook}catch(_e){}

  /* --- Zwischenunterschriften: dokumentweise geprüft und als echte Felder gespeichert --- */
  function ownSig(id,label,defaultValue=true,signer=OFFICE.name){return {id,label,type:'signatureOwn',full:true,defaultValue,signer,signatureRole:'own'}}
  function externalSig(id,label,signer,defaultValue=true){return {id,label,type:'signatureExternal',full:true,defaultValue,signer,signatureRole:'external'}}
  function fieldsOfV154(reportId){return (SCHEMAS?.[reportId]?.sections||[]).flatMap(s=>s.fields||[])}
  function findFieldPositionV154(reportId,id){for(const section of SCHEMAS?.[reportId]?.sections||[]){const index=(section.fields||[]).findIndex(f=>f.id===id);if(index>=0)return {section,index}}return null}
  function replaceFieldV154(reportId,id,newField){const hit=findFieldPositionV154(reportId,id);if(hit)hit.section.fields.splice(hit.index,1,newField)}
  function addAfterV154(reportId,afterId,newField){if(fieldsOfV154(reportId).some(f=>f.id===newField.id))return;const hit=findFieldPositionV154(reportId,afterId);if(hit)hit.section.fields.splice(hit.index+1,0,newField);else addLastV154(reportId,newField)}
  function addLastV154(reportId,newField){if(fieldsOfV154(reportId).some(f=>f.id===newField.id))return;const sections=SCHEMAS?.[reportId]?.sections;if(sections?.length)(sections.at(-1).fields=sections.at(-1).fields||[]).push(newField)}

  replaceFieldV154('care_application_person','cap_signature_note',externalSig('cap_signature_note','Unterschrift der erklärenden Person','Erklärende Person',true));
  replaceFieldV154('care_change_person','ccp_signature_note',externalSig('ccp_signature_note','Unterschrift der betreuten Person','Betreute Person',true));
  addAfterV154('care_change_zepp','ccz_place_date',ownSig('ccz_intermediate_signature','Unterschrift zur Übernahmebereitschaft beim Betreuerwechsel',true));

  addAfterV154('self_management','sm_discussed',externalSig('sm_signature_person','Unterschrift der betreuten Person zur Selbstverwaltungserklärung','Betreute Person',true));
  addLastV154('self_management',ownSig('sm_signature_guardian','Bestätigung durch den Betreuer',true));
  addLastV154('discharge',externalSig('dis_signature_person','Unterschrift der betreuten Person beziehungsweise der Berechtigten','Betreute Person / Berechtigte',true));
  addLastV154('discharge',ownSig('dis_signature_guardian','Unterschrift des ehemaligen Betreuers',true));

  addLastV154('rent_certificate',externalSig('rent_signature_landlord','Unterschrift der Vermieterin beziehungsweise des Vermieters','Vermieter/in',true));
  addLastV154('rent_certificate_jc',externalSig('rent_jc_signature_landlord','Unterschrift der Vermieterin beziehungsweise des Vermieters','Vermieter/in',true));

  addAfterV154('citizen_benefit_initial','ha_applicant_date',externalSig('ha_signature_applicant','Unterschrift der antragstellenden Person','Antragstellende Person',true));
  addAfterV154('citizen_benefit_initial','ha_guardian_date',ownSig('ha_signature_guardian','Unterschrift Betreuer/in / Vormund',true));
  addAfterV154('citizen_benefit_continuation','wba_applicant_date',externalSig('wba_signature_applicant','Unterschrift der antragstellenden Person','Antragstellende Person',true));
  addAfterV154('citizen_benefit_continuation','wba_guardian_date',ownSig('wba_signature_guardian','Unterschrift Betreuer/in / Vormund',true));

  addLastV154('advance_directive',externalSig('ad_signature_declarant','Unterschrift der verfügenden Person','Verfügende Person',true));
  addLastV154('advance_directive',externalSig('ad_signature_witness','Optionale Unterschrift einer Zeugin oder eines Zeugen','Zeugin / Zeuge',false));
  addLastV154('power_of_attorney',externalSig('poa_signature_grantor','Unterschrift der vollmachtgebenden Person','Vollmachtgeber/in',true));
  addLastV154('power_of_attorney',externalSig('poa_signature_agent','Optionale Bestätigung durch die bevollmächtigte Person','Bevollmächtigte Person',false));
  addLastV154('funeral_directive',externalSig('fd_signature_declarant','Unterschrift der verfügenden Person','Verfügende Person',true));

  addAfterV154('child_benefit_application','kg_signature_date',ownSig('kg_signature_applicant','Unterschrift der antragstellenden Person / gesetzlichen Vertretung',true));
  addAfterV154('child_benefit_application','kg_partner_consent_date',externalSig('kg_signature_partner','Unterschrift der unter Punkt 2 genannten Person','Weitere berechtigte Person',true));
  addAfterV154('child_benefit_child_annex','kgan_signature_date',ownSig('kgan_signature_applicant','Unterschrift der antragstellenden Person / gesetzlichen Vertretung',true));
  addAfterV154('child_benefit_diversion','kga_signature_date',ownSig('kga_signature_applicant','Unterschrift der antragstellenden Person / gesetzlichen Vertretung',true));

  function defaultSignatureValueV154(f){return typeof f.defaultValue==='boolean'?f.defaultValue:false}
  function migrateSignatureStateV154(){
    try{
      ensureState();
      for(const report of REPORTS){
        const r=state.reports?.[report.id];if(!r)continue;
        for(const f of fieldsOfV154(report.id).filter(x=>x.type==='signatureOwn'||x.type==='signatureExternal')){
          const old=r.fields?.[f.id];
          // Seit dem Unterschriften-Umbau sind eigene Felder STRINGS (''|'builtin'|Signatur-id) –
          // die dürfen hier nicht als „unmigriert" gelten und mit dem Boolean-Default überschrieben
          // werden. (Gemessen läuft diese Migration beim Boot auf noch leerem state ins Leere; die
          // Bedingung bleibt trotzdem abgesichert, falls sich die Boot-Reihenfolge je ändert.)
          if(!old||(typeof old.value!=='boolean'&&typeof old.value!=='string')){
            r.fields=r.fields||{};
            r.fields[f.id]={...(old||{}),value:defaultSignatureValueV154(f),source:'manual',reviewed:true,updatedAt:new Date().toISOString()};
          }
        }
      }
      saveState();
    }catch(error){console.warn('Unterschriftenstatus konnte nicht vollständig migriert werden.',error)}
  }
  migrateSignatureStateV154();

  /* Wert eines EIGENEN Unterschriftsfeldes. Früher ein BOOLEAN (an/aus → die eine SIGNATURE_DATA),
     jetzt eine Auswahl: '' = freilassen (echte Unterschrift nach Druck), 'builtin' = die fest
     hinterlegte, sonst die id einer hochgeladenen Unterschrift. Rückwärtskompatibel: bestehende
     Dokumente haben true/false gespeichert – true wird als 'builtin' gelesen. */
  function sigPickOfV154(v,f){
    if(typeof v==='string')return v;
    // Alt-Booleans und der frühere 'builtin'-Standard sind stillgelegt (Nutzerentscheidung: alle
    // Dokumente werden neu kuratiert) – ohne die entfernte SIGNATURE_DATA bedeutet beides Freilassen.
    return '';
  }
  function sigUrlOfV154(pick){
    try{if(window.__sigStore)return window.__sigStore.resolve(pick)}catch(_e){}
    // Ohne Store keine Auflösung (SIGNATURE_DATA entfernt; 'builtin' löst resolve per Alt-Verweis auf).
    return '';
  }
  // Auswahl im Dropdown neben dem Unterschriftsfeld (Nutzerwunsch: je Dokument entscheiden, welche
  // Unterschrift eingesetzt wird – oder freilassen).
  window.__sigFieldPick=function(fieldId,value){
    const f=fieldsOfV154(currentReport).find(x=>x.id===fieldId);if(!f)return;
    setReportValue(currentReport,fieldId,String(value||''),'manual',true,false);
    const el=document.querySelector(`[data-wrap="${CSS.escape(fieldId)}"] .sig-pick`);
    if(el)refreshSignaturePreviewV154(el,f,String(value||''));
    if(typeof updateFieldSourceUI==='function')updateFieldSourceUI(fieldId,'manual',true);
    if(typeof renderValidationOnly==='function')renderValidationOnly();
  };
  function signatureMarkupV154(f,v,source='manual'){
    const own=f.type==='signatureOwn',signer=f.signer||(own?OFFICE.name:'Unterzeichnende Person');
    const badge=`<span class="source-badge source-${source}" data-sourcebadge="${escAttr(f.id)}" title="Gespeicherter Unterschriftenstatus">${SOURCE_LABELS?.[source]||'M'}</span>`;
    if(own){
      const pick=sigPickOfV154(v,f);
      const url=sigUrlOfV154(pick);
      // Gleiche Bausteine wie die Unterschrift am Dokumentende (.signature-img/.signature-line/
      // .signature-blank-space, s. renderSignature ~4776) – der frühere Eigenbau mit Kasten und
      // Erklärsatz zeigte dieselbe Sache in einer zweiten, fremd wirkenden Gestalt (Nutzerfund
      // „komische Signaturfelder"). Ohne Bild bleibt der Platz frei, die Linie steht immer.
      const image=url?`<img class="signature-img" src="${escAttr(url)}" alt="Unterschrift ${escAttr(signer)}">`:'<div class="signature-blank-space"></div>';
      // Dropdown rechts unten, in einer Flucht mit dem Unterschriftsfeld (Nutzerwunsch).
      const picker=(window.__sigStore&&window.__sigStore.pickerHTML)
        ? window.__sigStore.pickerHTML(pick,`window.__sigFieldPick('${escAttr(f.id)}',this.value)`)
        : '';
      return `<div class="field full sig-field-v161" data-wrap="${escAttr(f.id)}"><label class="main-label">${badge}<span>${esc(f.label)}</span></label><div class="sig-field-box-v161" data-signature-preview-v154="${escAttr(f.id)}"><div class="sig-field-slot-v161">${image}<div class="signature-line">${esc(signer)} – Unterschrift</div></div><div class="sig-pick-row no-print"><span class="sig-pick-lab">Unterschrift:</span>${picker}</div></div></div>`;
    }
    // Fremde Unterschrift: unverändert ein reines Ja/Nein (leeres Feld zeigen) – hier wird nie ein Bild
    // eingesetzt, eine Auswahl wäre sinnlos.
    const checked=typeof v==='boolean'?v:defaultSignatureValueV154(f);
    return `<div class="field full sig-field-v161" data-wrap="${escAttr(f.id)}"><label class="main-label">${badge}<span>${esc(f.label)}</span></label><div class="sig-field-box-v161" data-signature-preview-v154="${escAttr(f.id)}"><div class="sig-field-slot-v161${checked?'':' external-inactive'}"><div class="signature-blank-space"></div><div class="signature-line">${esc(signer)} – Unterschrift</div></div><div class="sig-pick-row no-print"><label class="sig-ext-toggle-v161"><input type="checkbox" data-signature-field-v154="${escAttr(f.id)}" ${checked?'checked':''}>Leeres Unterschriftsfeld anzeigen</label></div></div></div>`;
  }
  const oldRenderFieldV154=window.renderField||renderField;
  window.renderField=function(f){
    if(f?.type==='signatureOwn'||f?.type==='signatureExternal'){
      const entry=state.reports?.[currentReport]?.fields?.[f.id]||{};
      return signatureMarkupV154(f,entry.value,entry.source||'manual');
    }
    return oldRenderFieldV154.apply(this,arguments);
  };
  try{renderField=window.renderField}catch(_e){}

  // checked: bei EIGENEN Feldern jetzt die Auswahl ('' | 'builtin' | Signatur-id), bei fremden weiterhin boolean.
  function refreshSignaturePreviewV154(el,f,checked){
    const wrap=el.closest('[data-wrap]'),preview=wrap?.querySelector('[data-signature-preview-v154]');if(!preview)return;
    const slot=preview.querySelector('.sig-field-slot-v161');if(!slot)return;
    const own=f.type==='signatureOwn',signer=f.signer||(own?OFFICE.name:'Unterzeichnende Person');
    if(own){
      const url=sigUrlOfV154(checked);
      slot.innerHTML=`${url?`<img class="signature-img" src="${escAttr(url)}" alt="Unterschrift ${escAttr(signer)}">`:'<div class="signature-blank-space"></div>'}<div class="signature-line">${esc(signer)} – Unterschrift</div>`;
      return;
    }
    // Fremd: nur an/aus – der Inhalt (Freiraum + Linie + Name) ändert sich nie.
    slot.classList.toggle('external-inactive',!checked);
  }
  const oldBindReportInputsV154=window.bindReportInputs||bindReportInputs;
  window.bindReportInputs=function(){
    const result=oldBindReportInputsV154.apply(this,arguments);
    document.querySelectorAll('[data-signature-field-v154]').forEach(el=>el.addEventListener('change',()=>{
      const id=el.dataset.signatureFieldV154,f=fieldsOfV154(currentReport).find(x=>x.id===id);if(!f)return;
      setReportValue(currentReport,id,!!el.checked,'manual',true,false);
      refreshSignaturePreviewV154(el,f,!!el.checked);
      if(typeof updateFieldSourceUI==='function')updateFieldSourceUI(id,'manual',true);
      if(typeof renderValidationOnly==='function')renderValidationOnly();
    }));
    return result;
  };
  try{bindReportInputs=window.bindReportInputs}catch(_e){}

  const oldApplyArchiveTemplateV154=window.applyArchiveAsTemplate||applyArchiveAsTemplate;
  window.applyArchiveAsTemplate=function(source,showToast=false){
    const result=oldApplyArchiveTemplateV154.apply(this,arguments);
    try{
      let copied=0;
      for(const f of fieldsOfV154(currentReport).filter(x=>x.type==='signatureOwn'||x.type==='signatureExternal')){
        const value=source?.data?.fields?.[f.id]?.value;
        // Seit dem Unterschriften-Umbau sind eigene Felder Strings (''|'builtin'|Signatur-id) –
        // ein Archiv aus dieser Zeit brachte seine Auswahl sonst nicht mehr mit.
        if(typeof value==='boolean'||(f.type==='signatureOwn'&&typeof value==='string')){setReportValue(currentReport,f.id,value,'previous',true,false);copied++}
      }
      if(copied){saveState();renderReport()}
    }catch(error){console.warn('Archivierter Unterschriftenstatus konnte nicht übernommen werden.',error)}
    return result;
  };
  try{applyArchiveAsTemplate=window.applyArchiveAsTemplate}catch(_e){}

  /* Bereits geöffnete Ansichten aktualisieren und Versionskennung setzen. */
  try{if(typeof currentReport!=='undefined'&&document.getElementById('reportContainer')&&!document.getElementById('startPage')?.classList.contains('hidden')===false)renderReport()}catch(_e){}
  document.title=document.title.replace(/v1\.53\b/,'v1.54');
  console.info('Version 1.54: Systemdiagnose repariert, Adressbuch sortier- und filterbar, Zwischenunterschriften als gespeicherte Dokumentfelder aktiviert.');
})();
