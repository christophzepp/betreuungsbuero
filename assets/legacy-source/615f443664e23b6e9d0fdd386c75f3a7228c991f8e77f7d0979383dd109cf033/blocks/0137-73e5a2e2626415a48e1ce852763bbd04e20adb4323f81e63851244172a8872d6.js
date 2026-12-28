
(function(){
  /* Leere neu angelegte Aufgabenkreise während Render-/Normalisierungsschritten erhalten. */
  const baseNormalizeState=window.normalizeState;
  if(typeof baseNormalizeState==='function'){
    window.normalizeState=function(){
      const before=(window.state?.caseData?.care?.taskAreaDetails||[])
        .filter(x=>x&&x._draft&&!String(x.name||'').trim())
        .map(x=>({name:'',consentReservation:!!x.consentReservation,_draft:true,_draftId:x._draftId||('draft_'+Date.now()+'_'+Math.random())}));
      baseNormalizeState();
      if(before.length){
        const care=window.state.caseData.care;
        care.taskAreaDetails=Array.isArray(care.taskAreaDetails)?care.taskAreaDetails:[];
        for(const d of before){if(!care.taskAreaDetails.some(x=>x?._draftId===d._draftId))care.taskAreaDetails.push(d)}
      }
    };
  }
  window.addTaskArea=function(){
    const care=state.caseData.care;
    care.taskAreaDetails=Array.isArray(care.taskAreaDetails)?care.taskAreaDetails:[];
    const draftId='draft_'+Date.now()+'_'+Math.random().toString(36).slice(2);
    care.taskAreaDetails.push({name:'\u200B',consentReservation:false,_draft:true,_draftId:draftId});
    renderCaseReview();
    saveState();
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      const candidates=[...document.querySelectorAll('.task-area-row input[type="text"]')]
        .filter(el=>el.offsetParent!==null && !String(el.value||'').trim());
      const target=candidates[candidates.length-1];
      if(target){target.focus({preventScroll:false});try{target.setSelectionRange(0,0)}catch(_){}}
    }));
  };

  /* Freidokument: in den Betreuungsverlauf nur den relevanten Inhalt übernehmen. */
  function freeTextForHistory(){
    const html=String(state?.reports?.free_document?.fields?.free_text?.value||'');
    if(!html.trim())return '';
    /* box.innerText liefert bei einem NICHT angehängten (detached) Element in Chromium-Browsern
       keine Zeilenumbrüche zwischen Block-Elementen (das hängt dort vom tatsächlichen Layout ab).
       Ohne Umbrüche fällt der komplette Text in EINE Zeile zusammen - beginnt diese zufällig mit
       "Betreff:" o.ä., filtert die Floskel-Bereinigung unten dann den GESAMTEN Text weg statt nur
       der einzelnen Grußzeile. Daher Umbrüche selbst an Block-Tag-Grenzen einfügen und robust über
       textContent (layoutunabhängig) auslesen. */
    const withBreaks=html.replace(/<\/(p|div|li|h[1-6])>/gi,'\n').replace(/<br\s*\/?>/gi,'\n');
    const box=document.createElement('div');box.innerHTML=withBreaks;
    let text=(box.textContent||'').replace(/\r/g,'');
    let lines=text.split('\n').map(x=>x.replace(/\s+/g,' ').trim()).filter(Boolean);
    lines=lines.filter(line=>!/^betreff\s*:/i.test(line))
      .filter(line=>!/^sehr geehrte(?:r|n)?\b/i.test(line))
      .filter(line=>!/^mit freundlichen gr(?:ü|ue)ßen/i.test(line))
      .filter(line=>!/^hochachtungsvoll/i.test(line));
    text=lines.join(' ').replace(/\s+/g,' ').trim();
    return text.slice(0,30000);
  }
  window.freeTextForHistory=freeTextForHistory;
  const basePhase4ExcelRow=window.phase4ExcelRow;
  if(typeof basePhase4ExcelRow==='function'){
    window.phase4ExcelRow=function(e,channel){
      const row=basePhase4ExcelRow(e,channel);
      if(e?.reportId==='free_document'){
        const content=freeTextForHistory();
        row[5]=[e.documentTitle||'Freidokument',content].filter(Boolean).join(' · ');
      }
      return row;
    };
    /* Ohne diesen Rebind bliebe der lose Bezeichner "phase4ExcelRow" (von phase4SyncCaseHistory
       verwendet) auf der alten, Freidokument-unwissenden Fassung stehen - der Haupttext des
       Dokuments würde dann nie ins Freifeld/die Notiz übernommen. */
    try{phase4ExcelRow=window.phase4ExcelRow}catch(_e){}
  }

  /* Signaturbereich im PDF-Paket-Dialog sauber und gleichhoch anordnen. */
  window.phase3CombinedBoxHTML=function(){
    const cfg=phase3Config();phase3InitComponents();
    return `<div class="phase3-box"><h4>Anschreiben und PDF-Paket</h4><div class="phase3-note">Alle Bestandteile werden im Browser zu einer einzigen echten PDF-Datei zusammengeführt. Die Reihenfolge kann mit den Pfeilen geändert werden.</div><div class="phase3-grid"><div class="wide"><label>Dateiname</label><input id="phase3Filename" value="${escAttr(cfg.filename)}"></div><div class="wide"><label>Betreff des Anschreibens</label>${typeof window.__betreffWerkzeugHTML==='function'?window.__betreffWerkzeugHTML('phase3Subject'):''}<input id="phase3Subject" data-betreff-id="${escAttr(currentReport)}" data-betreff-vorschau="phase3BetreffVorschau" value="${escAttr(cfg.subjectMitFormat||cfg.subject)}" spellcheck="false" style="font-family:ui-monospace,Menlo,monospace" oninput="window.__betreffVorschau&&window.__betreffVorschau(this)"><div id="phase3BetreffVorschau" style="margin-top:3px;font-size:12px;color:#5c6d78;overflow-wrap:anywhere">${typeof window.__betreffVorschauHTML==='function'?window.__betreffVorschauHTML(cfg.subjectMitFormat||cfg.subject,currentReport):''}</div></div><div class="wide"><label>Text des Anschreibens</label><textarea id="phase3Body">${esc(cfg.body)}</textarea></div><div class="wide phase3-signature-options"><div class="phase3-field"><label for="phase3LetterSignaturePick">Unterschrift im Anschreiben</label>${letterSignaturePickerHTML(cfg.letterSignatureId)}</div><div class="phase3-field"><label for="phase3FormSignature">Unterschrift am Formular/Paketende</label><select id="phase3FormSignature"><option value="none" ${cfg.formSignature==='none'?'selected':''}>keine zusätzliche Unterschrift</option><option value="additional" ${cfg.formSignature==='additional'?'selected':''}>digitale Unterschrift als zusätzlicher Signaturblock</option><option value="placeholder" ${cfg.formSignature==='placeholder'?'selected':''}>leerer Platzhalter zur späteren Signatur</option></select></div><div class="phase3-field"><label for="phase3ForeignSignatures">Zusätzliche fremde Unterschriftsfelder</label><input id="phase3ForeignSignatures" type="number" min="0" max="10" value="${cfg.foreignSignatures}"></div><div class="phase3-field"><label for="phase3LetterStyle">Stil des Anschreibens</label><select id="phase3LetterStyle" onchange="phase3CaptureConfig();renderExportDialog()"><option value="letterhead" ${cfg.letterStyle==='letterhead'?'selected':''}>Briefkopf</option><option value="print" ${cfg.letterStyle==='print'?'selected':''}>Druckversion</option></select></div><div class="phase3-field"><label for="phase3FormStyle">Stil des Dokuments</label><select id="phase3FormStyle" onchange="phase3CaptureConfig();renderExportDialog()"><option value="print" ${cfg.formStyle==='print'?'selected':''}>Druckversion</option><option value="letterhead" ${cfg.formStyle==='letterhead'?'selected':''}>Briefkopf</option></select></div></div></div><h4 style="margin-top:14px">Enthaltene Dokumente</h4>${phase3ComponentsHTML()}<div class="phase3-add-row"><select id="phase3ArchiveSelect"><option value="">Archiviertes Dokument auswählen …</option>${phase3ArchiveOptions()}</select><button type="button" class="btn light" onclick="phase3AddArchive()">Hinzufügen</button></div><div class="phase3-add-row"><input type="file" accept="application/pdf,.pdf" multiple onchange="phase3AddExternal(this)"><span class="phase3-note">Externe PDF-Anlagen</span></div>${phase3PreviewSummaryHTML()}</div>`;
  };
})();
