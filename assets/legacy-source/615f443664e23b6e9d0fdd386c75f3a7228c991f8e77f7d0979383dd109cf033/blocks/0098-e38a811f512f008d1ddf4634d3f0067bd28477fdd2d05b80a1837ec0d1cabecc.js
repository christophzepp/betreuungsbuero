
(function(){
  const collator=new Intl.Collator('de-DE',{sensitivity:'base',numeric:true});
  const bulk=window.__bulkExportState={enabled:false,keys:new Set(),strategy:'individual',running:false,lastRecipients:[],query:'',city:'',role:'',institution:'',kind:'all',sortBy:'suggested',direction:'asc',nameOrder:'firstLast'};
  function saved(){return state.ui?.exportOptions?.[currentReport]||{}}
  function isExportMode(){return true}
  function contacts(){return (state.caseData?.contacts||[]).filter(c=>String(c.status||'').trim().toLowerCase()==='aktiv')}
  function keyOf(c){return c?.key||window.phase5ContactKey?.(c)||[c?.institution,c?.firstName,c?.lastName,c?.street,c?.postal,c?.city,c?.email].map(v=>String(v||'').trim().toLowerCase()).join('|')}
  function find(key){return window.phase5FindContact?.(key)||contacts().find(c=>keyOf(c)===key)||null}
  function personName(c,mode='firstLast'){const first=[c?.title,c?.firstName,c?.lastName].filter(Boolean).join(' ').trim(),last=[c?.lastName,[c?.title,c?.firstName].filter(Boolean).join(' ')].filter(Boolean).join(', ').trim();return mode==='lastFirst'?(last||first):(first||last)}
  function name(c){return [c?.institution,personName(c,'firstLast')].filter(Boolean).join(' – ')||c?.role||'Unbenannter Kontakt'}
  function displayName(c){return [c?.institution,personName(c,bulk.nameOrder)].filter(Boolean).join(' – ')||c?.role||'Unbenannter Kontakt'}
  function address(c){const st=[c?.street,[c?.house,c?.houseLetter].filter(Boolean).join('')].filter(Boolean).join(' ').trim();return [st||(c?.postbox?`Postfach ${c.postbox}`:''),[c?.postal,c?.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')}
  function reference(c){const pairs=[['Ihr Az.',c?.fileNumber],['Vorgangsnummer',c?.processNumber],['Ordnungsnummer',c?.orderNumber],['Kundennummer',c?.customerNumber],['BG-Nummer',c?.bgNumber],['Versichertennummer',c?.insuranceNumber]];const hit=pairs.find(([,v])=>String(v||'').trim());return hit?{label:hit[0],value:String(hit[1]).trim()}:null}
  function subjectFor(base,c){let s=String(base||defaultExportSubject(currentReport)||'').replace(/\s+[–-]\s+(Ihr Az\.|Vorgangsnummer|Ordnungsnummer|Kundennummer|BG-Nummer|Versichertennummer):\s*[^–]+$/i,'').trim();const r=reference(c);return r&&!s.toLowerCase().includes(r.value.toLowerCase())?`${s} – ${r.label}: ${r.value}`:s}
  function suggested(){const list=typeof window.phase5SmartCandidates==='function'?window.phase5SmartCandidates(currentReport):[];return new Set(list.slice(0,8).map(x=>keyOf(x.contact)))}
  function ordered(){const sug=typeof window.phase5SmartCandidates==='function'?window.phase5SmartCandidates(currentReport).map(x=>x.contact):[],all=contacts(),seen=new Set();return [...sug,...all].filter(c=>{const k=keyOf(c);if(seen.has(k))return false;seen.add(k);return true})}
  function unique(values){return [...new Set(values.map(v=>String(v||'').trim()).filter(Boolean))].sort(collator.compare)}
  function options(values,current,allLabel){return `<option value="">${esc(allLabel)}</option>${values.map(v=>`<option value="${escAttr(v)}" ${v===current?'selected':''}>${esc(v)}</option>`).join('')}`}
  function sortValue(c){if(bulk.sortBy==='institution')return String(c?.institution||personName(c,bulk.nameOrder)||'');if(bulk.sortBy==='city')return String(c?.city||'');if(bulk.sortBy==='role')return String(c?.role||'');return personName(c,bulk.nameOrder)||String(c?.institution||c?.role||'')}
  function visibleContacts(){
    const q=norm(bulk.query),sug=suggested();
    let list=ordered().filter(c=>{
      if(bulk.city&&String(c?.city||'')!==bulk.city)return false;
      if(bulk.role&&String(c?.role||'')!==bulk.role)return false;
      if(bulk.institution&&String(c?.institution||'')!==bulk.institution)return false;
      if(bulk.kind==='institution'&&!String(c?.institution||'').trim())return false;
      if(bulk.kind==='person'&&!personName(c,bulk.nameOrder))return false;
      if(q){const r=reference(c)?.value||'',hay=norm([c?.role,c?.institution,c?.title,c?.firstName,c?.lastName,c?.street,c?.house,c?.postbox,c?.postal,c?.city,c?.email,c?.phone,c?.mobile,c?.fax,r].join(' '));if(!hay.includes(q))return false}
      return true;
    });
    if(bulk.sortBy!=='suggested')list.sort((a,b)=>{const primary=collator.compare(sortValue(a),sortValue(b)),tie=collator.compare(displayName(a),displayName(b));return (bulk.direction==='desc'?-1:1)*(primary||tie)});
    else if(bulk.direction==='desc')list.reverse();
    return list;
  }
  function selectedContacts(){return [...bulk.keys].map(find).filter(Boolean)}
  // Beim Öffnen eines Dokuments soll die normale Einzel-Empfänger-Auswahl erscheinen, nicht der
  // Mehrfachversand. Vorher stand "Mehrere Empfänger" nach jedem Dokumentwechsel wieder aktiv.
  function reset(){bulk.enabled=false;bulk.keys.clear();bulk.strategy='individual';bulk.lastRecipients=[];bulk.query='';bulk.city='';bulk.role='';bulk.institution='';bulk.kind='all';bulk.sortBy='suggested';bulk.direction='asc';bulk.nameOrder='firstLast'}
  window.bulkExportReset=reset;
  // "Ein Empfänger" muss den Mehrfachversand wieder abschalten können; zuvor wurde bulk.enabled
  // unabhängig vom angeklickten Wert immer auf true gesetzt, sodass sich die Empfängerauswahl
  // nie wieder auf einen einzelnen Empfänger zurückstellen ließ.
  window.bulkExportToggle=function(v){bulk.enabled=(v==='multi');renderExportDialog()}
  window.bulkExportSelect=function(key,on){if(on)bulk.keys.add(key);else bulk.keys.delete(key);updateCount()}
  window.bulkExportStrategy=function(v){bulk.strategy=v;updateCount()}
  window.bulkExportSuggested=function(){bulk.keys=new Set([...suggested()]);renderExportDialog()}
  window.bulkExportVisible=function(){for(const c of visibleContacts())bulk.keys.add(keyOf(c));renderExportDialog()}
  window.bulkExportAll=function(){bulk.keys=new Set(contacts().map(keyOf));renderExportDialog()}
  window.bulkExportClear=function(){bulk.keys.clear();renderExportDialog()}
  window.bulkExportResetFilters=function(){bulk.query='';bulk.city='';bulk.role='';bulk.institution='';bulk.kind='all';bulk.sortBy='suggested';bulk.direction='asc';bulk.nameOrder='firstLast';renderExportDialog()}
  function syncControls(){
    const ids={query:'bulkRecipientSearch',city:'bulkRecipientCity',role:'bulkRecipientRole',institution:'bulkRecipientInstitution',kind:'bulkRecipientKind',sortBy:'bulkRecipientSort',direction:'bulkRecipientDirection',nameOrder:'bulkRecipientNameOrder'};
    for(const [k,id] of Object.entries(ids)){const el=document.getElementById(id);if(el)bulk[k]=el.value}
  }
  function rowsHtml(list=visibleContacts()){
    const sug=suggested();
    return list.map(c=>{const k=keyOf(c);return `<label class="bulk-recipient-item ${sug.has(k)?'suggested':''}"><input type="checkbox" ${bulk.keys.has(k)?'checked':''} onchange="bulkExportSelect('${escAttr(k)}',this.checked)"><span><strong>${esc(displayName(c))}</strong><small>${esc(address(c))}${c.email?` · ${esc(c.email)}`:''}${c.role?` · ${esc(c.role)}`:''}</small></span></label>`}).join('')||'<div class="archive-empty">Keine aktiven Adressen entsprechen den Filtern.</div>';
  }
  window.bulkExportControl=function(){syncControls();const list=visibleContacts(),box=document.getElementById('bulkRecipientList');if(box)box.innerHTML=rowsHtml(list);const hit=document.getElementById('bulkRecipientHitCount');if(hit)hit.textContent=`${list.length} Treffer`;updateCount()}
  function unifiedRecipientMode(){return (window.__unifiedExportRecipientMode||{})[currentReport]||'addressbook'}
  function updateCount(){const el=document.getElementById('bulkExportCount');if(el)el.textContent=`${bulk.keys.size} Empfänger ausgewählt`;const extra=document.getElementById('bulkSideExtra');if(extra)extra.innerHTML=sideExtraHtml();const btn=document.querySelector('#modalBody button[onclick="runSelectedExport()"]');if(btn&&bulk.keys.size>1)btn.textContent=bulk.strategy==='individual'?`${bulk.keys.size} Einzelausgaben erstellen`:'Gemeinsame Ausgabe erstellen';else if(btn&&unifiedRecipientMode()==='addressbook')btn.textContent='Export starten'}
  // Kein eigener "Ein/Mehrere Empfänger"-Umschalter mehr: Die Kontaktliste ist immer sichtbar,
  // sobald "Adressbuch" gewählt ist. Ob es sich um einen Einzel- oder Sammelversand handelt, wird
  // beim Export ausschließlich aus der Anzahl angehakter Kontakte abgeleitet (siehe runSelectedExport).
  function sideExtraHtml(){
    const multi=bulk.keys.size>1;
    return multi?`<label>Bulk-Ausgabe</label><div class="bulk-strategy-options"><label class="bulk-strategy-option ${bulk.strategy==='individual'?'active':''}"><input type="radio" name="bulkStrategy" value="individual" ${bulk.strategy==='individual'?'checked':''} onchange="bulkExportStrategy('individual')"><span><strong>PDF je Empfänger</strong><small>bei mehreren als ZIP</small></span></label><label class="bulk-strategy-option ${bulk.strategy==='bcc'?'active':''}"><input type="radio" name="bulkStrategy" value="bcc" ${bulk.strategy==='bcc'?'checked':''} onchange="bulkExportStrategy('bcc')"><span><strong>Gemeinsame PDF</strong><small>eine PDF für alle Empfänger</small></span></label></div><div class="bulk-export-note">Mehrere Empfänger ausgewählt: Bei Einzelausgaben erhält jede PDF den jeweiligen Empfänger und dessen Referenz im Betreff. Eine BCC-Mail enthält alle vorhandenen E-Mail-Adressen im Blindkopie-Feld.</div>`:'<div class="bulk-export-note">Einen oder mehrere Kontakte anhaken. Bei genau einem Kontakt entsteht eine normale Einzelausgabe, bei mehreren automatisch ein Sammelversand.</div>';
  }
  function html(){
    if(!isExportMode())return '';
    const all=contacts(),list=visibleContacts(),cities=unique(all.map(c=>c.city)),roles=unique(all.map(c=>c.role)),institutions=unique(all.map(c=>c.institution));
    const filtersActive=Boolean(bulk.query||bulk.city||bulk.role||bulk.institution||bulk.kind!=='all'||bulk.sortBy!=='suggested'||bulk.direction!=='asc'||bulk.nameOrder!=='firstLast');
    return `<div class="bulk-export-panel"><div class="bulk-export-options"><div><div class="bulk-recipient-searchbar"><label>Suche<input id="bulkRecipientSearch" type="search" value="${escAttr(bulk.query)}" oninput="bulkExportControl()" placeholder="Name, Institution, Rolle, Ort, Aktenzeichen …"></label><div id="bulkRecipientHitCount" class="bulk-result-count-chip">${list.length} Treffer</div></div><details class="bulk-filter-details" ${filtersActive?'open':''}><summary>Filter &amp; Sortierung <span>nur aktive Kontakte</span></summary><div class="bulk-filter-grid"><label>Ort<select id="bulkRecipientCity" onchange="bulkExportControl()">${options(cities,bulk.city,'Alle Orte')}</select></label><label>Rolle<select id="bulkRecipientRole" onchange="bulkExportControl()">${options(roles,bulk.role,'Alle Rollen')}</select></label><label>Institution<select id="bulkRecipientInstitution" onchange="bulkExportControl()">${options(institutions,bulk.institution,'Alle Institutionen')}</select></label><label>Kontaktart<select id="bulkRecipientKind" onchange="bulkExportControl()"><option value="all" ${bulk.kind==='all'?'selected':''}>Alle Kontakte</option><option value="institution" ${bulk.kind==='institution'?'selected':''}>Nur Institutionen</option><option value="person" ${bulk.kind==='person'?'selected':''}>Nur Personen</option></select></label><label>Sortieren nach<select id="bulkRecipientSort" onchange="bulkExportControl()"><option value="suggested" ${bulk.sortBy==='suggested'?'selected':''}>Vorschläge zuerst</option><option value="name" ${bulk.sortBy==='name'?'selected':''}>Name</option><option value="institution" ${bulk.sortBy==='institution'?'selected':''}>Institution</option><option value="city" ${bulk.sortBy==='city'?'selected':''}>Ort</option><option value="role" ${bulk.sortBy==='role'?'selected':''}>Rolle</option></select></label><label>Reihenfolge<select id="bulkRecipientDirection" onchange="bulkExportControl()"><option value="asc" ${bulk.direction==='asc'?'selected':''}>A–Z</option><option value="desc" ${bulk.direction==='desc'?'selected':''}>Z–A</option></select></label><label>Namensdarstellung<select id="bulkRecipientNameOrder" onchange="bulkExportControl()"><option value="firstLast" ${bulk.nameOrder==='firstLast'?'selected':''}>Vorname Nachname</option><option value="lastFirst" ${bulk.nameOrder==='lastFirst'?'selected':''}>Nachname, Vorname</option></select></label><div class="bulk-filter-reset"><button type="button" onclick="bulkExportResetFilters()">Filter zurücksetzen</button></div></div></details><div class="bulk-recipient-list" id="bulkRecipientList">${rowsHtml(list)}</div><div class="bulk-export-actions"><button type="button" onclick="bulkExportSuggested()">★ Vorschläge wählen</button><button type="button" onclick="bulkExportVisible()">Treffer wählen</button><button type="button" onclick="bulkExportAll()">Alle aktiven</button><button type="button" onclick="bulkExportClear()">Auswahl leeren</button></div></div><div class="bulk-export-side"><div id="bulkExportCount" class="bulk-export-count">${bulk.keys.size} Empfänger ausgewählt</div><div id="bulkSideExtra">${sideExtraHtml()}</div></div></div>`;
  }
  const oldRender=window.renderExportDialog;
  window.renderExportDialog=function(){oldRender();const chooser=document.querySelector('.phase5-export-recipient');if(!chooser)return;if(isExportMode()){chooser.insertAdjacentHTML('afterend',html());const sel=document.getElementById('phase5ExportRecipientSelect');if(sel)sel.closest('.phase5-export-recipient').style.display='none';updateCount()}else reset()};
  try{renderExportDialog=window.renderExportDialog}catch(_e){}

  function safeFile(v){return String(v||'Empfänger').replace(/[\\/:*?"<>|]+/g,' ').replace(/\s+/g,' ').trim().slice(0,70)}
  function setTemporary(c){const eo=saved(),snapshot=JSON.parse(JSON.stringify(eo));eo.recipientType='export';eo.recipientContactKey=keyOf(c);eo.recipientEmail=c.email||'';eo.recipientFax=c.fax||'';eo.subject=subjectFor(snapshot.subject||defaultExportSubject(currentReport),c);state.ui.exportOptions[currentReport]=eo;return snapshot}
  function restore(snapshot){state.ui.exportOptions[currentReport]=snapshot}
  async function makePdfForCurrent(mode){const rid176=currentReport;/* v176: eine Kennung fuer den ganzen Bau - die Zweige unten lasen den offenen Bericht teils NACH einem await erneut. */
    let base;
    if(mode==='combined'){const r=await createCombinedPhase3Pdf();base={bytes:r.bytes,pages:r.pages,parts:r.parts||[],cfg:r.cfg||{}}}
    else if(mode==='letterhead'){const cfg=phase3Config();const bytes=(rid176==='free_document'&&typeof window.freeDocumentCreateRichPdf==='function')?await window.freeDocumentCreateRichPdf(true):await createLetterheadPdf(cfg);base={bytes,pages:1,parts:[{label:'Anschreiben',pages:1}],cfg}}
    else if(mode==='original'){const r=await createOfficialPdf(rid176);base={bytes:r.bytes,pages:OFFICIAL_PDF_TEMPLATES[rid176]?.pages||null,parts:[{label:REPORTS.find(x=>x.id===rid176)?.title||'Originalvorlage',pages:OFFICIAL_PDF_TEMPLATES[rid176]?.pages||null}],cfg:{}}}
    else if(mode==='package'){const r=await createKindergeldPackagePdf();base={bytes:r.bytes,pages:null,parts:[],cfg:{}}}
    else if(mode==='print'){const cfg=phase3Config();const bytes=await phase3ComponentBytes({id:'current',type:'current',reportId:rid176,label:REPORTS.find(x=>x.id===rid176)?.title||'Dokument',enabled:true},cfg);const p=await PDFLib.PDFDocument.load(bytes,{ignoreEncryption:true});base={bytes,pages:p.getPageCount(),parts:[{label:REPORTS.find(x=>x.id===rid176)?.title||'Dokument',pages:p.getPageCount()}],cfg}}
    else throw new Error('Unbekannte Ausgabeart.');
    if(typeof window.__docAttMaterializeAll==='function'&&typeof window.__docAttMerge==='function'){
      const entries=await window.__docAttMaterializeAll(rid176);if(entries.length){const merged=await window.__docAttMerge(base.bytes,entries);base.bytes=merged.bytes;base.pages=merged.pages;base.parts=[...(base.parts||[]),...(merged.parts||[])];if(merged.originals?.length)toast(`${merged.originals.length} nicht als PDF konvertierbare Anlage(n) wurden bei dieser PDF-Ausgabe nicht eingebettet.`)}
    }
    base.exportMode=mode;base.reportId=rid176;/* v176: Hier wird die PDF gebaut - hier ist bekannt, welche Ausgabeart und welcher Bericht es waren. addHistory reicht base als result weiter, phase4CreateHistory bevorzugt beides. */return base;
  }
  function addHistory(eo,d,result,filename){
    try{result.cfg=result.cfg||{};result.cfg.filename=filename.replace(/\.pdf$/i,'');return phase4CreateHistory(eo,d,result)}catch(_e){return null}
  }
  function bccUrl(recipients,subject,body){const emails=[...new Set(recipients.map(c=>String(c.email||'').trim()).filter(Boolean))];return `mailto:?bcc=${encodeURIComponent(emails.join(','))}&subject=${encodeURIComponent(subject||'')}&body=${encodeURIComponent(body||'')}`}
  window.bulkOpenBccMail=function(){if(!bulk.lastRecipients.length)return;const eo=getExportOptions(currentReport);window.location.href=bccUrl(bulk.lastRecipients,eo.subject,eo.body)}
  // Sende- und Versandstatus-Aktionen je Empfänger, im gleichen Aufbau wie im Einzel-Versanddialog
  // (Kopieren/Mail/BCC/eBO/Fax sowie die dauerhaft grün markierbaren Versandstatus-Bestätigungen).
  function bulkSendActionsHtml(entry){
    const id=escAttr(entry.id);
    return `<div class="phase4-send-grid"><div class="phase4-send-row phase4-send-row-primary"><button class="btn light" onclick="phase4Copy('${id}')">Kopieren</button><button class="btn" onclick="phase4OpenMail('${id}')">Mail öffnen</button><button class="btn light" onclick="phase4OpenBcc('${id}')">BCC-Mail öffnen</button></div><div class="phase4-send-row phase4-send-row-secondary"><button class="btn light" onclick="phase4OpenEbo('${id}')">eBO-Posteingang ↗</button><button class="btn light" onclick="phase4OpenFax('${id}')">Fax-Posteingang ↗</button></div></div><div class="phase4-confirm-box"><h4>Versandstatus</h4><div class="phase4-confirm-actions"><button data-phase4-confirm-id="${id}" data-status="sent" data-channel="mail" onclick="phase4MarkStatus('${id}','sent','mail')">Per Mail versendet</button><button data-phase4-confirm-id="${id}" data-status="sent" data-channel="ebo" onclick="phase4MarkStatus('${id}','sent','ebo')">Per eBO versendet</button><button data-phase4-confirm-id="${id}" data-status="sent" data-channel="fax" onclick="phase4MarkStatus('${id}','sent','fax')">Per Fax versendet</button><button data-phase4-confirm-id="${id}" data-status="sent" data-channel="post" onclick="phase4MarkStatus('${id}','sent','post')">Per Post versendet</button><button data-phase4-confirm-id="${id}" data-status="printed" data-channel="print" onclick="phase4MarkStatus('${id}','printed','print')">Gedruckt</button></div></div>`;
  }
  // Für die PDF-Vorschau: bei mehreren angehakten Empfängern sonst leeres Adressfeld, da dort
  // regulär kein einzelner Kontakt aufgelöst werden kann. Bei "Gemeinsame PDF" wird derselbe
  // Platzhalter wie im tatsächlichen Export gesetzt, bei "PDF je Empfänger" der erste Empfänger.
  window.bulkPreviewApply=function(){
    if(bulk.keys.size<=1)return null;
    if(bulk.strategy==='individual'){
      const first=selectedContacts()[0];
      if(!first)return null;
      return setTemporary(first);
    }
    const original=JSON.parse(JSON.stringify(getExportOptions(currentReport)));
    state.ui.exportOptions=state.ui.exportOptions||{};
    const common=state.ui.exportOptions[currentReport]=state.ui.exportOptions[currentReport]||{};
    common.recipientType='manual';common.recipientContactKey='';
    common.manualRecipient={institution:'Mehrere Empfänger',person:`${bulk.keys.size} ausgewählte Kontakte`,street:'',postal:'',city:'',email:'',fax:'',reference:''};
    common.recipientEmail='';common.recipientFax='';
    return original;
  };
  window.bulkPreviewRestore=function(snapshot){
    if(!snapshot)return;
    state.ui.exportOptions[currentReport]=snapshot;
  };
  function resultDialog(recipients,entries,strategy){
    const withMail=recipients.filter(c=>c.email).length;
    document.getElementById('modalTitle').textContent='Bulk-Export und Versand';
    // Jeder Empfänger erhält bei Einzelausgaben seinen eigenen, editierbaren Vorschau- und
    // Versandstatus-Block (analog zum Einzel-Versanddialog), statt nur einer schlichten Namensliste.
    const perRecipient=strategy==='individual';
    const blocksHtml=perRecipient
      ?recipients.map((c,i)=>{
        const entry=entries[i];
        const heading=`${esc(name(c))}${c.email?` – ${esc(c.email)}`:' – keine E-Mail-Adresse'}`;
        if(!entry)return `<div class="bulk-recipient-block"><h4 class="bulk-recipient-heading">${heading}</h4><p class="export-warning">Für diesen Empfänger konnte kein Versandeintrag angelegt werden.</p></div>`;
        return `<div class="bulk-recipient-block"><h4 class="bulk-recipient-heading">${heading}</h4>${window.renderBulkPreview(entry,i)}${bulkSendActionsHtml(entry)}</div>`;
      }).join('')
      :(entries[0]?`<div class="bulk-recipient-block">${window.renderBulkPreview(entries[0],0)}${bulkSendActionsHtml(entries[0])}</div>`:'');
    document.getElementById('modalBody').innerHTML=`<p>${strategy==='individual'?`${entries.length} Einzelausgaben wurden erstellt.`:'Eine gemeinsame Ausgabe wurde erstellt.'}</p><div class="export-summary"><strong>Empfänger:</strong> ${recipients.length}<br><strong>Mit E-Mail-Adresse:</strong> ${withMail}<br><strong>Ausgabeart:</strong> ${strategy==='individual'?'Einzelne PDF je Empfänger':'Gemeinsame PDF mit BCC-Mail'}</div><div class="post-export-actions"><button class="btn" onclick="bulkOpenBccMail()" ${withMail?'':'disabled'}>BCC-Mail an alle öffnen</button><button class="btn light" onclick="showExportHistory()">Exporthistorie öffnen</button></div>${blocksHtml}<div class="export-warning">PDF-Dateien können von der lokalen HTML-Anwendung nicht automatisch als E-Mail-Anhang ergänzt werden. Bitte die heruntergeladenen Dateien manuell anhängen.</div><div class="button-row" style="margin-top:12px"><button class="btn secondary" onclick="closeModal()">Schließen</button></div>`;
    document.getElementById('modal').classList.remove('hidden');
    // Notizfelder sollen anfangs die Höhe des Vorschlags haben statt der großen Standardgröße.
    requestAnimationFrame(()=>{
      document.querySelectorAll('.bulk-recipient-block textarea[data-field="note"]').forEach(note=>{
        note.style.height='0px';note.style.height=Math.max(58,note.scrollHeight+2)+'px';
      });
    });
  }
  const oldRun=window.runSelectedExport;
  window.runSelectedExport=async function(){
    // Kein manueller Umschalter mehr: Diese Ausgabe übernimmt den Export nur, wenn "Adressbuch"
    // als Empfängerquelle gewählt ist. Ob Einzel- oder Sammelversand nötig ist, ergibt sich unten
    // automatisch aus der Anzahl angehakter Kontakte (recipients.length).
    if(unifiedRecipientMode()!=='addressbook')return oldRun();
    if(!isExportMode())return oldRun();
    const recipients=selectedContacts();
    if(recipients.length<1){toast('Bitte wähle mindestens einen Empfänger aus.');if(window.__exportFehltZeigen)window.__exportFehltZeigen(document.querySelector('.bulk-export-panel'));return}
        if(bulk.running)return;bulk.running=true;
    // Alles ab hier in einem äußeren try/finally, damit bulk.running auch bei einem Fehler VOR dem
    // ursprünglichen try-Block (z. B. beim Klonen der Exportoptionen) garantiert zurückgesetzt wird.
    // Andernfalls bleibt der Export-Button nach einem solchen Fehler dauerhaft wirkungslos.
    try{
    const original=JSON.parse(JSON.stringify(saved()));const d=REPORTS.find(x=>x.id===currentReport),entries=[];
    let singlePostExport=null;
    try{
      closeModal();toast(bulk.strategy==='individual'?`${recipients.length} Einzelausgaben werden erzeugt …`:'Gemeinsame Ausgabe wird erzeugt …');
      // Signatur-Kennzeichnung ("s" im Dateinamen): gilt für den gesamten Bulk-Lauf einheitlich,
      // da activeExportMode (und damit die Signaturkonfiguration) für alle Empfänger identisch ist.
      const bulkHasSig=exportModeHasOwnSignature(currentReport,activeExportMode,(activeExportMode==='letterhead'||activeExportMode==='combined')?phase3Config():null);
      if(bulk.strategy==='individual'){
        const generatedFiles=[],usedNames=new Set();
        for(let i=0;i<recipients.length;i++){
          const c=recipients[i],snap=setTemporary(c);
          try{
            const result=await makePdfForCurrent(activeExportMode),eo=getExportOptions(currentReport);
            const base=withSignatureSuffix(exportBaseName(currentReport,safeFile(name(c))),bulkHasSig);
            let filename=`${base}.pdf`,suffix=2;
            while(usedNames.has(filename.toLocaleLowerCase('de'))){
              filename=`${base} (${suffix++}).pdf`;
            }
            usedNames.add(filename.toLocaleLowerCase('de'));
            generatedFiles.push({
              name:filename,
              bytes:result.bytes instanceof Uint8Array?result.bytes:new Uint8Array(result.bytes)
            });
            result.cfg=result.cfg||{};
            result.cfg.filename=filename.replace(/\.pdf$/i,'');
            singlePostExport={eo:JSON.parse(JSON.stringify(eo)),result};
            entries.push(addHistory(eo,d,result,filename));
          }finally{restore(snap)}
        }

        if(generatedFiles.length===1){
          downloadPdfBytes(generatedFiles[0].bytes,generatedFiles[0].name);
        }else{
          if(typeof phase4ZipStore!=='function'){
            throw new Error('Die ZIP-Funktion ist nicht verfügbar.');
          }
          const zipBytes=phase4ZipStore(
            generatedFiles.map(file=>({name:file.name,data:file.bytes}))
          );
          const zipName=withSignatureSuffix(`${exportBaseName(currentReport)} – Sammelausgabe`,bulkHasSig)+'.zip';
          const url=URL.createObjectURL(new Blob([zipBytes],{type:'application/zip'}));
          const link=document.createElement('a');
          link.href=url;
          link.download=zipName;
          document.body.appendChild(link);
          link.click();
          link.remove();
          setTimeout(()=>URL.revokeObjectURL(url),10000);
          toast(`${generatedFiles.length} Einzel-PDFs wurden als ZIP-Paket erstellt.`);
        }
      }else{
        const snap=JSON.parse(JSON.stringify(original));
        const common=state.ui.exportOptions[currentReport];common.recipientType='manual';common.recipientContactKey='';common.manualRecipient={institution:'Mehrere Empfänger',person:`${recipients.length} ausgewählte Kontakte`,street:'',postal:'',city:'',email:'',fax:'',reference:''};common.recipientEmail='';common.recipientFax='';common.subject=String(original.subject||defaultExportSubject(currentReport)).replace(/\s+[–-]\s+(Ihr Az\.|Vorgangsnummer|Ordnungsnummer|Kundennummer|BG-Nummer|Versichertennummer):.*$/i,'');
        const result=await makePdfForCurrent(activeExportMode),eo=getExportOptions(currentReport),filename=withSignatureSuffix(`${exportBaseName(currentReport)} – Sammelausgabe`,bulkHasSig)+'.pdf';
        downloadPdfBytes(result.bytes,filename);eo.recipientEmail=recipients.map(c=>c.email).filter(Boolean).join(', ');eo.recipientFax=recipients.map(c=>c.fax).filter(Boolean).join(', ');eo.recipientType='manual';eo.manualRecipient=common.manualRecipient;entries.push(addHistory(eo,d,result,filename));restore(snap);
      }
      bulk.lastRecipients=recipients.slice();state.ui.exportOptions[currentReport]=original;saveState();
      if(recipients.length===1&&bulk.strategy==='individual'&&singlePostExport){
        showPostExportDialog(singlePostExport.eo,d,singlePostExport.result);
      }else{
        resultDialog(recipients,entries.filter(Boolean),bulk.strategy);
      }
      bulk.keys.clear();
    }catch(e){console.error(e);state.ui.exportOptions[currentReport]=original;toast('Bulk-Export fehlgeschlagen: '+(e.message||e))}
    }finally{bulk.running=false}
  };
  try{runSelectedExport=window.runSelectedExport}catch(_e){}

  // Temporäre Bulk-Auswahl beim Dokumentwechsel und nach normalem erfolgreichem Export verwerfen.
  const oldOpen=window.openReport;
  if(typeof oldOpen==='function')window.openReport=function(){reset();return oldOpen.apply(this,arguments)};
  console.info('Bulk-Export v1.18 aktiv: kompakte Filter und Sortierung');
})();
