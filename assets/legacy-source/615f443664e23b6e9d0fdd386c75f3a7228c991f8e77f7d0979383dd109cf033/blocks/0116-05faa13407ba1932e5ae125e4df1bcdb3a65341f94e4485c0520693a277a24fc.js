
(()=>{
  if(window.__archiveCollapseV152)return;
  window.__archiveCollapseV152=true;
  window.__archiveExpandedV152=window.__archiveExpandedV152||new Set();

  function archiveNameV152(a){
    try{return typeof archiveDisplayName==='function'?archiveDisplayName(a):(a.customName||a.displayName||a.title||'Archivfassung')}
    catch(_e){return a?.customName||a?.displayName||a?.title||'Archivfassung'}
  }
  function archiveTimeV152(value){
    try{return typeof formatArchiveDate==='function'?formatArchiveDate(value):new Date(value).toLocaleString('de-DE')}
    catch(_e){return 'Zeitpunkt unbekannt'}
  }
  function archiveNotePreviewV152(a){
    return String(a?.notes||'').replace(/\s+/g,' ').trim().slice(0,160);
  }
  function isExpandedV152(id){return window.__archiveExpandedV152.has(String(id))}

  window.toggleArchiveItemV152=function(id,reportId){
    const key=String(id);
    if(window.__archiveExpandedV152.has(key))window.__archiveExpandedV152.delete(key);
    else window.__archiveExpandedV152.add(key);
    window.renderArchiveView(reportId);
  };
  window.setAllArchivesExpandedV152=function(reportId,expanded){
    const list=typeof archivesForReport==='function'?archivesForReport(reportId):(state.archives||[]).filter(a=>a.reportId===reportId);
    for(const a of list){
      const key=String(a.id);
      if(expanded)window.__archiveExpandedV152.add(key);
      else window.__archiveExpandedV152.delete(key);
    }
    window.renderArchiveView(reportId);
  };

  window.renderArchiveView=function(reportId){
    const body=document.getElementById('archiveViewBody');if(!body)return;
    // Notiz-Autovorschlag vor dem Rendern sicherstellen (leere Notizen werden mit dem lokalen
    // Regelvorschlag vorbelegt, solange der Nutzer sie nicht selbst gepflegt hat).
    try{if(typeof window.__ensureArchiveMetadata==='function')window.__ensureArchiveMetadata()}catch(_e){}
    const list=typeof archivesForReport==='function'?archivesForReport(reportId):(state.archives||[]).filter(a=>a.reportId===reportId).sort((a,b)=>new Date(b.archivedAt||0)-new Date(a.archivedAt||0));
    const fav=typeof favoriteArchiveId==='function'?favoriteArchiveId(reportId):'';
    if(!list.length){body.innerHTML='<div class="archive-empty">Für dieses Dokument sind noch keine archivierten Fassungen vorhanden.</div>';return}
    const controls=`<div class="archive-list-controls-v152"><div class="archive-list-controls-buttons-v152"><button class="archive-list-control-button-v152" type="button" onclick="setAllArchivesExpandedV152('${escAttr(reportId)}',true)">Alle aufklappen</button><button class="archive-list-control-button-v152" type="button" onclick="setAllArchivesExpandedV152('${escAttr(reportId)}',false)">Alle zuklappen</button></div><div class="archive-list-count-v152">${list.length} Archivfassung${list.length===1?'':'en'}</div></div>`;
    const cards=list.map(a=>{
      const isFav=String(a.id)===String(fav),expanded=isExpandedV152(a.id),preview=archiveNotePreviewV152(a);
      const meta=`Archiviert: ${archiveTimeV152(a.archivedAt)}${a.sourceFile?` · Datei: ${a.sourceFile}`:''}${isFav?' · bevorzugte Vorlage':''}`;
      return `<div class="archive-item archive-item-v152 ${isFav?'favorite':''} ${expanded?'expanded':'collapsed'}" id="archiveItemV152-${escAttr(a.id)}">
        <div class="archive-summary-v152">
          <button class="archive-star" type="button" title="${isFav?'Bevorzugte Vorlage':'Als bevorzugte Vorlage festlegen'}" onclick="selectFavoriteArchive('${escAttr(reportId)}','${escAttr(a.id)}')">${isFav?'★':'☆'}</button>
          <button class="archive-toggle-v152" type="button" aria-expanded="${expanded?'true':'false'}" onclick="toggleArchiveItemV152('${escAttr(a.id)}','${escAttr(reportId)}')" title="${expanded?'Archivfassung zuklappen':'Archivfassung aufklappen'}">
            <span class="archive-chevron-v152">▶</span>
            <span class="archive-summary-text-v152"><span class="archive-summary-title-v152">${esc(archiveNameV152(a))}</span><span class="archive-summary-meta-v152">${esc(meta)}</span>${preview?`<span class="archive-summary-note-v152">${esc(preview)}</span>`:''}</span>
          </button>
        </div>
        <div class="archive-details-v152 ${expanded?'':'hidden'}">
          <div class="archive-editor-v148">
            <label for="archiveNameV148-${escAttr(a.id)}">Archivname</label>
            <input class="archive-name-input-v148" id="archiveNameV148-${escAttr(a.id)}" value="${escAttr(archiveNameV152(a))}">
            <div class="archive-meta-v148">${esc(meta)}</div>
            <label for="archiveNotesV148-${escAttr(a.id)}">Notizen zu dieser Archivfassung</label>
            <textarea class="archive-notes-input-v148" id="archiveNotesV148-${escAttr(a.id)}" placeholder="z. B. Name des Kindes, Laufzeit, Besonderheiten oder kurze Dokumentzusammenfassung">${esc(a.notes||'')}</textarea>
            <div class="archive-suggestion-hint-v148">Der lokale Vorschlag bleibt vollständig im Browser. Die KI-Zusammenfassung überträgt den Inhalt dieser Archivfassung an den in der KI-Direktverbindung ausgewählten Anbieter.</div>
          </div>
          <div class="archive-actions archive-actions-v148">
            <button type="button" class="btn" onclick="saveArchiveDetailsV148('${escAttr(a.id)}','${escAttr(reportId)}')">Speichern</button>
            <button type="button" onclick="suggestArchiveNoteV148('${escAttr(a.id)}')">Lokaler Vorschlag</button>
            <button type="button" id="archiveAiButtonV151-${escAttr(a.id)}" onclick="generateArchiveNoteWithAIV151('${escAttr(a.id)}')">KI-Zusammenfassung</button>
            <button type="button" onclick="applyArchiveById('${escAttr(a.id)}')">Als Vorlage übernehmen</button>
            <button type="button" onclick="downloadArchive('${escAttr(a.id)}')">JSON</button>
            <button type="button" class="danger" onclick="deleteArchive('${escAttr(a.id)}','${escAttr(reportId)}')">Löschen</button>
          </div>
        </div>
      </div>`;
    }).join('');
    body.innerHTML=`${controls}<div class="archive-list archive-list-v148 archive-list-v152 modal-scroll">${cards}</div><div class="archive-note">Der Stern kennzeichnet die bevorzugte Fassung. Mit den Pfeilen lassen sich einzelne Archivfassungen kompakt ein- und ausklappen.</div>`;
  };
  try{renderArchiveView=window.renderArchiveView}catch(_e){}

  document.title=document.title.replace(/v1\.51\b/,'v1.52');
  console.info('Version 1.52: Archivfassungen einzeln sowie gesammelt auf- und zuklappbar.');
})();
