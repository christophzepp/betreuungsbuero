
(function(){
  const oldRender=window.renderExportDialog;
  let repairing=false,scheduled=false;
  const ACCEPT='.pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.odp,.rtf,.txt,.csv';
  function mode(){return (window.__unifiedExportRecipientMode||{})[currentReport]||'addressbook'}
  function archiveOptions(){return `<option value="">Archivierte Fassung auswählen …</option>${(state.archives||[]).map(a=>`<option value="${escAttr(a.id)}">${esc(REPORTS.find(r=>r.id===a.reportId)?.title||'Dokument')} · ${esc(fmtDEDate(a.archivedAt||''))}</option>`).join('')}`}
  function kind(m){return m.archiveId?'Archivfassung':m.kind==='image'?'Bild':m.kind==='pdf'?'PDF':'Datei'}
  function attachmentBox(){
    const list=state.ui?.documentAttachments?.[currentReport]||[];
    const ext=list.filter(x=>!x.archiveId).map(x=>x.name).filter(Boolean);
    return `<section class="v15720-export-section" id="v15720Attachments"><h4>Anlagen</h4><div class="v15720-attachment-sources"><div class="v15720-source-row"><div class="file-display" title="${escAttr(ext.join(', '))}">${ext.length?esc(ext.join(', ')):'Noch keine externe Datei ausgewählt'}</div><label class="btn light">Dateien hinzufügen<input type="file" accept="${ACCEPT}" multiple hidden onchange="addDocumentAttachments(this)"></label></div>
      ${window.__dokExplorerZeile('v15720-source-row')}<div class="v15720-source-row"><select id="documentArchiveAttachmentSelect">${archiveOptions()}</select><button type="button" class="btn light" onclick="addArchiveDocumentAttachment()">Archivfassung hinzufügen</button></div>${window.__caseFotoSourceRow('v15720-source-row')}
      ${window.__ausweisSourceRow('v15720-source-row')}</div>${list.length?`<div class="export-attachment-order-list">${list.map((m,i)=>`<div class="export-attachment-order-item"><div class="meta"><strong>${esc(m.name||'Anlage')}</strong><small>${i+1}. Anlage · ${esc(kind(m))}</small></div><div class="export-attachment-order-actions"><button type="button" title="Nach oben" ${i===0?'disabled':''} onclick="moveExportAttachment('${escAttr(m.id)}',-1)">↑</button><button type="button" title="Nach unten" ${i===list.length-1?'disabled':''} onclick="moveExportAttachment('${escAttr(m.id)}',1)">↓</button><button type="button" class="danger" title="Entfernen" onclick="removeDocumentAttachment('${escAttr(m.id)}')">×</button></div></div>`).join('')}</div>`:'<div class="export-attachment-empty">Noch keine Anlagen ausgewählt.</div>'}</section>`;
  }
  function outputBox(){
    const list=state.ui?.documentAttachments?.[currentReport]||[];
    const style=state.ui?.documentAttachmentExportStyles?.[currentReport]==='separate'?'separate':'combined';
    const archives=list.filter(x=>x.archiveId).length, mergeable=list.filter(x=>x.archiveId||x.kind==='pdf'||x.kind==='image').length;
    return `<section class="document-attachment-export-panel v15720-export-section" id="v15720AttachmentOutput"><h4>Ausgabe der Anlagen</h4><p>Lege fest, ob kompatible Anlagen an die erzeugte PDF angefügt oder Hauptdokument und Anlagen getrennt in einem ZIP-Paket ausgegeben werden.</p><div class="document-attachment-export-options"><label class="document-attachment-export-option ${style==='combined'?'selected':''}"><input type="radio" name="documentAttachmentExportStyleV15720" value="combined" ${style==='combined'?'checked':''}><span><strong>Gemeinsame PDF / gemeinsames Paket</strong><small>PDFs, Bilder und Archivfassungen werden in der festgelegten Reihenfolge angefügt.</small></span></label><label class="document-attachment-export-option ${style==='separate'?'selected':''}"><input type="radio" name="documentAttachmentExportStyleV15720" value="separate" ${style==='separate'?'checked':''}><span><strong>Getrennte Dateien</strong><small>Hauptdokument und Anlagen werden gemeinsam als ZIP ausgegeben und bleiben darin eigenständige Dateien.</small></span></label></div><div class="document-attachment-export-summary">${list.length} Anlage(n) · ${archives} Archivfassung(en) · ${mergeable} PDF-kompatibel</div></section>`;
  }
  function recipientChoice(){
    const m=mode();
    return `<section class="v15720-export-section" id="v15720Recipient"><h4>Empfängerauswahl</h4><div class="unified-recipient-choice"><label class="${m==='addressbook'?'active':''}"><input type="radio" name="v15720Recipient" ${m==='addressbook'?'checked':''} onchange="setUnifiedExportRecipientMode('addressbook')">Adressbuch</label><label class="${m==='court'?'active':''}"><input type="radio" name="v15720Recipient" ${m==='court'?'checked':''} onchange="setUnifiedExportRecipientMode('court')">Betreuungsgericht (Stammdaten)</label><label class="${m==='blank'?'active':''}"><input type="radio" name="v15720Recipient" ${m==='blank'?'checked':''} onchange="setUnifiedExportRecipientMode('blank')">Kein Empfänger (leeres Adressfeld)</label></div></section>`;
  }
  function packageBox(){
    const host=document.createElement('div');host.innerHTML=phase3CombinedBoxHTML();const root=host.firstElementChild;
    root.querySelectorAll('.phase3-add-row').forEach(n=>n.remove());
    [...root.querySelectorAll('h4')].filter(x=>/Enthaltene Dokumente/i.test(x.textContent||'')).forEach(x=>x.remove());
    root.classList.add('v15720-export-section','v15720-package');root.classList.remove('unified-export-section');
    const h=root.querySelector(':scope > h4');if(h)h.textContent='Anschreiben und PDF-Paket';
    if(activeExportMode!=='combined'&&activeExportMode!=='letterhead')root.classList.add('disabled');
    return root.outerHTML;
  }
  function removeEveryLegacy(body){
    body.querySelectorAll('#unifiedExportAttachments,#exportAttachmentManager,.export-attachment-manager,#documentAttachmentExportPanel,#v15720Attachments,#v15720AttachmentOutput,#v15720Recipient,.unified-export-section,.v15720-export-footer').forEach(n=>n.remove());
    body.querySelectorAll('.phase3-add-row').forEach(n=>n.remove());
    body.querySelectorAll('.button-row,.phase3-footer-actions,.unified-export-footer').forEach(n=>n.remove());
  }
  function repair(){
    if(repairing)return;const body=document.getElementById('modalBody'),title=document.getElementById('modalTitle');
    if(!body||!/^Export:/i.test(title?.textContent||''))return;
    repairing=true;
    try{
      const intro=[...body.children].find(x=>x.tagName==='P');
      const modes=body.querySelector('.export-dialog-modes');
      const summary=body.querySelector('.export-summary');
      const bulk=body.querySelector('.bulk-export-panel');
      const diagnostics=[...body.children].filter(x=>x!==intro&&x!==modes&&x!==summary&&x!==bulk&&!x.matches('.phase3-box,.unified-export-section,.v15720-export-section,.document-attachment-export-panel,.export-attachment-manager,#exportAttachmentManager,#unifiedExportAttachments,.button-row,.phase3-footer-actions,.unified-export-footer'));
      removeEveryLegacy(body);
      const frag=document.createDocumentFragment();
      if(intro)frag.appendChild(intro);if(modes)frag.appendChild(modes);if(summary)frag.appendChild(summary);
      let t=document.createElement('div');t.innerHTML=recipientChoice();frag.appendChild(t.firstElementChild);
      if(bulk){bulk.classList.add('v15720-export-section','v15720-addressbook');bulk.classList.toggle('disabled',mode()!=='addressbook');frag.appendChild(bulk)}
      t=document.createElement('div');t.innerHTML=packageBox();frag.appendChild(t.firstElementChild);
      t=document.createElement('div');t.innerHTML=attachmentBox();frag.appendChild(t.firstElementChild);
      t=document.createElement('div');t.innerHTML=outputBox();frag.appendChild(t.firstElementChild);
      diagnostics.forEach(x=>frag.appendChild(x));
      const footer=document.createElement('div');footer.className='v15720-export-footer';footer.innerHTML=`<button type="button" class="btn light" ${activeExportMode==='combined'?'':'disabled'} onclick="previewCombinedPhase3()">PDF-Vorschau</button><button type="button" class="btn" onclick="runSelectedExport()">Export erstellen</button><button type="button" class="btn secondary" onclick="closeModal()">Schließen</button>`;frag.appendChild(footer);
      body.replaceChildren(frag);
      body.querySelector('#v15720AttachmentOutput')?.addEventListener('change',e=>{const r=e.target.closest('input[name="documentAttachmentExportStyleV15720"]');if(!r)return;state.ui=state.ui||{};state.ui.documentAttachmentExportStyles=state.ui.documentAttachmentExportStyles||{};state.ui.documentAttachmentExportStyles[currentReport]=r.value==='separate'?'separate':'combined';saveState();body.querySelectorAll('.document-attachment-export-option').forEach(x=>x.classList.toggle('selected',!!x.querySelector('input:checked')))});
      if(typeof window.bulkExportControl==='function'&&mode()==='addressbook')setTimeout(()=>window.bulkExportControl(),0);
    }finally{repairing=false}
  }
  function schedule(){if(scheduled)return;scheduled=true;setTimeout(()=>{scheduled=false;repair()},60)}
  window.renderExportDialog=function(){const r=oldRender.apply(this,arguments);schedule();setTimeout(repair,160);return r};
  try{renderExportDialog=window.renderExportDialog}catch(_e){}
  document.title=document.title.replace(/v1\.57\.\d+\b/,'v1.57.20');
  console.info('Version 1.57.20: Exportdialog eindeutig geordnet; Anlagen und Ausgabesteuerung jeweils einmal.');
})();
