
(function(){
  const baseGet=window.getExportOptions;
  const baseShow=window.showDocumentInfo;
  const baseSave=window.saveDocumentInfoOptions;
  const baseResolve=window.resolveExportRecipientLabel;
  const baseHtml=window.exportRecipientHTML;
  const baseHeader=window.renderReportHeader;

  function normType(v){return v==='manual'?'manual':v==='contact'||v==='authority'?'contact':v==='export'?'export':'court'}
  function contactKey(c){return c?.key||[c?.status,c?.role,c?.institution,c?.title,c?.firstName,c?.lastName,c?.street,c?.house,c?.postal,c?.city,c?.email,c?.fax,c?.fileNumber].map(v=>String(v||'').trim().toLowerCase()).join('|')}
  function activeContacts(){return (Array.isArray(state?.caseData?.contacts)?state.caseData.contacts:[]).filter(c=>String(c.status||'').trim().toLowerCase()==='aktiv')}
  function cName(c){return [c?.institution,[c?.title,c?.firstName,c?.lastName].filter(Boolean).join(' ')].filter(Boolean).join(' – ')||c?.role||'Unbenannter Kontakt'}
  function cLines(c){
    if(!c)return [];
    const out=[];
    if(c.institution)out.push(c.institution);
    const p=[c.title,c.firstName,c.lastName].filter(Boolean).join(' ').trim();if(p&&p!==c.institution)out.push(p);
    const st=[c.street,[c.house,c.houseLetter].filter(Boolean).join('')].filter(Boolean).join(' ').trim();
    if(st)out.push(st);else if(c.postbox)out.push(`Postfach ${c.postbox}`);
    const city=[c.postal,c.city].filter(Boolean).join(' ').trim();if(city)out.push(city);
    return out.filter(Boolean);
  }
  function courtLines(){const c=state.caseData?.care||{};return [c.courtName,c.courtStreet||(c.courtPostbox?`Postfach ${c.courtPostbox}`:''),[c.courtPostal,c.courtCity].filter(Boolean).join(' ')].filter(Boolean)}
  function manualLines(m){return [m?.institution,m?.person,m?.street,[m?.postal,m?.city].filter(Boolean).join(' ')].filter(Boolean)}
  function manualDefaults(eo){return Object.assign({institution:'',person:'',street:'',postal:'',city:'',email:'',fax:'',reference:''},eo?.manualRecipient||{})}
  function selectedContact(key){return window.phase5FindContact?.(key)||activeContacts().find(c=>contactKey(c)===key)||null}
  function candidates(id){
    const smart=typeof window.phase5SmartCandidates==='function'?window.phase5SmartCandidates(id):[];
    const map=new Map(smart.map(x=>[contactKey(x.contact),x]));
    return activeContacts().map(c=>({contact:c,score:map.get(contactKey(c))?.score||0,reasons:map.get(contactKey(c))?.reasons||[]})).sort((a,b)=>b.score-a.score||cName(a.contact).localeCompare(cName(b.contact),'de'));
  }

  window.getExportOptions=function(id){
    const eo=baseGet(id);const saved=state.ui?.exportOptions?.[id]||{};
    eo.recipientType=normType(saved.recipientType||eo.recipientType);
    eo.recipientContactKey=saved.recipientContactKey||eo.recipientContactKey||'';
    eo.manualRecipient=Object.assign({},manualDefaults(eo),saved.manualRecipient||{});
    if(eo.recipientType==='manual'){
      eo.recipientEmail=eo.manualRecipient.email||eo.recipientEmail||'';
      eo.recipientFax=eo.manualRecipient.fax||eo.recipientFax||'';
    }
    if(eo.recipientType==='export'){
      eo.recipientEmail='';
      eo.recipientFax='';
      eo.recipientContactKey='';
    }
    return eo;
  };
  try{getExportOptions=window.getExportOptions}catch(_e){}

  function buildPanel(id,eo){
    const panel=document.createElement('div');panel.className='recipient-settings-panel';panel.id='recipientSettingsPanel';
    const list=candidates(id),selected=eo.recipientContactKey||contactKey(list[0]?.contact);
    const opts=['<option value="">Bitte Adresse auswählen …</option>'].concat(list.map(x=>`<option value="${escAttr(contactKey(x.contact))}" ${contactKey(x.contact)===selected?'selected':''}>${x.score>=35?'★ ':''}${esc(cName(x.contact))}${x.contact.fileNumber?` – ${esc(x.contact.fileNumber)}`:''}</option>`)).join('');
    const m=manualDefaults(eo);
    panel.innerHTML=`
      <div id="recipientContactArea"><label for="docRecipientContact">Adresse aus dem Excel-Adressbuch</label><select id="docRecipientContact">${opts}</select><div class="recipient-smart-note">★ kennzeichnet die für dieses Dokument wahrscheinlich passendsten aktiven Adressen.</div></div>
      <div id="recipientExportArea" class="recipient-export-note">Kein Standardempfänger wird gespeichert. Vor dem Export muss ein konkreter Empfänger ausgewählt werden. Die Auswahl kann bereits im Arbeitsbereich oder spätestens im Exportdialog erfolgen.</div>
      <div id="recipientManualArea" class="recipient-manual-grid">
        <div class="wide"><label for="docManualInstitution">Institution</label><input id="docManualInstitution" data-combo="sd_institution" autocomplete="off" value="${escAttr(m.institution)}"></div>
        <div class="wide"><label for="docManualPerson">Ansprechpartner / Name</label><input id="docManualPerson" value="${escAttr(m.person)}"></div>
        <div class="wide"><label for="docManualStreet">Straße und Hausnummer / Postfach</label><input id="docManualStreet" value="${escAttr(m.street)}"></div>
        <div><label for="docManualPostal">PLZ</label><input id="docManualPostal" data-combo="sd_plz" autocomplete="off" value="${escAttr(m.postal)}"></div>
        <div><label for="docManualCity">Ort</label><input id="docManualCity" data-combo="sd_ort" autocomplete="off" value="${escAttr(m.city)}"></div>
        <div><label for="docManualEmail">E-Mail</label><input id="docManualEmail" type="email" value="${escAttr(m.email)}"></div>
        <div><label for="docManualFax">Fax</label><input id="docManualFax" value="${escAttr(m.fax)}"></div>
        <div class="wide"><label for="docManualReference">Aktenzeichen / Ordnungsnummer / Referenz</label><input id="docManualReference" value="${escAttr(m.reference)}"></div>
      </div>
      <div class="recipient-preview-title">Vorschau des Empfängers</div><div class="recipient-preview" id="docRecipientPreview"></div>`;
    return panel;
  }
  function previewLines(id){
    const type=document.getElementById('docRecipientType')?.value||'court';
    if(type==='court')return courtLines();
    if(type==='contact')return cLines(selectedContact(document.getElementById('docRecipientContact')?.value));
    if(type==='export')return [];
    return manualLines({institution:document.getElementById('docManualInstitution')?.value.trim(),person:document.getElementById('docManualPerson')?.value.trim(),street:document.getElementById('docManualStreet')?.value.trim(),postal:document.getElementById('docManualPostal')?.value.trim(),city:document.getElementById('docManualCity')?.value.trim()});
  }
  function refreshPanel(id){
    const type=document.getElementById('docRecipientType')?.value||'court';
    const c=document.getElementById('recipientContactArea'),m=document.getElementById('recipientManualArea'),e=document.getElementById('recipientExportArea');
    if(c)c.style.display=type==='contact'?'block':'none';if(m)m.style.display=type==='manual'?'grid':'none';if(e)e.style.display=type==='export'?'block':'none';
    const p=document.getElementById('docRecipientPreview');if(p){const lines=previewLines(id);p.textContent=lines.length?lines.join('\n'):(type==='export'?'Kein Standardempfänger. Auswahl ist beim Bearbeiten oder spätestens beim Export erforderlich.':'Noch kein Empfänger ausgewählt.')}
    const mail=document.getElementById('docRecipientEmail'),fax=document.getElementById('docRecipientFax');
    if(type==='contact'){const x=selectedContact(document.getElementById('docRecipientContact')?.value);if(mail)mail.value=x?.email||'';if(fax)fax.value=x?.fax||''}
    if(type==='manual'){if(mail)mail.value=document.getElementById('docManualEmail')?.value||'';if(fax)fax.value=document.getElementById('docManualFax')?.value||''}
    if(type==='export'){if(mail)mail.value='';if(fax)fax.value=''}
  }

  window.showDocumentInfo=function(id){
    baseShow(id);
    const eo=window.getExportOptions(id),sel=document.getElementById('docRecipientType');if(!sel)return;
    sel.innerHTML=`<option value="court">Betreuungsgericht</option><option value="contact">Adressbuch</option><option value="manual">Manuell</option><option value="export">Export</option>`;sel.value=normType(eo.recipientType);
    document.getElementById('phase5RecipientSummary')?.remove();
    const grid=sel.closest('.export-config-grid');const panel=buildPanel(id,eo);const anchor=document.getElementById('docRecipientEmail')?.closest('div');grid.insertBefore(panel,anchor||null);
    const handler=()=>refreshPanel(id);sel.addEventListener('change',handler);panel.querySelectorAll('select,input').forEach(x=>x.addEventListener('input',handler));handler();
  };
  try{showDocumentInfo=window.showDocumentInfo}catch(_e){}

  window.saveDocumentInfoOptions=function(id){
    const type=document.getElementById('docRecipientType')?.value||'court';
    const contactKeyValue=document.getElementById('docRecipientContact')?.value||'';
    const manual={institution:document.getElementById('docManualInstitution')?.value.trim()||'',person:document.getElementById('docManualPerson')?.value.trim()||'',street:document.getElementById('docManualStreet')?.value.trim()||'',postal:document.getElementById('docManualPostal')?.value.trim()||'',city:document.getElementById('docManualCity')?.value.trim()||'',email:document.getElementById('docManualEmail')?.value.trim()||'',fax:document.getElementById('docManualFax')?.value.trim()||'',reference:document.getElementById('docManualReference')?.value.trim()||''};
    baseSave(id);
    ensureExportOptions();const saved=state.ui.exportOptions[id]||{};saved.recipientType=type;saved.recipientContactKey=type==='contact'?contactKeyValue:'';saved.manualRecipient=manual;
    if(type==='contact'){const c=selectedContact(contactKeyValue);saved.recipientEmail=c?.email||'';saved.recipientFax=c?.fax||''}
    if(type==='manual'){saved.recipientEmail=manual.email;saved.recipientFax=manual.fax}
    if(type==='export'){saved.recipientEmail='';saved.recipientFax='';saved.recipientContactKey=''}
    state.ui.exportOptions[id]=saved;saveState();if(currentReport===id)renderReport?.();
  };
  try{saveDocumentInfoOptions=window.saveDocumentInfoOptions}catch(_e){}

  window.resolveExportRecipientLabel=function(eo){
    if(eo?.recipientType==='manual'){const lines=manualLines(eo.manualRecipient);return lines.join(', ')||'Manueller Empfänger'}
    if(eo?.recipientType==='export')return 'Empfänger beim Export auswählen';
    return baseResolve(eo)
  };
  try{resolveExportRecipientLabel=window.resolveExportRecipientLabel}catch(_e){}
  window.exportRecipientHTML=function(eo){
    if(eo?.recipientType==='manual'){const lines=manualLines(eo.manualRecipient);return lines.length?lines.map(esc).join('<br>'):'Manueller Empfänger'}
    if(eo?.recipientType==='export')return '<span style="color:#7a8790;font-style:italic">Empfänger wird beim Export ausgewählt</span>';
    return baseHtml(eo)
  };
  try{exportRecipientHTML=window.exportRecipientHTML}catch(_e){}

  const oldLines=window.phase3RecipientLines||phase3RecipientLines;
  window.phase3RecipientLines=function(eo){if(eo?.recipientType==='manual')return manualLines(eo.manualRecipient);if(eo?.recipientType==='export')return [];return oldLines(eo)};
  try{phase3RecipientLines=window.phase3RecipientLines}catch(_e){}

  function documentTitleHTML(def,report){
    const title=`<h1 class="report-title">${esc(def.title)}</h1>`;
    if(def.id==='free_document'||def.id==='care_application_person'||def.id==='care_application_zepp'||def.id==='care_change_person'||def.id==='care_change_zepp'||def.id==='letter_care_notice'||def.title==='Freidokument')return title;
    return title+`<div class="report-subtitle">Berichtszeitraum: <input class="inline-period" data-meta="periodFrom" value="${escAttr(report.meta.periodFrom||'')}" placeholder="TT.MM.JJJJ" style="width:92px;border:0;border-bottom:1px solid #667;background:transparent;text-align:center"> bis <input class="inline-period" data-meta="periodTo" value="${escAttr(report.meta.periodTo||'')}" placeholder="TT.MM.JJJJ" style="width:92px;border:0;border-bottom:1px solid #667;background:transparent;text-align:center"></div>`;
  }

  window.renderReportHeader=function(def,report){
    const eo=window.getExportOptions(currentReport);
    if(eo.recipientType==='export'){const care=state.caseData.care,p=state.caseData.person;return `<div class="report-head"><div class="letter-address"><div class="sender-line">${bkSenderLineHTML()}</div><div class="recipient" data-recipient-source="export"><input value="Empfänger beim Export auswählen" readonly style="color:#7a8790;font-style:italic"><input value="" readonly><input value="" readonly></div></div>${bkReportBoxHTML(care,p)}</div>${documentTitleHTML(def,report)}`;}
    if(eo.recipientType!=='manual')return baseHeader(def,report);
    const care=state.caseData.care,p=state.caseData.person,lines=manualLines(eo.manualRecipient);while(lines.length<3)lines.push('');
    return `<div class="report-head"><div class="letter-address"><div class="sender-line">${bkSenderLineHTML()}</div><div class="recipient" data-recipient-source="manual">${lines.map((l,i)=>`<input value="${escAttr(l)}" ${i===0?'aria-label="Empfänger"':''} readonly>`).join('')}</div></div>${bkReportBoxHTML(care,p)}</div>${documentTitleHTML(def,report)}`;
  };
})();
