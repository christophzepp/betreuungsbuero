
/* Version 1.47 – Dokumentübergreifende Anlagen aus externen Dateien und Archivfassungen */
(()=>{
  if(window.__documentAttachmentsV147)return;
  window.__documentAttachmentsV147=true;
  const ACCEPT='.pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.odp,.rtf,.txt,.csv,application/pdf,image/png,image/jpeg,image/webp,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation,text/plain,text/csv';
  const sessionFiles=window.documentAttachmentFiles instanceof Map?window.documentAttachmentFiles:new Map();
  window.documentAttachmentFiles=sessionFiles;

  function ensureStorage(){
    state.ui=state.ui||{};
    state.ui.documentAttachments=state.ui.documentAttachments&&typeof state.ui.documentAttachments==='object'?state.ui.documentAttachments:{};
    state.ui.documentAttachmentExportStyles=state.ui.documentAttachmentExportStyles&&typeof state.ui.documentAttachmentExportStyles==='object'?state.ui.documentAttachmentExportStyles:{};
  }
  function reportId(){return typeof currentReport==='string'&&currentReport?currentReport:'initial'}
  function metas(id=reportId()){
    ensureStorage();
    state.ui.documentAttachments[id]=Array.isArray(state.ui.documentAttachments[id])?state.ui.documentAttachments[id]:[];
    return state.ui.documentAttachments[id];
  }
  function styleFor(id=reportId()){
    ensureStorage();
    return state.ui.documentAttachmentExportStyles[id]==='separate'?'separate':'combined';
  }
  function setStyle(value,id=reportId()){
    ensureStorage();state.ui.documentAttachmentExportStyles[id]=value==='separate'?'separate':'combined';saveState();
  }
  function uid(){return crypto.randomUUID?crypto.randomUUID():`att-${Date.now()}-${Math.random().toString(16).slice(2)}`}
  function formatBytes(n){n=Number(n)||0;const u=['B','KB','MB','GB'];let i=0;while(n>=1024&&i<u.length-1){n/=1024;i++}return `${n.toFixed(i?1:0)} ${u[i]}`}
  function extOf(name){return (String(name||'').split('.').pop()||'').toLowerCase()}
  function kindOf(ext){return ext==='pdf'?'pdf':/^(png|jpg|jpeg|webp)$/.test(ext)?'image':'file'}
  function reportTitle(id){return REPORTS.find(r=>r.id===id)?.title||id||'Dokument'}
  function archiveDate(v){try{return new Date(v).toLocaleDateString('de-DE')}catch(_e){return ''}}
  function safeNameLocal(v){return String(v||'Anlage').replace(/[\\/:*?"<>|]+/g,' ').replace(/\s+/g,' ').trim().slice(0,110)||'Anlage'}

  function migrateFreeDocument(){
    ensureStorage();
    const target=metas('free_document');
    const known=new Set(target.map(x=>x.id));
    const old=Array.isArray(state.ui.freeDocumentAttachments)?state.ui.freeDocumentAttachments:[];
    for(const m of old){if(known.has(m.id))continue;target.push({...m,source:'external'});known.add(m.id)}
    if(window.freeDocumentAttachmentFiles instanceof Map){for(const [id,f] of window.freeDocumentAttachmentFiles)if(!sessionFiles.has(id))sessionFiles.set(id,f)}
  }
  migrateFreeDocument();

  function archiveOptions(id=reportId()){
    const used=new Set(metas(id).filter(m=>m.source==='archive').map(m=>String(m.archiveId)));
    const list=[...(state.archives||[])].sort((a,b)=>new Date(b.archivedAt||0)-new Date(a.archivedAt||0));
    const opts=list.filter(a=>!used.has(String(a.id))).map(a=>{
      const d=reportTitle(a.reportId),date=archiveDate(a.archivedAt),period=[a.periodFrom,a.periodTo].filter(Boolean).join('–');
      return `<option value="${escAttr(a.id)}">${esc(d)}${date?' · '+esc(date):''}${period?' · '+esc(period):''}</option>`;
    }).join('');
    return `<option value="">Archivierte Version auswählen …</option>${opts}`;
  }
  function fileAvailable(m){return m.source==='archive'||m.source==='dokuPhoto'||sessionFiles.has(m.id)}
  function typeLabel(m){if(m.source==='archive')return 'Archivierte Dokumentfassung';if(m.source==='dokuPhoto')return 'Foto aus Falldokumentation';if(m.kind==='pdf')return 'PDF';if(m.kind==='image')return 'Bild';return 'Originaldatei'}
  function listHtml(id=reportId()){
    const list=metas(id);
    if(!list.length)return '<div class="document-attachment-empty">Noch keine Anlagen ausgewählt.</div>';
    return list.map(m=>{
      const available=fileAvailable(m),meta=m.source==='archive'?`${reportTitle(m.reportId)} · archiviert am ${archiveDate(m.archivedAt)}`:`${typeLabel(m)} · ${formatBytes(m.size)}${available?'':' · nach Browserneustart erneut auswählen'}`;
      return `<div class="document-attachment-item"><div><strong>${esc(m.name||'Anlage')}</strong><small>${esc(meta)}</small></div><div class="document-attachment-item-actions">${available?`<button type="button" onclick="downloadDocumentAttachment('${escAttr(m.id)}')">Herunterladen</button>`:''}<button type="button" class="danger" onclick="removeDocumentAttachment('${escAttr(m.id)}')">Entfernen</button></div></div>`;
    }).join('');
  }
  function panelHtml(id=reportId()){
    const archives=(state.archives||[]).length>0;
    return `<section class="document-attachments-panel no-print" id="documentAttachmentsPanel"><div class="document-attachments-panel-header"><div><h2>Anlagen</h2><p>Externe Dateien und bereits archivierte Dokumentfassungen können jedem Dokument als Anlagen zugeordnet werden. Die Ausgabeart wird später im Exportdialog gewählt.</p></div><div class="document-attachments-actions"><label class="btn light" style="display:inline-flex;align-items:center;gap:7px">Externe Dateien auswählen<input type="file" accept="${ACCEPT}" multiple hidden onchange="addDocumentAttachments(this)"></label><button type="button" class="btn light" title="Datei aus dem Datei-Explorer der Software übernehmen" onclick="window.__dokDateiNeben(this,'Als Anlage übernehmen')">Aus Datei-Explorer</button><button type="button" class="btn light" onclick="downloadAllDocumentAttachments()">Alle Anlagen herunterladen</button></div></div><div class="document-attachments-archive-row"><select id="documentArchiveAttachmentSelect" ${archives?'':'disabled'}>${archiveOptions(id)}</select><button type="button" class="btn light" ${archives?'':'disabled'} onclick="addArchiveDocumentAttachment()">Archivfassung hinzufügen</button></div><div class="document-attachments-list" id="documentAttachmentsList">${listHtml(id)}</div><div class="document-attachments-note">Externe Dateiinhalte bleiben aus Datenschutzgründen nur in der aktuellen Browsersitzung verfügbar und müssen nach einem Neustart erneut ausgewählt werden. Archivierte Fassungen bleiben dauerhaft auswählbar und werden beim Export neu als PDF erzeugt.</div></section>`;
  }
  function renderPanel(){
    document.querySelectorAll('#freeDocumentAttachments').forEach(el=>el.remove());
    const container=document.getElementById('reportContainer');if(!container||!document.getElementById('printArea'))return;
    document.getElementById('documentAttachmentsPanel')?.remove();
    container.insertAdjacentHTML('beforeend',panelHtml());
  }
  function refreshPanel(){const list=document.getElementById('documentAttachmentsList');if(list)list.innerHTML=listHtml();const sel=document.getElementById('documentArchiveAttachmentSelect');if(sel)sel.innerHTML=archiveOptions()}

  window.addDocumentAttachments=async function(input){
    const files=[...(input?.files||[])];if(!files.length)return;
    const list=metas(),supported=/\.(pdf|png|jpe?g|webp|docx?|xlsx?|pptx?|odt|ods|odp|rtf|txt|csv)$/i;let added=0;
    for(const file of files){
      if(!supported.test(file.name||'')){toast(`„${file.name}“ wird als Anlage nicht unterstützt.`);continue}
      const id=uid(),bytes=new Uint8Array(await file.arrayBuffer()),ext=extOf(file.name),kind=kindOf(ext);let pages=null;
      if(kind==='pdf'){try{pages=(await PDFLib.PDFDocument.load(bytes,{ignoreEncryption:true})).getPageCount()}catch(_e){toast(`„${file.name}“ konnte nicht als PDF gelesen werden.`);continue}}
      sessionFiles.set(id,{name:file.name,size:file.size,bytes,pages,type:file.type||'',kind,ext});
      list.push({id,source:'external',name:file.name,size:file.size,type:file.type||'',pages,kind,ext});added++;
    }
    saveState();refreshPanel();input.value='';toast(`${added} Anlage(n) übernommen.`);
  };
  window.addArchiveDocumentAttachment=function(){
    const id=document.getElementById('documentArchiveAttachmentSelect')?.value;if(!id){toast('Bitte zunächst eine Archivfassung auswählen.');return}
    const a=(state.archives||[]).find(x=>String(x.id)===String(id));if(!a){toast('Die ausgewählte Archivfassung wurde nicht gefunden.');return}
    const list=metas();if(list.some(m=>m.source==='archive'&&String(m.archiveId)===String(id))){toast('Diese Archivfassung ist bereits als Anlage enthalten.');return}
    list.push({id:uid(),source:'archive',archiveId:a.id,reportId:a.reportId,archivedAt:a.archivedAt,name:`${reportTitle(a.reportId)} – Archiv ${archiveDate(a.archivedAt)}`,kind:'archive'});
    saveState();refreshPanel();toast('Archivfassung wurde als Anlage hinzugefügt.');
  };
  window.removeDocumentAttachment=function(id){const rid=reportId();state.ui.documentAttachments[rid]=metas(rid).filter(m=>m.id!==id);sessionFiles.delete(id);saveState();refreshPanel()};

  async function archivePdf(m){
    const a=(state.archives||[]).find(x=>String(x.id)===String(m.archiveId));if(!a)throw new Error(`Archivfassung „${m.name||m.archiveId}“ wurde nicht gefunden.`);
    const c={id:`archive:${a.id}`,type:'archive',reportId:a.reportId,archiveId:a.id,data:a.data,label:reportTitle(a.reportId),meta:`Archivstand vom ${archiveDate(a.archivedAt)}`,enabled:true};
    const bytes=await phase3ComponentBytes(c,phase3Config(a.reportId));if(!bytes)throw new Error(`Archivfassung „${m.name}“ konnte nicht als PDF erzeugt werden.`);
    return {name:`${safeNameLocal(m.name||reportTitle(a.reportId))}.pdf`,bytes:new Uint8Array(bytes),kind:'pdf',source:'archive'};
  }
  async function materialize(m){
    if(m.source==='archive')return archivePdf(m);
    if(m.source==='dokuPhoto'){
      let bytes=null,type=m.type||m.mimeType||'image/jpeg';
      if(m.dataUrl){
        const b64=String(m.dataUrl).split(',')[1]||'';
        const bin=atob(b64);bytes=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);
      }else if(m.url){
        const res=await fetch(m.url,{credentials:'same-origin'});if(!res.ok)throw new Error(`Doku-Foto „${m.name||'Foto'}“ konnte nicht geladen werden.`);
        bytes=new Uint8Array(await res.arrayBuffer());type=res.headers.get('Content-Type')||type;
      }
      if(!bytes)throw new Error(`Doku-Foto „${m.name||'Foto'}“ ist nicht verfügbar.`);
      return {name:m.name||'Doku-Foto.jpg',bytes,kind:'image',source:'dokuPhoto',type,ext:extOf(m.name)||'jpg'};
    }
    const f=sessionFiles.get(m.id);if(!f?.bytes)throw new Error(`Die Anlage „${m.name}“ ist nach dem Browserneustart nicht mehr verfügbar. Bitte wähle sie erneut aus.`);
    return {name:m.name||f.name||'Anlage',bytes:f.bytes instanceof Uint8Array?f.bytes:new Uint8Array(f.bytes),kind:f.kind||m.kind||kindOf(f.ext||m.ext),source:'external',type:f.type||m.type||'',ext:f.ext||m.ext||extOf(m.name)};
  }
  async function materializeAll(id=reportId()){const out=[];for(const m of metas(id))out.push(await materialize(m));return out}
  window.__docAttMaterializeAll=materializeAll;

  function triggerDownload(bytes,name,type='application/octet-stream'){const url=URL.createObjectURL(new Blob([bytes],{type})),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),3000)}
  function makeZip(entries){if(typeof phase4ZipStore==='function')return phase4ZipStore(entries.map(e=>({name:safeNameLocal(e.name),data:e.bytes})));throw new Error('ZIP-Funktion ist nicht verfügbar.')}
  function downloadZip(entries,name){const zip=makeZip(entries);triggerDownload(zip,name,'application/zip')}
  window.downloadDocumentAttachment=async function(id){try{const m=metas().find(x=>x.id===id);if(!m)return;const e=await materialize(m);triggerDownload(e.bytes,e.name,e.kind==='pdf'?'application/pdf':e.type||'application/octet-stream')}catch(e){toast('Anlage konnte nicht heruntergeladen werden: '+(e.message||e))}};
  window.downloadAllDocumentAttachments=async function(){try{const entries=await materializeAll();if(!entries.length){toast('Keine Anlagen vorhanden.');return}downloadZip(entries,`${safeNameLocal(exportBaseName(reportId()))} – Anlagen.zip`);toast(`${entries.length} Anlage(n) wurden als ZIP-Paket ausgegeben.`)}catch(e){toast('Anlagen konnten nicht ausgegeben werden: '+(e.message||e))}};

  async function imagePdf(entry){
    const out=await PDFLib.PDFDocument.create();let img;
    if(/jpe?g/i.test(entry.ext||extOf(entry.name)))img=await out.embedJpg(entry.bytes);else{
      let bytes=entry.bytes;
      if(/webp/i.test(entry.ext||extOf(entry.name))){const blob=new Blob([entry.bytes],{type:'image/webp'}),url=URL.createObjectURL(blob);try{const im=await new Promise((res,rej)=>{const x=new Image();x.onload=()=>res(x);x.onerror=rej;x.src=url});const canvas=document.createElement('canvas');canvas.width=im.naturalWidth;canvas.height=im.naturalHeight;canvas.getContext('2d').drawImage(im,0,0);const b=await new Promise(res=>canvas.toBlob(res,'image/png',.92));bytes=new Uint8Array(await b.arrayBuffer())}finally{URL.revokeObjectURL(url)}}
      img=await out.embedPng(bytes);
    }
    const page=out.addPage([595.28,841.89]),d=img.scale(1),scale=Math.min(523/d.width,770/d.height,1),w=d.width*scale,h=d.height*scale;page.drawImage(img,{x:(595.28-w)/2,y:(841.89-h)/2,width:w,height:h});return new Uint8Array(await out.save({useObjectStreams:false}));
  }
  async function mergeBaseAndAttachments(baseBytes,entries){
    const out=await PDFLib.PDFDocument.load(baseBytes,{ignoreEncryption:true}),parts=[],originals=[];
    for(const e of entries){
      try{
        let bytes=null;if(e.kind==='pdf')bytes=e.bytes;else if(e.kind==='image')bytes=await imagePdf(e);else{originals.push(e);continue}
        const src=await PDFLib.PDFDocument.load(bytes,{ignoreEncryption:true}),pages=await out.copyPages(src,src.getPageIndices());pages.forEach(p=>out.addPage(p));parts.push({label:e.name,pages:pages.length});
      }catch(err){console.error(err);originals.push(e)}
    }
    return {bytes:new Uint8Array(await out.save({useObjectStreams:false})),pages:out.getPageCount(),parts,originals};
  }
  window.__docAttMerge=mergeBaseAndAttachments;
  async function basePdf(mode){
    const id=reportId(),title=reportTitle(id),cfg=phase3Config(id);
    if(mode==='combined'){
      const saved=phase3Components;try{phase3Components=phase3Components.filter(c=>!String(c?.id||'').startsWith('free-document-attachment:'));const r=await createCombinedPhase3Pdf();return {bytes:r.bytes,pages:r.pages,parts:r.parts||[],cfg:r.cfg||cfg,filename:`${String(r.cfg?.filename||withSignatureSuffix(`${exportBaseName(id)} – Anschreiben und Formular`,exportHasOwnSignature(id,r.cfg||cfg))).replace(/\.pdf$/i,'')}.pdf`}}finally{phase3Components=saved}
    }
    if(mode==='letterhead'){const bytes=(id==='free_document'&&typeof window.freeDocumentCreateRichPdf==='function')?await window.freeDocumentCreateRichPdf(true):await createLetterheadPdf(cfg);const sig=id==='free_document'?exportHasOwnSignature(id,null):(cfg.letterSignature===true);return {bytes,pages:1,parts:[{label:'Anschreiben im Briefkopf',pages:1}],cfg,filename:`${withSignatureSuffix(`${exportBaseName(id)} – Anschreiben`,sig)}.pdf`}}
    if(mode==='original'){const r=await createOfficialPdf(id);return {bytes:r.bytes,pages:OFFICIAL_PDF_TEMPLATES[id]?.pages||null,parts:[{label:title,pages:OFFICIAL_PDF_TEMPLATES[id]?.pages||null}],cfg,filename:`${withSignatureSuffix(exportBaseName(id),exportHasOwnSignature(id,null))}.pdf`}}
    if(mode==='package'){const r=await createKindergeldPackagePdf();return {bytes:r.bytes,pages:null,parts:[{label:'Kindergeld-Paket',pages:null}],cfg,filename:`${exportKindergeldPackageBaseName()}.pdf`}}
    const bytes=await phase3ComponentBytes({id:'current',type:'current',reportId:id,label:title,enabled:true},cfg);const p=await PDFLib.PDFDocument.load(bytes,{ignoreEncryption:true});return {bytes,pages:p.getPageCount(),parts:[{label:title,pages:p.getPageCount()}],cfg,filename:`${withSignatureSuffix(exportBaseName(id),exportHasOwnSignature(id,null))}.pdf`};
  }
  async function exportWithAttachments(mode){
    const id=reportId(),all=metas(id);if(!all.length)return false;
    const saved=state.ui?.exportOptions?.[id]||{};
    if((saved.recipientType||'court')==='export'&&!saved.recipientContactKey){toast('Bitte wähle im Exportdialog zunächst einen Empfänger aus.');const sel=document.getElementById('phase5ExportRecipientSelect');if(window.__exportFehltZeigen)window.__exportFehltZeigen(sel);else sel?.focus();return true}
    const style=styleFor(id),preview=mode==='print'&&style==='combined'?window.open('about:blank','_blank'):null;
    try{
      if(preview){preview.document.write('<p style="font:16px Arial;padding:30px">PDF mit Anlagen wird erstellt …</p>');preview.document.close()}
      const base=await basePdf(mode),entries=await materializeAll(id),merged=await mergeBaseAndAttachments(base.bytes,entries),filename=base.filename.replace(/\.pdf$/i,'');let outputName=`${filename}.pdf`;
      if(style==='separate'){
        if(preview&&!preview.closed)preview.close();downloadZip([{name:outputName,bytes:base.bytes},...entries],`${filename} – getrennte Dateien.zip`);outputName=`${filename} – getrennte Dateien.zip`;
      }else if(merged.originals.length){
        if(preview&&!preview.closed)preview.close();downloadZip([{name:`${filename}.pdf`,bytes:merged.bytes},...merged.originals],`${filename} – PDF und Originalanlagen.zip`);outputName=`${filename} – PDF und Originalanlagen.zip`;
      }else if(mode==='print'){
        const url=URL.createObjectURL(new Blob([merged.bytes],{type:'application/pdf'}));if(preview)preview.location.href=url;else window.open(url,'_blank','noopener');setTimeout(()=>URL.revokeObjectURL(url),300000);
      }else triggerDownload(merged.bytes,`${filename}.pdf`,'application/pdf');
      const parts=[...(base.parts||[]),...(style==='combined'?merged.parts:entries.map(e=>({label:e.name,pages:'separate Datei'})))];
      const extension=/\.zip$/i.test(outputName)?'zip':'pdf';const result={pages:style==='combined'?merged.pages:base.pages,exportMode:mode,parts,cfg:{...(base.cfg||{}),filename:outputName.replace(/\.(pdf|zip)$/i,''),fileExtension:extension,subject:getExportOptions(id).subject,body:getExportOptions(id).body}};
      closeModal();setTimeout(()=>showPostExportDialog(getExportOptions(id),REPORTS.find(r=>r.id===id),result),350);
      toast(style==='separate'?`Hauptdokument und ${entries.length} Anlage(n) wurden als ZIP-Paket ausgegeben.`:`Dokument mit ${merged.parts.length} eingebetteten Anlage(n) wurde erstellt${merged.originals.length?' und mit Originaldateien als ZIP gepackt':''}.`);
      return true;
    }catch(e){if(preview&&!preview.closed)preview.close();toast('Export mit Anlagen fehlgeschlagen: '+(e.message||e));console.error(e);return true}
  }

  function exportPanelHtml(id=reportId()){
    const all=metas(id);if(!all.length)return '';
    const available=all.filter(fileAvailable),archives=all.filter(m=>m.source==='archive').length,mergeable=available.filter(m=>m.source==='archive'||m.kind==='pdf'||m.kind==='image').length,originals=available.length-mergeable,style=styleFor(id);
    return `<div class="document-attachment-export-panel" id="documentAttachmentExportPanel"><h4>Ausgabe der Anlagen</h4><p>Lege fest, ob kompatible Anlagen an die erzeugte PDF angefügt oder Hauptdokument und Anlagen getrennt in einem ZIP-Paket ausgegeben werden.</p><div class="document-attachment-export-options"><label class="document-attachment-export-option ${style==='combined'?'selected':''}"><input type="radio" name="documentAttachmentExportStyle" value="combined" ${style==='combined'?'checked':''}><span><strong>Gemeinsame PDF / gemeinsames Paket</strong><small>PDFs, Bilder und Archivfassungen werden an das Dokument angefügt. Nicht konvertierbare Office-Dateien bleiben als Originalanlagen im ZIP-Paket.</small></span></label><label class="document-attachment-export-option ${style==='separate'?'selected':''}"><input type="radio" name="documentAttachmentExportStyle" value="separate" ${style==='separate'?'checked':''}><span><strong>Getrennte Dateien</strong><small>Hauptdokument und sämtliche Anlagen werden gemeinsam als ZIP ausgegeben, bleiben darin aber eigenständige Dateien.</small></span></label></div><div class="document-attachment-export-summary">${available.length} von ${all.length} Anlage(n) verfügbar · ${archives} Archivfassung(en) · ${mergeable} PDF-kompatibel${originals?` · ${originals} Originaldatei(en)`:''}</div></div>`;
  }
  function injectExportPanel(){
    const body=document.getElementById('modalBody'),modal=document.getElementById('modal');if(!body||!modal||modal.classList.contains('hidden'))return;
    if(!/^Export:/i.test(document.getElementById('modalTitle')?.textContent||''))return;
    if(body.querySelector('#documentAttachmentExportPanel'))return;
    const html=exportPanelHtml();if(!html)return;
    const summary=body.querySelector('.export-summary');if(summary)summary.insertAdjacentHTML('afterend',html);else body.insertAdjacentHTML('afterbegin',html);
    const panel=body.querySelector('#documentAttachmentExportPanel');panel?.addEventListener('change',e=>{const r=e.target.closest('input[name="documentAttachmentExportStyle"]');if(!r)return;setStyle(r.value);panel.querySelectorAll('.document-attachment-export-option').forEach(x=>x.classList.toggle('selected',!!x.querySelector('input:checked')))})
  }

  const previousRenderReport=window.renderReport;
  window.renderReport=function(){const r=previousRenderReport.apply(this,arguments);renderPanel();return r};
  try{renderReport=window.renderReport}catch(_e){}

  const previousRenderExport=window.renderExportDialog;
  window.renderExportDialog=function(){const r=previousRenderExport.apply(this,arguments);injectExportPanel();return r};
  try{renderExportDialog=window.renderExportDialog}catch(_e){}

  const previousRun=window.runSelectedExport;
  window.runSelectedExport=async function(){
    if(!metas().length)return previousRun.apply(this,arguments);
    if(reportId()==='free_document'){
      const bulkState=window.__bulkExportState;
      if(bulkState&&bulkState.keys&&bulkState.keys.size>1)return previousRun.apply(this,arguments);
    }
    const multi=document.querySelector('input[name="bulkMode"][value="multi"]:checked');
    if(multi){toast('Anlagen werden bei einer Mehrfachausgabe derzeit nur über „Anschreiben + Formular“ zuverlässig gemeinsam verarbeitet. Bitte die Ausgabe prüfen.');return previousRun.apply(this,arguments)}
    return exportWithAttachments(activeExportMode||'print');
  };
  try{runSelectedExport=window.runSelectedExport}catch(_e){}

  const previousHistoryCreate=window.phase4CreateHistory;
  if(typeof previousHistoryCreate==='function'){
    window.phase4CreateHistory=function(eo,d,result){
      const entry=previousHistoryCreate.apply(this,arguments);
      if(entry&&result?.cfg?.fileExtension==='zip'){
        entry.filename=`${result.cfg.filename}.zip`;entry.updatedAt=new Date().toISOString();saveState();
      }
      return entry;
    };
    try{phase4CreateHistory=window.phase4CreateHistory}catch(_e){}
  }

  const previousFreeExport=window.__exportFreeDocument;
  if(typeof previousFreeExport==='function'){
    window.__exportFreeDocument=async function(mode){
      const id='free_document',all=metas(id),oldMap=window.freeDocumentAttachmentFiles instanceof Map?window.freeDocumentAttachmentFiles:new Map(),oldMeta=[];
      for(const m of all){const e=await materialize(m);oldMap.set(m.id,{name:e.name,size:e.bytes.length,bytes:e.bytes,pages:null,type:e.type||'',kind:e.kind,ext:e.ext||extOf(e.name)});oldMeta.push({id:m.id,name:e.name,size:e.bytes.length,type:e.type||'',pages:null,kind:e.kind,ext:e.ext||extOf(e.name)})}
      window.freeDocumentAttachmentFiles=oldMap;state.ui.freeDocumentAttachments=oldMeta;state.ui.freeDocumentAttachmentExportStyle=styleFor(id);saveState();return previousFreeExport(mode);
    };
  }

  const modal=document.getElementById('modal');if(modal)new MutationObserver(()=>injectExportPanel()).observe(modal,{subtree:true,childList:true,attributes:true,attributeFilter:['class']});
  queueMicrotask(()=>{if(document.getElementById('printArea'))renderPanel()});
  console.info('Version 1.47: dokumentübergreifende Anlagen und Archivfassungen aktiv.');
})();
