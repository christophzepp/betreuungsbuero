
(function(){
  const legacyAddExternal=window.addDocumentAttachments;
  const ACCEPT='.pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.odp,.rtf,.txt,.csv';

  function exportOpen(){
    const modal=document.getElementById('modal');
    return !!(modal && !modal.classList.contains('hidden') && /^Export:/i.test(document.getElementById('modalTitle')?.textContent||''));
  }
  function box(){return document.querySelector('#modal .modal-box')}
  function list(){
    state.ui=state.ui||{};
    state.ui.documentAttachments=state.ui.documentAttachments||{};
    return state.ui.documentAttachments[currentReport]||(state.ui.documentAttachments[currentReport]=[]);
  }
  function kind(m){return m.source==='dokuPhoto'?'Doku-Foto':m.archiveId||m.source==='archive'?'Archivfassung':m.kind==='image'?'Bild':m.kind==='pdf'?'PDF':'Datei'}
  function activeServerCaseForDokuPhotoV166(){
    try{return String(window.__activeServerCaseId||'')}catch(_e){return ''}
  }
  function dokuPhotoAttachmentOptionsV166(){
    const entries=state.caseData&&Array.isArray(state.caseData.documentationEntries)?state.caseData.documentationEntries:[];
    const used=new Set(list().filter(m=>m.source==='dokuPhoto').map(m=>String(m.photoKey||'')));
    const out=[];
    entries.forEach((e,ei)=>{
      (Array.isArray(e.photos)?e.photos:[]).forEach((p,pi)=>{
        const key=[e.id||ei,p.id||pi,p.filename||''].join('::');
        if(used.has(key))return;
        const dt=(window.__dokuDatum?window.__dokuDatum(e):(e.date||e.year||''))||'ohne Datum';
        out.push({key,entry:e,photo:p,label:`${dt} · ${p.filename||'Foto'}`});
      });
    });
    return '<option value="">Foto aus Falldokumentation auswählen …</option>'+out.map(o=>`<option value="${escAttr(o.key)}">${esc(o.label)}</option>`).join('');
  }
  function dokuPhotoAttachmentByKeyV166(key){
    const entries=state.caseData&&Array.isArray(state.caseData.documentationEntries)?state.caseData.documentationEntries:[];
    for(let ei=0;ei<entries.length;ei++){
      const e=entries[ei]||{},photos=Array.isArray(e.photos)?e.photos:[];
      for(let pi=0;pi<photos.length;pi++){
        const p=photos[pi]||{},k=[e.id||ei,p.id||pi,p.filename||''].join('::');
        if(k===key)return {entry:e,photo:p,key:k};
      }
    }
    return null;
  }
  function archiveOptionsLocal(){
    const used=new Set(list().filter(m=>m.source==='archive'||m.archiveId).map(m=>String(m.archiveId)));
    const options=(state.archives||[]).filter(a=>!used.has(String(a.id))).map(a=>{
      const title=REPORTS.find(r=>r.id===a.reportId)?.title||'Dokument';
      let date='';try{date=new Date(a.archivedAt||0).toLocaleDateString('de-DE')}catch(_e){}
      return `<option value="${escAttr(a.id)}">${esc(title)}${date?' · '+esc(date):''}</option>`;
    }).join('');
    return `<option value="">Archivierte Fassung auswählen …</option>${options}`;
  }
  function contentHTML(){
    const items=list();
    const external=items.filter(m=>m.source!=='archive'&&!m.archiveId).map(m=>m.name||'Anlage');
    return `<h4>Anlagen</h4>
      <div class="v15720-attachment-sources">
        <div class="v15720-source-row">
          <div class="file-display" title="${escAttr(external.join(', '))}">${external.length?esc(external.join(', ')):'Noch keine externe Datei ausgewählt'}</div>
          <label class="btn light">Dateien hinzufügen<input type="file" accept="${ACCEPT}" multiple hidden onchange="addDocumentAttachments(this)"></label>
        </div>
      ${window.__dokExplorerZeile('v15720-source-row')}
        <div class="v15720-source-row">
          <select id="documentArchiveAttachmentSelect">${archiveOptionsLocal()}</select>
          <button type="button" class="btn light" onclick="addArchiveDocumentAttachment()">Archivfassung hinzufügen</button>
        </div>
        <div class="v15720-source-row">
          <select id="dokuPhotoAttachmentSelect">${dokuPhotoAttachmentOptionsV166()}</select>
          <button type="button" class="btn light" onclick="addDokuPhotoDocumentAttachment()">Doku-Foto hinzufügen</button>
        </div>
        ${window.__caseFotoSourceRow('v15720-source-row')}
      ${window.__ausweisSourceRow('v15720-source-row')}
      </div>
      ${items.length?`<div class="export-attachment-order-list">${items.map((m,i)=>`<div class="export-attachment-order-item"><div class="meta"><strong>${esc(m.name||'Anlage')}</strong><small>${i+1}. Anlage · ${esc(kind(m))}</small></div><div class="export-attachment-order-actions"><button type="button" title="Nach oben" ${i===0?'disabled':''} onclick="moveExportAttachment('${escAttr(m.id)}',-1)">↑</button><button type="button" title="Nach unten" ${i===items.length-1?'disabled':''} onclick="moveExportAttachment('${escAttr(m.id)}',1)">↓</button><button type="button" class="danger" title="Entfernen" onclick="removeDocumentAttachment('${escAttr(m.id)}')">×</button></div></div>`).join('')}</div>`:'<div class="export-attachment-empty">Noch keine Anlagen ausgewählt.</div>'}`;
  }
  function updateOutputSummary(){
    const items=list();
    const archives=items.filter(m=>m.source==='archive'||m.archiveId).length;
    const mergeable=items.filter(m=>m.kind==='pdf'||m.kind==='image'||m.source==='archive'||m.archiveId).length;
    const summary=document.querySelector('#modalBody[data-v15721-export="1"] > [data-role="attachment-output"] .document-attachment-export-summary');
    if(summary)summary.textContent=`${items.length} Anlage(n) · ${archives} Archivfassung(en) · ${mergeable} PDF-kompatibel`;
  }
  function refreshInPlace(savedTop){
    if(!exportOpen())return;
    const scroller=box();
    const section=document.querySelector('#modalBody[data-v15721-export="1"] > [data-role="attachments"]');
    if(!section)return;
    try{scroller?.focus?.({preventScroll:true})}catch(_e){}
    section.innerHTML=contentHTML();
    updateOutputSummary();
    if(scroller){
      scroller.scrollTop=savedTop;
      requestAnimationFrame(()=>{scroller.scrollTop=savedTop});
    }
  }
  async function withoutFullRender(fn){
    const scroller=box(),top=scroller?.scrollTop||0;
    const savedWindow=window.renderExportDialog;
    let savedGlobal;
    try{savedGlobal=renderExportDialog}catch(_e){}
    const noop=function(){};
    window.renderExportDialog=noop;
    try{renderExportDialog=noop}catch(_e){}
    try{return await fn()}
    finally{
      window.renderExportDialog=savedWindow;
      try{renderExportDialog=savedGlobal||savedWindow}catch(_e){}
      refreshInPlace(top);
    }
  }

  /* Externe Dateien benötigen weiterhin die vorhandene Datei-/Byte-Verarbeitung,
     aber der vollständige Exportdialog-Neuaufbau wird gezielt unterdrückt. */
  window.addDocumentAttachments=async function(input){
    if(!exportOpen())return legacyAddExternal.apply(this,arguments);
    return withoutFullRender(()=>legacyAddExternal.apply(this,arguments));
  };

  window.addArchiveDocumentAttachment=function(){
    if(!exportOpen())return;
    const scroller=box(),top=scroller?.scrollTop||0;
    const id=document.getElementById('documentArchiveAttachmentSelect')?.value;
    if(!id){toast('Bitte zunächst eine Archivfassung auswählen.');return}
    const a=(state.archives||[]).find(x=>String(x.id)===String(id));
    if(!a){toast('Die ausgewählte Archivfassung wurde nicht gefunden.');return}
    const items=list();
    if(items.some(m=>(m.source==='archive'||m.archiveId)&&String(m.archiveId)===String(id))){toast('Diese Archivfassung ist bereits als Anlage enthalten.');return}
    const uid=(crypto.randomUUID?crypto.randomUUID():`att-${Date.now()}-${Math.random().toString(16).slice(2)}`);
    const title=REPORTS.find(r=>r.id===a.reportId)?.title||'Dokument';
    let date='';try{date=new Date(a.archivedAt||0).toLocaleDateString('de-DE')}catch(_e){}
    items.push({id:uid,source:'archive',archiveId:a.id,reportId:a.reportId,archivedAt:a.archivedAt,name:`${title} – Archiv ${date}`,kind:'archive'});
    saveState();refreshInPlace(top);toast('Archivfassung wurde als Anlage hinzugefügt.');
  };
  window.addDokuPhotoDocumentAttachment=function(){
    if(!exportOpen())return;
    const scroller=box(),top=scroller?.scrollTop||0;
    const key=document.getElementById('dokuPhotoAttachmentSelect')?.value;
    if(!key){toast('Bitte zunächst ein Foto aus der Falldokumentation auswählen.');return}
    const found=dokuPhotoAttachmentByKeyV166(key);
    if(!found){toast('Das ausgewählte Doku-Foto wurde nicht gefunden.');return}
    const items=list();
    if(items.some(m=>m.source==='dokuPhoto'&&String(m.photoKey)===String(key))){toast('Dieses Doku-Foto ist bereits als Anlage enthalten.');return}
    const uid=(crypto.randomUUID?crypto.randomUUID():`att-${Date.now()}-${Math.random().toString(16).slice(2)}`);
    const e=found.entry,p=found.photo,serverCaseId=activeServerCaseForDokuPhotoV166();
    const url=(!p.dataUrl&&serverCaseId&&e.id&&p.id)?`/api/cases/${encodeURIComponent(serverCaseId)}/doku-entries/${encodeURIComponent(e.id)}/photos/${encodeURIComponent(p.id)}?download=1`:'';
    items.push({id:uid,source:'dokuPhoto',photoKey:key,entryId:e.id||'',photoId:p.id||'',name:p.filename||'Doku-Foto.jpg',size:p.size||0,type:p.mimeType||'image/jpeg',mimeType:p.mimeType||'image/jpeg',kind:'image',dataUrl:p.dataUrl||'',url});
    saveState();refreshInPlace(top);toast('Doku-Foto wurde als Anlage hinzugefügt.');
  };

  window.removeDocumentAttachment=function(id){
    if(!exportOpen())return;
    const scroller=box(),top=scroller?.scrollTop||0;
    state.ui.documentAttachments[currentReport]=list().filter(m=>m.id!==id);
    saveState();refreshInPlace(top);
  };

  window.moveExportAttachment=function(id,dir){
    if(!exportOpen())return;
    const scroller=box(),top=scroller?.scrollTop||0;
    const items=list(),i=items.findIndex(x=>x.id===id),j=i+Number(dir||0);
    if(i<0||j<0||j>=items.length)return;
    [items[i],items[j]]=[items[j],items[i]];
    saveState();refreshInPlace(top);
  };

  try{addDocumentAttachments=window.addDocumentAttachments}catch(_e){}
  try{addArchiveDocumentAttachment=window.addArchiveDocumentAttachment}catch(_e){}
  try{addDokuPhotoDocumentAttachment=window.addDokuPhotoDocumentAttachment}catch(_e){}
  try{removeDocumentAttachment=window.removeDocumentAttachment}catch(_e){}
  try{moveExportAttachment=window.moveExportAttachment}catch(_e){}

  document.title=document.title.replace(/v1\.57\.\d+\b/,'v1.57.28');
  console.info('Version 1.57.28: Anlagen im Exportdialog werden ohne vollständigen Dialog-Neuaufbau aktualisiert.');
})();
