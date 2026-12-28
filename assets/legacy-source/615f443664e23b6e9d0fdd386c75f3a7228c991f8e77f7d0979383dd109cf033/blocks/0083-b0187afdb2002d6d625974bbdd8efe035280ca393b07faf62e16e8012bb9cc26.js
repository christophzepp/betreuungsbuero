
(function(){
  const baseRenderReportHeader = window.renderReportHeader;
  function selectedExcelContact(){
    try{
      const eo = window.getExportOptions?.(window.currentReport || currentReport);
      if(!eo || eo.recipientType !== 'contact' || !eo.recipientContactKey) return null;
      return window.phase5FindContact?.(eo.recipientContactKey) || null;
    }catch(_e){ return null; }
  }
  function contactLines(c){
    const lines=[];
    if(c.institution) lines.push(c.institution);
    const person=[c.title,c.firstName,c.lastName].filter(Boolean).join(' ').trim();
    if(person) lines.push(person);
    const street=[c.street,[c.house,c.houseLetter].filter(Boolean).join('')].filter(Boolean).join(' ').trim();
    if(street) lines.push(street); else if(c.postbox) lines.push(`Postfach ${c.postbox}`);
    const city=[c.postal,c.city].filter(Boolean).join(' ').trim();
    if(city) lines.push(city);
    if(!lines.length && c.role) lines.push(c.role);
    return lines;
  }
  window.renderReportHeader=function(def,report){
    const c=selectedExcelContact();
    if(!c) return baseRenderReportHeader(def,report);
    const care=state.caseData.care,p=state.caseData.person;
    const lines=contactLines(c);
    while(lines.length<3) lines.push('');
    const recipientHtml=lines.map((line,i)=>`<input value="${escAttr(line)}" ${i===0?'aria-label="Empfänger"':''} readonly>`).join('');
    return `<div class="report-head"><div class="letter-address"><div class="sender-line">${bkSenderLineHTML()}</div><div class="recipient" data-recipient-source="excel-contact">${recipientHtml}</div></div>${bkReportBoxHTML(care,p)}</div><h1 class="report-title">${esc(def.title)}</h1>${def.id==='free_document'||def.id==='care_application_person'||def.id==='care_application_zepp'||def.id==='care_change_person'||def.id==='care_change_zepp'||def.id==='letter_care_notice'||def.title==='Freidokument'?'':`<div class="report-subtitle">Berichtszeitraum: <input class="inline-period" data-meta="periodFrom" value="${escAttr(report.meta.periodFrom||'')}" placeholder="TT.MM.JJJJ" style="width:92px;border:0;border-bottom:1px solid #667;background:transparent;text-align:center"> bis <input class="inline-period" data-meta="periodTo" value="${escAttr(report.meta.periodTo||'')}" placeholder="TT.MM.JJJJ" style="width:92px;border:0;border-bottom:1px solid #667;background:transparent;text-align:center"></div>`}`;
  };
  // Ensure already open reports also update immediately after choosing an address.
  const oldApply=window.phase5ApplyContact;
  if(typeof oldApply==='function'){
    window.phase5ApplyContact=function(key){
      const result=oldApply(key);
      queueMicrotask(()=>{ try{ window.renderReport?.(); }catch(_e){} });
      return result;
    };
  }
})();
