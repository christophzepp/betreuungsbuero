
(function(){
  const priorRender=window.renderExportDialog;
  let busy=false, queued=false;
  const ACCEPT='.pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.odp,.rtf,.txt,.csv';
  function recipientMode(){return (window.__unifiedExportRecipientMode||{})[currentReport]||'addressbook'}
  function archiveOptions(){return `<option value="">Archivierte Fassung auswählen …</option>${(state.archives||[]).map(a=>`<option value="${escAttr(a.id)}">${esc(REPORTS.find(r=>r.id===a.reportId)?.title||'Dokument')} · ${esc(fmtDEDate(a.archivedAt||''))}</option>`).join('')}`}
  function kind(m){return m.archiveId?'Archivfassung':m.kind==='image'?'Bild':m.kind==='pdf'?'PDF':'Datei'}
  function recipientHTML(){const m=recipientMode();return `<section class="v15721-section unified-export-section" data-role="recipient"><h4>Empfängerauswahl</h4><div class="unified-recipient-choice"><label class="${m==='addressbook'?'active':''}"><input type="radio" name="v15721Recipient" ${m==='addressbook'?'checked':''} onchange="setUnifiedExportRecipientMode('addressbook')">Adressbuch</label><label class="${m==='court'?'active':''}"><input type="radio" name="v15721Recipient" ${m==='court'?'checked':''} onchange="setUnifiedExportRecipientMode('court')">Betreuungsgericht (Stammdaten)</label><label class="${m==='blank'?'active':''}"><input type="radio" name="v15721Recipient" ${m==='blank'?'checked':''} onchange="setUnifiedExportRecipientMode('blank')">Kein Empfänger (leeres Adressfeld)</label></div></section>`}
  function attachmentHTML(){
    const list=state.ui?.documentAttachments?.[currentReport]||[],ext=list.filter(x=>!x.archiveId).map(x=>x.name).filter(Boolean);
    return `<section class="v15721-section v15720-export-section" data-role="attachments"><h4>Anlagen</h4><div class="v15720-attachment-sources"><div class="v15720-source-row"><div class="file-display" title="${escAttr(ext.join(', '))}">${ext.length?esc(ext.join(', ')):'Noch keine externe Datei ausgewählt'}</div><label class="btn light">Dateien hinzufügen<input type="file" accept="${ACCEPT}" multiple hidden onchange="addDocumentAttachments(this)"></label></div>
      ${window.__dokExplorerZeile('v15720-source-row')}<div class="v15720-source-row"><select id="documentArchiveAttachmentSelect">${archiveOptions()}</select><button type="button" class="btn light" onclick="addArchiveDocumentAttachment()">Archivfassung hinzufügen</button></div>${window.__caseFotoSourceRow('v15720-source-row')}
      ${window.__ausweisSourceRow('v15720-source-row')}</div>${list.length?`<div class="export-attachment-order-list">${list.map((m,i)=>`<div class="export-attachment-order-item"><div class="meta"><strong>${esc(m.name||'Anlage')}</strong><small>${i+1}. Anlage · ${esc(kind(m))}</small></div><div class="export-attachment-order-actions"><button type="button" title="Nach oben" ${i===0?'disabled':''} onclick="moveExportAttachment('${escAttr(m.id)}',-1)">↑</button><button type="button" title="Nach unten" ${i===list.length-1?'disabled':''} onclick="moveExportAttachment('${escAttr(m.id)}',1)">↓</button><button type="button" class="danger" title="Entfernen" onclick="removeDocumentAttachment('${escAttr(m.id)}')">×</button></div></div>`).join('')}</div>`:'<div class="export-attachment-empty">Noch keine Anlagen ausgewählt.</div>'}</section>`;
  }
  function outputHTML(){
    const list=state.ui?.documentAttachments?.[currentReport]||[],style=state.ui?.documentAttachmentExportStyles?.[currentReport]==='separate'?'separate':'combined',archives=list.filter(x=>x.archiveId).length,mergeable=list.filter(x=>x.archiveId||x.kind==='pdf'||x.kind==='image').length;
    return `<section class="v15721-section document-attachment-export-panel v15720-export-section" data-role="attachment-output"><h4>Ausgabe der Anlagen</h4><p>Lege fest, ob kompatible Anlagen an die erzeugte PDF angefügt oder Hauptdokument und Anlagen getrennt in einem ZIP-Paket ausgegeben werden.</p><div class="document-attachment-export-options"><label class="document-attachment-export-option ${style==='combined'?'selected':''}"><input type="radio" name="documentAttachmentExportStyleV15721" value="combined" ${style==='combined'?'checked':''}><span><strong>Gemeinsame PDF / gemeinsames Paket</strong><small>PDFs, Bilder und Archivfassungen werden in der festgelegten Reihenfolge angefügt.</small></span></label><label class="document-attachment-export-option ${style==='separate'?'selected':''}"><input type="radio" name="documentAttachmentExportStyleV15721" value="separate" ${style==='separate'?'checked':''}><span><strong>Getrennte Dateien</strong><small>Hauptdokument und Anlagen werden gemeinsam als ZIP ausgegeben und bleiben eigenständige Dateien.</small></span></label></div><div class="document-attachment-export-summary">${list.length} Anlage(n) · ${archives} Archivfassung(en) · ${mergeable} PDF-kompatibel</div></section>`;
  }
  function packageNode(){
    const tmp=document.createElement('div');tmp.innerHTML=phase3CombinedBoxHTML();const root=tmp.firstElementChild;
    root.querySelectorAll('.phase3-add-row').forEach(n=>n.remove());
    [...root.querySelectorAll('h4')].filter(n=>/Enthaltene Dokumente/i.test(n.textContent||'')).forEach(n=>n.remove());
    root.classList.add('v15721-section','v15721-package');root.dataset.role='package';
    const h=root.querySelector(':scope > h4');if(h)h.textContent='Anschreiben und PDF-Paket';
    if(!['combined','letterhead'].includes(activeExportMode))root.classList.add('is-disabled');
    return root;
  }
  function valid(body){
    return body.dataset.v15721Export==='1' &&
      body.querySelectorAll('[data-role="recipient"]').length===1 &&
      body.querySelectorAll('[data-role="attachments"]').length===1 &&
      body.querySelectorAll('[data-role="attachment-output"]').length===1 &&
      body.querySelectorAll('.v15721-footer').length===1 &&
      body.querySelectorAll('.button-row,.phase3-footer-actions,.unified-export-footer,.v15720-export-footer').length===0;
  }
  function rebuild(force=false){
    if(busy)return;const body=document.getElementById('modalBody'),title=document.getElementById('modalTitle');
    if(!body||!/^Export:/i.test(title?.textContent||''))return;if(!force&&valid(body))return;
    busy=true;
    try{
      const intro=[...body.children].find(x=>x.tagName==='P')?.cloneNode(true);
      const modes=body.querySelector('.export-dialog-modes')?.cloneNode(true);
      const summary=body.querySelector('.export-summary')?.cloneNode(true);
      const bulk=body.querySelector('.bulk-export-panel')?.cloneNode(true);
      const diagnostics=[...body.children].filter(x=>x.matches?.('.official-diagnostics,.official-template-diagnostics')).map(x=>x.cloneNode(true));
      const frag=document.createDocumentFragment();
      if(intro)frag.appendChild(intro);if(modes)frag.appendChild(modes);if(summary)frag.appendChild(summary);
      let tmp=document.createElement('div');tmp.innerHTML=recipientHTML();frag.appendChild(tmp.firstElementChild);
      if(bulk){bulk.classList.add('v15721-section','v15721-addressbook');bulk.dataset.role='addressbook';bulk.classList.toggle('is-disabled',recipientMode()!=='addressbook');frag.appendChild(bulk)}
      frag.appendChild(packageNode());
      tmp=document.createElement('div');tmp.innerHTML=attachmentHTML();frag.appendChild(tmp.firstElementChild);
      tmp=document.createElement('div');tmp.innerHTML=outputHTML();frag.appendChild(tmp.firstElementChild);
      diagnostics.forEach(x=>frag.appendChild(x));
      const footer=document.createElement('div');footer.className='v15721-footer';footer.innerHTML=`<button type="button" class="btn light" ${activeExportMode==='combined'?'':'disabled'} onclick="previewCombinedPhase3()">PDF-Vorschau</button><button type="button" class="btn" onclick="runSelectedExport()">Export erstellen</button><button type="button" class="btn secondary" onclick="closeModal()">Schließen</button>`;frag.appendChild(footer);
      body.replaceChildren(frag);body.dataset.v15721Export='1';
      body.querySelector('[data-role="attachment-output"]')?.addEventListener('change',e=>{const r=e.target.closest('input[name="documentAttachmentExportStyleV15721"]');if(!r)return;state.ui=state.ui||{};state.ui.documentAttachmentExportStyles=state.ui.documentAttachmentExportStyles||{};state.ui.documentAttachmentExportStyles[currentReport]=r.value==='separate'?'separate':'combined';saveState();body.querySelectorAll('.document-attachment-export-option').forEach(x=>x.classList.toggle('selected',!!x.querySelector('input:checked')))});
      if(typeof window.bulkExportControl==='function'&&recipientMode()==='addressbook')setTimeout(()=>window.bulkExportControl(),0);
    }finally{busy=false}
  }
  function schedule(force=false){if(queued)return;queued=true;setTimeout(()=>{queued=false;rebuild(force)},0)}
  window.renderExportDialog=function(){const r=priorRender.apply(this,arguments);schedule(true);setTimeout(()=>rebuild(true),80);setTimeout(()=>rebuild(false),220);return r};
  try{renderExportDialog=window.renderExportDialog}catch(_e){}
  /* V1.57.23: permanenter DOM-Beobachter entfernt, da er sich bei der eigenen Sortierung erneut auslöste. */
  document.title=document.title.replace(/v1\.57\.\d+\b/,'v1.57.21');
  console.info('Version 1.57.21: Exportdialog vollständig dedupliziert und in fester Reihenfolge aufgebaut.');
})();
