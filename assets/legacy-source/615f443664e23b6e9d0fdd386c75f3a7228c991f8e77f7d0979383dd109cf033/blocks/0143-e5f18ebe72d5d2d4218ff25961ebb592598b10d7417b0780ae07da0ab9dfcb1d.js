
(function(){
  const previousRender=window.renderExportDialog;
  const previousRun=window.runSelectedExport;
  const previousOpen=window.openExportDialog;
  const previousGet=window.getExportOptions;
  const TRANSIENT=window.__exportTransientRecipients||(window.__exportTransientRecipients={});
  const modeByReport=window.__unifiedExportRecipientMode||(window.__unifiedExportRecipientMode={});
  const ACCEPT='.pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.odp,.rtf,.txt,.csv';

  function recipientMode(){return modeByReport[currentReport]||'addressbook'}
  function setRecipientMode(mode){
    modeByReport[currentReport]=mode;
    if(mode==='court')TRANSIENT[currentReport]={kind:'court'};
    else if(mode==='blank')TRANSIENT[currentReport]={kind:'blank'};
    else if(TRANSIENT[currentReport]?.kind==='court'||TRANSIENT[currentReport]?.kind==='blank')delete TRANSIENT[currentReport];
    renderExportDialog();
  }
  window.setUnifiedExportRecipientMode=setRecipientMode;

  window.getExportOptions=function(id){
    const eo=previousGet(id);
    if((modeByReport[id]||'addressbook')==='blank'){
      eo.recipientType='manual';
      eo.recipientContactKey='';eo.recipientEmail='';eo.recipientFax='';
      eo.manualRecipient={institution:'',person:'',street:'',postal:'',city:'',email:'',fax:'',reference:''};
    }
    return eo;
  };
  try{getExportOptions=window.getExportOptions}catch(_e){}

  function archiveOptions(){
    return `<option value="">Archivierte Fassung auswählen …</option>${(state.archives||[]).map(a=>`<option value="${escAttr(a.id)}">${esc(REPORTS.find(r=>r.id===a.reportId)?.title||'Dokument')} · ${esc(fmtDEDate(a.archivedAt||''))}</option>`).join('')}`;
  }
  function kind(m){return m.archiveId?'Archivfassung':m.kind==='image'?'Bild':m.kind==='pdf'?'PDF':'Datei'}
  function attachmentManager(){
    const list=state.ui?.documentAttachments?.[currentReport]||[];
    const external=list.filter(x=>!x.archiveId).map(x=>x.name).filter(Boolean);
    return `<div class="unified-export-section unified-attachments" id="unifiedExportAttachments"><h4>Anlagen</h4>
      <div class="source-row"><div class="file-display" title="${escAttr(external.join(', '))}">${external.length?esc(external.join(', ')):'Noch keine externe Datei ausgewählt'}</div><label class="btn light">Dateien hinzufügen<input type="file" accept="${ACCEPT}" multiple hidden onchange="addDocumentAttachments(this)"></label></div>
      ${window.__dokExplorerZeile('source-row')}
      <div class="source-row"><select id="documentArchiveAttachmentSelect">${archiveOptions()}</select><button type="button" class="btn light" onclick="addArchiveDocumentAttachment()">Archivfassung hinzufügen</button></div>
      ${window.__caseFotoSourceRow('source-row')}
      ${window.__ausweisSourceRow('source-row')}
      ${list.length?`<div class="export-attachment-order-list">${list.map((m,i)=>`<div class="export-attachment-order-item"><div class="meta"><strong>${esc(m.name||'Anlage')}</strong><small>${i+1}. Anlage · ${esc(kind(m))}</small></div><div class="export-attachment-order-actions"><button type="button" title="Nach oben" ${i===0?'disabled':''} onclick="moveExportAttachment('${escAttr(m.id)}',-1)">↑</button><button type="button" title="Nach unten" ${i===list.length-1?'disabled':''} onclick="moveExportAttachment('${escAttr(m.id)}',1)">↓</button><button type="button" class="danger" title="Entfernen" onclick="removeDocumentAttachment('${escAttr(m.id)}')">×</button></div></div>`).join('')}</div>`:'<div class="export-attachment-empty">Noch keine Anlagen ausgewählt.</div>'}
    </div>`;
  }
  function recipientChoice(){
    const m=recipientMode();
    return `<div class="unified-export-section"><h4>Empfängerauswahl</h4><div class="unified-recipient-choice"><label class="${m==='addressbook'?'active':''}"><input type="radio" name="unifiedRecipient" ${m==='addressbook'?'checked':''} onchange="setUnifiedExportRecipientMode('addressbook')">Adressbuch</label><label class="${m==='court'?'active':''}"><input type="radio" name="unifiedRecipient" ${m==='court'?'checked':''} onchange="setUnifiedExportRecipientMode('court')">Betreuungsgericht (Stammdaten)</label><label class="${m==='blank'?'active':''}"><input type="radio" name="unifiedRecipient" ${m==='blank'?'checked':''} onchange="setUnifiedExportRecipientMode('blank')">Kein Empfänger (leeres Adressfeld)</label></div></div>`;
  }
  function packageBox(){
    let box=document.createElement('div');
    box.innerHTML=phase3CombinedBoxHTML();
    const root=box.firstElementChild;
    root.querySelectorAll('.phase3-add-row').forEach(n=>n.remove());
    const h=[...root.querySelectorAll('h4')].find(x=>/Enthaltene Dokumente/i.test(x.textContent||''));
    if(h)h.remove();
    root.classList.add('unified-export-section','unified-package');
    root.querySelector(':scope > h4')?.replaceChildren(document.createTextNode('Anschreiben und PDF-Paket'));
    const mode=activeExportMode;
    if(mode!=='combined'&&mode!=='letterhead')root.classList.add('disabled');
    if(mode==='letterhead'){
      root.querySelectorAll('#phase3FormSignature,#phase3ForeignSignatures,.phase3-components,.phase3-component,.phase3-preview-summary').forEach(el=>{el.disabled=true;el.closest?.('.phase3-field,.phase3-component')?.classList.add('disabled')});
    }
    return root.outerHTML;
  }
  function removeLegacyDuplicates(body){
    body.querySelectorAll('.export-recipient-specials,#exportAttachmentManager,.export-attachment-manager,.document-attachment-export-panel').forEach(n=>n.remove());
    body.querySelectorAll('.phase3-add-row').forEach(n=>n.remove());
  }
  function unify(){
    const body=document.getElementById('modalBody'),title=document.getElementById('modalTitle');
    if(!body||!/^Export:/i.test(title?.textContent||''))return;
    removeLegacyDuplicates(body);
    const modes=body.querySelector('.export-dialog-modes');
    const summary=body.querySelector('.export-summary');
    const bulk=body.querySelector('.bulk-export-panel');
    const packageExisting=body.querySelector('.phase3-box');
    if(packageExisting)packageExisting.remove();
    body.querySelectorAll('.button-row,.phase3-footer-actions').forEach(n=>n.remove());
    const intro=[...body.children].find(x=>x.tagName==='P');
    const frag=document.createDocumentFragment();
    if(intro)frag.appendChild(intro);
    if(modes)frag.appendChild(modes);
    if(summary)frag.appendChild(summary);
    const temp=document.createElement('div');temp.innerHTML=recipientChoice();frag.appendChild(temp.firstElementChild);
    if(bulk){bulk.classList.add('unified-export-section','unified-addressbook');if(recipientMode()!=='addressbook')bulk.classList.add('disabled');frag.appendChild(bulk)}
    const p=document.createElement('div');p.innerHTML=packageBox();frag.appendChild(p.firstElementChild);
    const a=document.createElement('div');a.innerHTML=attachmentManager();frag.appendChild(a.firstElementChild);
    const diagnostics=[...body.children].filter(x=>x!==intro&&x!==modes&&x!==summary&&x!==bulk&&!x.classList.contains('phase3-box'));
    diagnostics.forEach(x=>{if(!x.matches('.button-row,.phase3-footer-actions'))frag.appendChild(x)});
    const footer=document.createElement('div');footer.className='unified-export-footer';footer.innerHTML=`<button type="button" class="btn secondary" onclick="closeModal()">Schließen</button><div class="right"><button type="button" class="btn light" ${activeExportMode==='combined'?'':'disabled'} onclick="previewCombinedPhase3()">PDF-Vorschau</button><button type="button" class="btn" onclick="runSelectedExport()">Export erstellen</button></div>`;frag.appendChild(footer);
    body.replaceChildren(frag);
    if(typeof window.bulkExportControl==='function'&&recipientMode()==='addressbook')setTimeout(()=>window.bulkExportControl(),0);
  }
  window.renderExportDialog=function(){const r=previousRender.apply(this,arguments);setTimeout(unify,30);return r};
  try{renderExportDialog=window.renderExportDialog}catch(_e){}

  window.runSelectedExport=async function(){
    const mode=recipientMode();
    if(mode==='court')TRANSIENT[currentReport]={kind:'court'};
    else if(mode==='blank')TRANSIENT[currentReport]={kind:'blank'};
    return previousRun.apply(this,arguments);
  };
  try{runSelectedExport=window.runSelectedExport}catch(_e){}

  for(const name of ['addDocumentAttachments','addArchiveDocumentAttachment','removeDocumentAttachment','moveExportAttachment']){
    const old=window[name];if(typeof old==='function')window[name]=async function(){const r=await old.apply(this,arguments);if(!document.getElementById('modal')?.classList.contains('hidden'))renderExportDialog();return r};
  }
  window.openExportDialog=function(){modeByReport[currentReport]=modeByReport[currentReport]||'addressbook';return previousOpen.apply(this,arguments)};
  try{openExportDialog=window.openExportDialog}catch(_e){}
  document.title=document.title.replace(/v1\.57\.\d+\b/,'v1.57.20');
  console.info('Version 1.57.19: einheitlicher Exportdialog und reparierter Exportpfad aktiv.');
})();
