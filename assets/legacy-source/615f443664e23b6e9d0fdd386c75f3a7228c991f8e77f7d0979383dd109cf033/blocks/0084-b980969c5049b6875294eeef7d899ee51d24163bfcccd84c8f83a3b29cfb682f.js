
/* Version 1.00 – Empfängerblock und empfängerbezogene Referenz im Betreff */
(function(){
  function selectedContact(eo){
    try{return eo?.recipientContactKey && window.phase5FindContact ? window.phase5FindContact(eo.recipientContactKey) : null}catch(_e){return null}
  }
  function contactReference(c){
    if(!c)return {label:'',value:''};
    const candidates=[
      ['Ihr Az.',c.fileNumber],
      ['Ordnungsnummer',c.orderNumber],
      ['Vorgangsnummer',c.processNumber],
      ['Kundennummer',c.customerNumber],
      ['BG-Nummer',c.bgNumber],
      ['Mitgliedsnummer',c.memberNumber],
      ['Versichertennummer',c.insuranceNumber]
    ];
    const hit=candidates.find(([,v])=>String(v||'').trim());
    return hit?{label:hit[0],value:String(hit[1]).trim()}:{label:'',value:''};
  }
  function contactLines(c){
    if(!c)return [];
    const lines=[];
    const institution=String(c.institution||'').trim();
    const person=[c.title,c.firstName,c.lastName].filter(Boolean).join(' ').trim();
    if(institution)lines.push(institution);
    if(person && person!==institution)lines.push(person);
    const street=[c.street,[c.house,c.houseLetter].filter(Boolean).join('')].filter(Boolean).join(' ').trim();
    if(street)lines.push(street);
    else if(c.postbox)lines.push(`Postfach ${c.postbox}`);
    const city=[c.postal,c.city].filter(Boolean).join(' ').trim();
    if(city)lines.push(city);
    return lines.filter(Boolean).slice(0,6);
  }
  function ensureRecipientRef(subject,c){
    let result=String(subject||'').trim();
    const ref=contactReference(c);
    if(!ref.value)return result;
    if(result.toLowerCase().includes(ref.value.toLowerCase()))return result;
    return `${result} – ${ref.label}: ${ref.value}`.replace(/\s+/g,' ').trim();
  }

  const previousRecipientLines=window.phase3RecipientLines;
  window.phase3RecipientLines=function(eo){
    if(eo?.recipientType==='contact'){
      const c=selectedContact(eo);
      const lines=contactLines(c);
      return lines.length?lines:['Adresse aus Adressverzeichnis auswählen'];
    }
    return typeof previousRecipientLines==='function'?previousRecipientLines(eo):[];
  };
  // Some earlier functions were declared globally but not on window in every browser.
  try{ phase3RecipientLines=window.phase3RecipientLines; }catch(_e){}

  const previousGet=window.getExportOptions;
  window.getExportOptions=function(id){
    const eo=previousGet(id);
    if(eo?.recipientType==='contact')eo.subject=ensureRecipientRef(eo.subject,selectedContact(eo));
    return eo;
  };
  try{ getExportOptions=window.getExportOptions; }catch(_e){}

  const previousApply=window.phase5ApplyContact;
  if(typeof previousApply==='function'){
    window.phase5ApplyContact=function(key){
      const result=previousApply(key);
      try{
        const c=window.phase5FindContact?.(key);
        ensureExportOptions();
        const saved=state.ui.exportOptions[currentReport]||{};
        const base=String(saved.subject||defaultExportSubject(currentReport)||'').trim();
        saved.subject=ensureRecipientRef(base,c);
        state.ui.exportOptions[currentReport]=saved;
        saveState();
        renderReport?.();
      }catch(_e){}
      return result;
    };
  }
})();
