
(function(){
  const VERSION='1.02';
  function activeContacts(){return (state.caseData?.contacts||[]).filter(c=>norm(c.status)==='aktiv')}
  function keyOf(c){return c?.key||window.phase5ContactKey?.(c)||''}
  function textOf(c){return norm([c.role,c.institution,c.firstName,c.lastName,c.city].filter(Boolean).join(' '))}
  function reportDef(id){return REPORTS.find(r=>r.id===id)||{}}
  function documentText(id){const d=reportDef(id);return norm([id,d.title,d.authority,d.group,d.template].filter(Boolean).join(' '))}
  function ruleTerms(id){
    const t=documentText(id), sets=[];
    const add=(weight,...terms)=>sets.push({weight,terms});
    if(/bürgergeld|jobcenter|sgb ii|weiterbewilligung/.test(t))add(100,'jobcenter');
    if(/kindergeld|familienkasse|anlage kind|abzweigung/.test(t)){add(100,'familienkasse');add(70,'agentur für arbeit');}
    if(/krankenkasse|krankenversicherung/.test(t))add(100,'krankenkasse');
    if(/pflegekasse|pflegegrad|pflegeversicherung/.test(t))add(100,'pflegekasse');
    if(/rente|rentenversicherung/.test(t))add(100,'rentenversicherung');
    if(/ausländer|aufenthalt|migration/.test(t))add(100,'ausländerbehörde');
    if(/sozialamt|grundsicherung|sgb xii|hilfe zum lebensunterhalt/.test(t))add(100,'sozialamt');
    if(/wohngeld/.test(t))add(100,'wohngeldstelle');
    if(/mietbescheinigung jobcenter/.test(t))add(100,'jobcenter');
    else if(/miet|vermieter/.test(t)){add(90,'vermieter');add(55,'hausverwaltung');add(35,'jobcenter');}
    if(/einrichtung|wohnheim|pflegeheim/.test(t)){add(75,'einrichtung');add(65,'wohnheim');add(60,'pflegeheim');}
    if(/bank|konto/.test(t))add(85,'bank');
    if(/gericht|jahresbericht|anfangsbericht|schlussbericht|rechnungslegung|vergütung|entlastung|selbstverwaltung/.test(t))add(95,'betreuungsgericht');
    return sets;
  }
  function scoreContact(c,id){
    const txt=textOf(c), rules=ruleTerms(id);let score=0, reasons=[];
    for(const r of rules)for(const term of r.terms)if(txt.includes(norm(term))){score=Math.max(score,r.weight);reasons.push(term)}
    const d=reportDef(id),auth=norm(d.authority||'');
    if(auth && txt && (txt.includes(auth)||auth.includes(txt))){score=Math.max(score,80);reasons.push('Zuständige Stelle')}
    if(c.email)score+=2;if(c.fax)score+=1;if(c.fileNumber||c.processNumber)score+=2;
    return {contact:c,score,reasons:[...new Set(reasons)]};
  }
  function smartCandidates(id){return activeContacts().map(c=>scoreContact(c,id)).filter(x=>x.score>2).sort((a,b)=>b.score-a.score||String(a.contact.institution||a.contact.lastName||'').localeCompare(String(b.contact.institution||b.contact.lastName||''),'de'))}
  function smartContact(id){const list=smartCandidates(id);if(!list.length)return null;const top=list[0];if(top.score<35)return null;return top.contact}
  window.phase5SmartCandidates=smartCandidates;
  window.phase5SmartContact=smartContact;

  function contactName(c){return [c.institution,[c.title,c.firstName,c.lastName].filter(Boolean).join(' ')].filter(Boolean).join(' – ')||c.role||'Unbenannter Kontakt'}
  function contactAddress(c){const street=[c.street,[c.house,c.houseLetter].filter(Boolean).join('')].filter(Boolean).join(' ').trim(),post=c.postbox?`Postfach ${c.postbox}`:'';return [street||post,[c.postal,c.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')}
  function findContact(key){return window.phase5FindContact?.(key)||activeContacts().find(c=>keyOf(c)===key)||null}
  function reference(c){
    if(!c)return null;const pairs=[['Ihr Az.',c.fileNumber],['Vorgangsnummer',c.processNumber],['Ordnungsnummer',c.orderNumber],['Kundennummer',c.customerNumber],['BG-Nummer',c.bgNumber],['Versichertennummer',c.insuranceNumber]];
    const hit=pairs.find(([,v])=>String(v||'').trim());return hit?{label:hit[0],value:String(hit[1]).trim()}:null;
  }
  function withReference(subject,c){const ref=reference(c),s=String(subject||'').trim();if(!ref||s.toLowerCase().includes(ref.value.toLowerCase()))return s;return `${s} – ${ref.label}: ${ref.value}`}
  function effectiveContact(eo,id=currentReport){
    if(eo?.recipientContactKey){const c=findContact(eo.recipientContactKey);if(c)return window.__abPersonView?.(c,eo.recipientPersonId)||c}
    const source=state.ui?.exportOptions?.[id]?.recipientType||eo?.recipientType;
    if(source==='authority')return smartContact(id);
    return null;
  }
  window.phase5EffectiveContact=effectiveContact;

  const previousGet=window.getExportOptions;
  window.getExportOptions=function(id){
    const eo=previousGet(id),source=state.ui?.exportOptions?.[id]?.recipientType||eo.recipientType;
    eo._sourceRecipientType=source;
    const c=effectiveContact(eo,id);
    if(c && (source==='authority'||source==='contact')){
      eo.recipientContactKey=keyOf(c);eo.recipientEmail=c.email||eo.recipientEmail||'';eo.recipientFax=c.fax||eo.recipientFax||'';eo.subject=withReference(eo.subject,c);eo._effectiveContact=c;eo._smartRecipient=source==='authority';
    }
    return eo;
  };
  try{getExportOptions=window.getExportOptions}catch(_e){}

  const previousResolve=window.resolveExportRecipientLabel;
  window.resolveExportRecipientLabel=function(eo){const c=effectiveContact(eo,currentReport);if(c)return [contactName(c),contactAddress(c)].filter(Boolean).join(', ');return previousResolve(eo)};
  try{resolveExportRecipientLabel=window.resolveExportRecipientLabel}catch(_e){}

  const previousRecipientHTML=window.exportRecipientHTML;
  window.exportRecipientHTML=function(eo){const c=effectiveContact(eo,currentReport);if(!c)return previousRecipientHTML(eo);const lines=[];if(c.institution)lines.push(c.institution);const p=[c.title,c.firstName,c.lastName].filter(Boolean).join(' ').trim();if(p&&p!==c.institution)lines.push(p);const street=[c.street,[c.house,c.houseLetter].filter(Boolean).join('')].filter(Boolean).join(' ').trim();if(street)lines.push(street);else if(c.postbox)lines.push(`Postfach ${c.postbox}`);const city=[c.postal,c.city].filter(Boolean).join(' ').trim();if(city)lines.push(city);return lines.map(esc).join('<br>')};
  try{exportRecipientHTML=window.exportRecipientHTML}catch(_e){}

  const previousLines=window.phase3RecipientLines;
  window.phase3RecipientLines=function(eo){const c=effectiveContact(eo,currentReport);if(!c)return previousLines(eo);const lines=[];if(c.institution)lines.push(c.institution);const p=[c.title,c.firstName,c.lastName].filter(Boolean).join(' ').trim();if(p&&p!==c.institution)lines.push(p);const street=[c.street,[c.house,c.houseLetter].filter(Boolean).join('')].filter(Boolean).join(' ').trim();if(street)lines.push(street);else if(c.postbox)lines.push(`Postfach ${c.postbox}`);const city=[c.postal,c.city].filter(Boolean).join(' ').trim();if(city)lines.push(city);return lines.filter(Boolean)};
  try{phase3RecipientLines=window.phase3RecipientLines}catch(_e){}

  function saveRecipientSelection(value){
    ensureExportOptions();const saved=state.ui.exportOptions[currentReport]||getExportOptions(currentReport);
    if(value==='__auto'){saved.recipientType='authority';saved.recipientContactKey='';}
    else if(value==='__court'){saved.recipientType='court';saved.recipientContactKey='';saved.recipientEmail='';saved.recipientFax='';}
    else if(value==='__open'){saved.recipientType='export';saved.recipientContactKey='';saved.recipientEmail='';saved.recipientFax='';}
    else {const c=findContact(value);if(!c)return;saved.recipientType='contact';saved.recipientContactKey=value;saved.recipientEmail=c.email||'';saved.recipientFax=c.fax||'';saved.subject=withReference(saved.subject||defaultExportSubject(currentReport),c);}
    state.ui.exportOptions[currentReport]=saved;saveState();renderReport?.();renderExportDialog();
  }
  window.phase5ChooseExportRecipient=saveRecipientSelection;

  function chooserHTML(){
    const saved=state.ui?.exportOptions?.[currentReport]||{},eo=getExportOptions(currentReport),source=saved.recipientType||eo._sourceRecipientType||eo.recipientType,smart=smartContact(currentReport),effective=effectiveContact(eo,currentReport),cands=smartCandidates(currentReport),active=activeContacts();
    const suggestedKeys=new Set(cands.slice(0,6).map(x=>keyOf(x.contact))),ordered=[...cands.map(x=>x.contact),...active.filter(c=>!suggestedKeys.has(keyOf(c)))];
    const seen=new Set(),unique=ordered.filter(c=>{const k=keyOf(c);if(seen.has(k))return false;seen.add(k);return true});
    let selected='__open';if(source==='court')selected='__court';else if(source==='authority')selected='__auto';else if(source==='contact'&&saved.recipientContactKey)selected=saved.recipientContactKey;
    const opts=[];
    opts.push(`<option value="__auto" ${selected==='__auto'?'selected':''}>Automatisch passenden aktiven Empfänger auswählen (Adressbuch)${smart?` – ${esc(contactName(smart))}`:''}</option>`);
    opts.push(`<option value="__court" ${selected==='__court'?'selected':''}>Betreuungsgericht (Stammdaten)</option>`);
    opts.push(`<option value="__open" ${selected==='__open'?'selected':''}>Kein Empfänger (Leer)</option>`);
    if(unique.length){opts.push('<optgroup label="Aktive Adressen aus Excel">');for(const c of unique){const k=keyOf(c),tag=suggestedKeys.has(k)?'★ ':'';opts.push(`<option value="${escAttr(k)}" ${selected===k?'selected':''}>${tag}${esc(contactName(c))}${c.city?` – ${esc(c.city)}`:''}</option>`)}opts.push('</optgroup>')}
    const preview=effective?`<div class="phase5-recipient-preview"><strong>Verwendeter Empfänger:</strong><br>${esc(contactName(effective))}<br>${esc(contactAddress(effective))}${reference(effective)?`<br><strong>${esc(reference(effective).label)}:</strong> ${esc(reference(effective).value)}`:''}</div>`:`<div class="phase5-recipient-warning">Für diesen Export ist noch kein konkreter Empfänger ausgewählt.</div>`;
    return `<div class="phase5-export-recipient"><div class="phase5-export-recipient-head"><div><strong>Empfänger für diesen Export</strong><small>Die Anwendung schlägt anhand der Dokumentart aktive Einträge aus dem geladenen Excel-Adressverzeichnis vor. Die Auswahl kann hier jederzeit geändert werden.</small></div>${source==='authority'&&smart?'<span class="phase5-smart-badge">Automatisch erkannt</span>':''}</div><select id="phase5ExportRecipientSelect" onchange="phase5ChooseExportRecipient(this.value)">${opts.join('')}</select>${preview}</div>`;
  }

  const previousRender=window.renderExportDialog;
  window.renderExportDialog=function(){previousRender();const summary=document.querySelector('#modalBody .export-summary');if(summary&&!document.getElementById('phase5ExportRecipientSelect'))summary.insertAdjacentHTML('afterend',chooserHTML())};
  try{renderExportDialog=window.renderExportDialog}catch(_e){}

  const previousRun=window.runSelectedExport;
  window.runSelectedExport=async function(){const saved=state.ui?.exportOptions?.[currentReport]||{};if((saved.recipientType||'court')==='export'&&!saved.recipientContactKey){toast('Bitte wähle im Exportdialog zunächst einen Empfänger aus.');const sel=document.getElementById('phase5ExportRecipientSelect');if(window.__exportFehltZeigen)window.__exportFehltZeigen(sel);else sel?.focus();return}return previousRun()};
  try{runSelectedExport=window.runSelectedExport}catch(_e){}

  const previousShowInfo=window.showDocumentInfo;
  window.showDocumentInfo=function(id){previousShowInfo(id);const sel=document.getElementById('docRecipientType'),grid=sel?.closest('.export-config-grid');if(!sel||!grid)return;const saved=state.ui?.exportOptions?.[id]||{},source=saved.recipientType||'court',smart=smartContact(id);if(source==='authority'&&smart&&!document.getElementById('phase5SmartRecipientHint')){const div=document.createElement('div');div.className='wide phase5-smart-hint';div.id='phase5SmartRecipientHint';div.innerHTML=`<strong>Intelligente Vorauswahl:</strong> Für dieses Dokument wurde <strong>${esc(contactName(smart))}</strong>${smart.city?` in ${esc(smart.city)}`:''} als wahrscheinlich passende aktive Adresse erkannt. Die konkrete Auswahl kann im Exportdialog geändert werden.`;grid.insertBefore(div,grid.children[2]||null)}};

  console.info('Phase 5 intelligente Empfängerauswahl',VERSION,'aktiv');
})();
