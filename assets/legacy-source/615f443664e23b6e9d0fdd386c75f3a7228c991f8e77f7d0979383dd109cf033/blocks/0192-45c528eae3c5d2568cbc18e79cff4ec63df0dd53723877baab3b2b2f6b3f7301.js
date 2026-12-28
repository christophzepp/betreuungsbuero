
(function(){
  if(window.__v15777SendDialogLayout)return;
  window.__v15777SendDialogLayout=true;

  function esc76(value){return typeof esc==='function'?esc(String(value??'')):String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
  function entry76(){
    try{return typeof phase4Find==='function'?phase4Find(window.phase4CurrentHistoryId||phase4CurrentHistoryId):null}catch(_e){return null}
  }
  function selectValues76(id){return Array.from(document.getElementById(id)?.options||[]).map(o=>o.value).filter(Boolean)}
  function set76(id,value){const el=document.getElementById(id);if(!el)return;const values=Array.from(el.options||[]).map(o=>o.value);if(values.includes(String(value??'')))el.value=String(value??'')}
  function autoSize76(textarea){
    if(!textarea)return;
    textarea.style.removeProperty('height');
    textarea.style.height='0px';
    const target=Math.max(58,textarea.scrollHeight+2);
    textarea.style.height=target+'px';
    textarea.style.overflowY='hidden';
  }
  window.v15776AutoSizeNote=function(){autoSize76(document.getElementById('v15775Note'))};

  function localProposal76(entry){
    const c=typeof phase4ExcelClassification==='function'?phase4ExcelClassification(Object.assign({},entry,{excelPreview:null})):{};
    const row=typeof phase4ExcelRow==='function'?phase4ExcelRow(Object.assign({},entry,{excelPreview:null,excelPreviewByChannel:null}),entry?.channel||'mail'):[];
    return {year:row[0]||String(new Date().getFullYear()),actorGroup:c.actorGroup||row[1]||'Sonstige Akteure',actor:c.actor||row[2]||'',type:c.type||row[3]||'Anträge, Verfahren & Rechtliches',detail:c.detail||row[4]||'Dokumentenversand',note:row[5]||'',contact:row[6]||'Schriftlich (E-Mail)'};
  }
  function applyProposal76(p,source){
    set76('v15775Year',p.year);set76('v15775ActorGroup',p.actorGroup);set76('v15775Actor',p.actor);set76('v15775Type',p.type);set76('v15775Detail',p.detail);set76('v15775Contact',p.contact);
    const note=document.getElementById('v15775Note');if(note&&typeof p.note==='string'){note.value=p.note;autoSize76(note)}
    const hint=document.getElementById('v15775HistoryHint');if(hint){hint.classList.remove('warn');hint.textContent=source==='ai'?'Der KI-Vorschlag wurde übernommen. Bitte prüfe die Zuordnung vor der Versandbestätigung.':'Der lokale Regelvorschlag wurde neu berechnet. Bitte prüfe die Zuordnung vor der Versandbestätigung.'}
  }
  window.v15776ApplyLocalProposal=function(){const e=entry76();if(!e)return;applyProposal76(localProposal76(e),'local')};

  function schema76(){return {type:'object',additionalProperties:false,required:['year','actorGroup','actor','type','detail','note','contact'],properties:{
    year:{type:'string',enum:selectValues76('v15775Year')},actorGroup:{type:'string',enum:selectValues76('v15775ActorGroup')},
    actor:{type:'string',enum:[''].concat(selectValues76('v15775Actor'))},type:{type:'string',enum:selectValues76('v15775Type')},
    detail:{type:'string',enum:selectValues76('v15775Detail')},note:{type:'string'},contact:{type:'string',enum:selectValues76('v15775Contact')}
  }}}
  // Gemeinsamer Prompt-Text fuer Einzel- (v15776ApplyAIProposal) UND Sammel-Versanddialog
  // (bulkApplyAIProposal) - beide bauten bislang denselben Text unabhaengig voneinander zusammen
  // (Wortlaut-Drift-Risiko bei kuenftigen Aenderungen), jetzt eine einzige Quelle.
  function sendEventClassificationPrompt(e,allowed){
    return window.__aiTpl('mailrule.classify') + `${JSON.stringify({documentTitle:e.documentTitle||'',filename:e.filename||'',recipient:e.recipient||'',subject:e.subject||'',recipientEmail:e.recipientEmail||'',recipientFax:e.recipientFax||'',channel:e.channel||'',body:e.body||e.mailBody||''},null,2)}\n\nZULÄSSIGE WERTE:\n${JSON.stringify(allowed,null,2)}`;
  }
  window.v15776ApplyAIProposal=async function(button){
    const e=entry76();if(!e)return;
    const cfg=typeof ensureAIConfig==='function'?ensureAIConfig():null;
    if(!cfg||typeof aiProviderKeyConfigured!=='function'||!aiProviderKeyConfigured(cfg.provider)){
      if(typeof showAISettings==='function')showAISettings();
      if(typeof toast==='function')toast('Bitte zuerst die KI-Direktverbindung konfigurieren.');
      return;
    }
    const old=button?.innerHTML;if(button){button.disabled=true}try{window.__workToast&&window.__workToast.start('doku-send-ai',{title:'KI: Dokumentation',message:'Versand-/Doku-Zuordnung wird analysiert …',progress:.18});}catch(_e){}
    const allowed={groups:selectValues76('v15775ActorGroup'),actors:selectValues76('v15775Actor'),types:selectValues76('v15775Type'),details:selectValues76('v15775Detail'),contacts:selectValues76('v15775Contact')};
    const prompt=sendEventClassificationPrompt(e,allowed);
    try{
      const obj=await providerCall(prompt,schema76(),cfg,[],'extract',[]);
      applyProposal76(obj?.fields||obj||{},'ai');
      try{window.__workToast&&window.__workToast.success('doku-send-ai','KI-Zuordnung übernommen.',{title:'KI: Dokumentation'});}catch(_e){}
    }catch(error){
      console.error('KI-Zuordnung für den Betreuungsverlauf fehlgeschlagen.',error);
      const hint=document.getElementById('v15775HistoryHint');if(hint){hint.classList.add('warn');hint.textContent='Die KI-Analyse konnte nicht abgeschlossen werden: '+error.message}
      try{window.__workToast&&window.__workToast.error('doku-send-ai','KI-Analyse fehlgeschlagen: '+(error&&error.message||error),{title:'KI: Dokumentation'});}catch(_e){}
      if(typeof toast==='function')toast('KI-Analyse fehlgeschlagen: '+error.message,{type:'error'});
    }finally{if(button){button.disabled=false;button.innerHTML=old||'KI-Analyse'}}
  };

  // Empfängerbezogene Varianten von Regelvorschlag/KI-Analyse für den Bulk-Versanddialog: mehrere
  // Vorschläge gleichzeitig auf einer Seite, daher je Empfänger (Index) statt einer einzigen
  // "aktuellen" Historien-ID adressiert.
  function bulkSet76(idx,field,value){const el=bulkFieldEl(idx,field);if(!el)return;const values=Array.from(el.options||[]).map(o=>o.value);if(values.includes(String(value??'')))el.value=String(value??'')}
  function bulkApplyProposal76(idx,p,source){
    bulkSet76(idx,'year',p.year);bulkSet76(idx,'actorGroup',p.actorGroup);bulkSet76(idx,'actor',p.actor);bulkSet76(idx,'type',p.type);bulkSet76(idx,'detail',p.detail);bulkSet76(idx,'contact',p.contact);
    const note=bulkFieldEl(idx,'note');if(note&&typeof p.note==='string'){note.value=p.note;note.style.height='0px';note.style.height=Math.max(58,note.scrollHeight+2)+'px'}
    const hint=bulkFieldEl(idx,'hint');if(hint){hint.classList.remove('warn');hint.textContent=source==='ai'?'Der KI-Vorschlag wurde übernommen. Bitte prüfe die Zuordnung vor der Versandbestätigung.':'Der lokale Regelvorschlag wurde neu berechnet. Bitte prüfe die Zuordnung vor der Versandbestätigung.'}
  }
  window.bulkApplyLocalProposal=function(idx,entryId){const e=phase4Find(entryId);if(!e)return;bulkApplyProposal76(idx,localProposal76(e),'local')};
  function bulkSelectValues76(idx,field){return Array.from(bulkFieldEl(idx,field)?.options||[]).map(o=>o.value).filter(Boolean)}
  function bulkSchema76(idx){return {type:'object',additionalProperties:false,required:['year','actorGroup','actor','type','detail','note','contact'],properties:{
    year:{type:'string',enum:bulkSelectValues76(idx,'year')},actorGroup:{type:'string',enum:bulkSelectValues76(idx,'actorGroup')},
    actor:{type:'string',enum:[''].concat(bulkSelectValues76(idx,'actor'))},type:{type:'string',enum:bulkSelectValues76(idx,'type')},
    detail:{type:'string',enum:bulkSelectValues76(idx,'detail')},note:{type:'string'},contact:{type:'string',enum:bulkSelectValues76(idx,'contact')}
  }}}
  window.bulkApplyAIProposal=async function(idx,entryId,button){
    const e=phase4Find(entryId);if(!e)return;
    const cfg=typeof ensureAIConfig==='function'?ensureAIConfig():null;
    if(!cfg||typeof aiProviderKeyConfigured!=='function'||!aiProviderKeyConfigured(cfg.provider)){
      if(typeof showAISettings==='function')showAISettings();
      if(typeof toast==='function')toast('Bitte zuerst die KI-Direktverbindung konfigurieren.');
      return;
    }
    const old=button?.innerHTML;if(button){button.disabled=true}try{window.__workToast&&window.__workToast.start('doku-send-ai',{title:'KI: Dokumentation',message:'Versand-/Doku-Zuordnung wird analysiert …',progress:.18});}catch(_e){}
    const allowed={groups:bulkSelectValues76(idx,'actorGroup'),actors:bulkSelectValues76(idx,'actor'),types:bulkSelectValues76(idx,'type'),details:bulkSelectValues76(idx,'detail'),contacts:bulkSelectValues76(idx,'contact')};
    const prompt=sendEventClassificationPrompt(e,allowed);
    try{
      const obj=await providerCall(prompt,bulkSchema76(idx),cfg,[],'extract',[]);
      bulkApplyProposal76(idx,obj?.fields||obj||{},'ai');
      try{window.__workToast&&window.__workToast.success('doku-send-ai','KI-Zuordnung übernommen.',{title:'KI: Dokumentation'});}catch(_e){}
    }catch(error){
      console.error('KI-Zuordnung für den Betreuungsverlauf fehlgeschlagen.',error);
      const hint=bulkFieldEl(idx,'hint');if(hint){hint.classList.add('warn');hint.textContent='Die KI-Analyse konnte nicht abgeschlossen werden: '+error.message}
      try{window.__workToast&&window.__workToast.error('doku-send-ai','KI-Analyse fehlgeschlagen: '+(error&&error.message||error),{title:'KI: Dokumentation'});}catch(_e){}
      if(typeof toast==='function')toast('KI-Analyse fehlgeschlagen: '+error.message,{type:'error'});
    }finally{if(button){button.disabled=false;button.innerHTML=old||'KI-Analyse'}}
  };

  function beautifySummary76(entry,body){
    const summary=body.querySelector('.export-summary');if(!summary||summary.dataset.v15776==='1')return;
    summary.dataset.v15776='1';
    const labels=['Dokument','Dateiname','Seitenzahl','Bestandteile','Empfänger','Betreff','E-Mail','Fax'];
    const parsed={};let active='';
    for(const raw of String(summary.innerText||summary.textContent||'').split(/\n+/).map(x=>x.trim()).filter(Boolean)){
      const found=labels.find(label=>raw.startsWith(label+':'));
      if(found){active=found;parsed[found]=raw.slice(found.length+1).trim();continue}
      if(active)parsed[active]=(parsed[active]?parsed[active]+'\n':'')+raw;
    }
    const formatPart76=function(part){
      if(part==null)return '';
      if(typeof part==='string'||typeof part==='number')return String(part);
      if(typeof part==='object'){
        const label=part.label||part.title||part.name||part.documentTitle||part.filename||part.type||'Bestandteil';
        const pages=part.pages??part.pageCount??part.seitenzahl;
        return pages!==undefined&&pages!==null&&String(pages)!==''?`${label} (${pages} S.)`:String(label);
      }
      return String(part);
    };
    const parts=Array.isArray(entry?.parts)?entry.parts.map(formatPart76).filter(Boolean).join('\n'):formatPart76(entry?.parts)||String(parsed.Bestandteile||'');
    const rows=[['Dokument',entry?.documentTitle||parsed.Dokument],['Dateiname',entry?.filename||parsed.Dateiname],(entry?.pages||parsed.Seitenzahl)?['Seitenzahl',entry?.pages||parsed.Seitenzahl]:null,parts?['Bestandteile',parts,'parts']:null,['Empfänger',entry?.recipient||parsed.Empfänger],['Betreff',entry?.subject||parsed.Betreff],(entry?.recipientEmail||parsed['E-Mail'])?['E-Mail',entry?.recipientEmail||parsed['E-Mail']]:null,(entry?.recipientFax||parsed.Fax)?['Fax',entry?.recipientFax||parsed.Fax]:null].filter(Boolean);
    summary.innerHTML=rows.map(([label,value,kind])=>`<div class="v15776-detail-row"><div class="v15776-detail-label">${esc76(label)}:</div><div class="v15776-detail-value${kind==='parts'?' v15776-parts':''}">${esc76(value||'—')}</div></div>`).join('');
  }
  function enhance76(){
    const body=document.getElementById('modalBody'),entry=entry76(),preview=body?.querySelector('.v15775-history-preview');if(!body||!entry||!preview)return;
    beautifySummary76(entry,body);
    if(!preview.querySelector('.v15776-preview-actions'))preview.insertAdjacentHTML('afterbegin','<div class="v15776-preview-actions"><button type="button" onclick="v15776ApplyLocalProposal()">Regelvorschlag</button><button type="button" class="ai" onclick="v15776ApplyAIProposal(this)">KI-Analyse</button></div>');
    const note=document.getElementById('v15775Note');if(note&&!note.dataset.v15777){
      note.dataset.v15777='1';
      requestAnimationFrame(()=>{autoSize76(note);requestAnimationFrame(()=>autoSize76(note))});
    }
    const heading=body.querySelector('.phase4-confirm-box h4');if(heading)heading.textContent='Versandstatus';
  }
  const base=window.showPostExportDialog;
  window.showPostExportDialog=function(){const result=base.apply(this,arguments);requestAnimationFrame(enhance76);setTimeout(enhance76,30);return result};
  try{showPostExportDialog=window.showPostExportDialog}catch(_e){}
  document.title=document.title.replace(/v1\.57\.\d+\b/,'v1.57.77');
  console.info('Version 1.57.77: Bestandteile formatiert, dynamische Freitext-Höhe repariert und Datenschutzhinweis gekürzt.');
})();
