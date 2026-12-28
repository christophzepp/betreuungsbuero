
(function(){
'use strict';
/* Büro-Dokumente (Nutzerwunsch: KLONEN, nicht umbauen). Fügt bürobezogene Dokumente (ohne Bezug zu
   einer betreuten Person) als normale Einträge in die Dokumentenliste ein – eigene Gruppe „Büro /
   Serienbriefe". Nutzt die bestehende Dokument-/Export-/Versand-Mechanik unverändert:
   - Absender = OFFICE (bereits aus den Bürostammdaten gespeist).
   - Empfänger = frei im Briefkopf editierbar (data-field, pro Dokument gespeichert) + für den Versand
     die vorhandene Empfänger-Auswahl (recipientType 'contact' = Adressbuch / 'manual').
   - Kein Fallbezug im Briefkopf (kein „Betreuung: …", kein Berichtszeitraum) – eigener Header-Zweig. */
function esc2(s){return (typeof esc==='function')?esc(s==null?'':String(s)):String(s==null?'':s)}
function att2(s){return (typeof escAttr==='function')?escAttr(s==null?'':String(s)):String(s==null?'':s)}

const BUERO_DOCS=[
  {id:'buero_freidokument',title:'Büro-Freidokument',icon:'B',subject:'',body:'<p>Sehr geehrte Damen und Herren,</p><p><br></p><p><br></p>'},
  {id:'buero_uebersicht',title:'Übersendung Betreuungsübersicht',icon:'B',subject:'Übersendung der Betreuungsübersicht',body:'<p>Sehr geehrte Damen und Herren,</p><p><br></p><p>anliegend übersende ich die aktuelle Übersicht der von mir geführten Betreuungen.</p><p><br></p><p>Mit freundlichen Grüßen</p>'},
  {id:'buero_aenderung',title:'Änderungsanzeige (§ 25 BtOG)',icon:'B',subject:'Änderungsanzeige nach § 25 BtOG',body:'<p>Sehr geehrte Damen und Herren,</p><p><br></p><p>hiermit zeige ich gemäß § 25 BtOG folgende Änderung(en) meiner registrierungsrelevanten Angaben an:</p><p><br></p><p>- [Anschrift / Erreichbarkeit / Büro- bzw. Personalstruktur / Sonstiges]:</p><p><br></p><p>Um Aktualisierung im Betreuerregister wird gebeten.</p><p><br></p><p>Mit freundlichen Grüßen</p>'}
];
const BUERO_IDS=BUERO_DOCS.map(d=>d.id);
function schemaFor(d){
  return {sections:[{title:'Bürobrief',fields:[
    {id:'bl_subject',label:'Betreff',type:'text',full:true,required:false,defaultValue:d.subject||''},
    {id:'bl_reference',label:'Fette Betreffzeile (optional, unter dem Standard-Betreff)',type:'text',full:true,required:false},
    {id:'bl_body',label:'Dokumenttext',type:'richtext',full:true,required:true,ai:true,defaultValue:d.body||''}
  ]}]};
}
/* Dokumenteninformationen je Bürodokument – mit dem Nutzer abgestimmte Kuratierung
   (23.08.2026). Ohne eigenen Eintrag gelten die allgemeinen Bürowerte darunter. */
const BUERO_DOKINFO_V261={
  buero_freidokument:{template:'--',templateDate:'--',pages:'dynamisch',author:'Betreuungsbüro',authority:'Empfänger laut Anschreiben'},
  buero_uebersicht:{template:'--',templateDate:'--',pages:'dynamisch',author:'Betreuungsbüro',authority:'Stammbehörde (Betreuungsbehörde)'},
  buero_aenderung:{template:'--',templateDate:'--',pages:'dynamisch',author:'Betreuungsbüro',authority:'Stammbehörde (Betreuungsbehörde)'}
};
function reportEntry(d){return Object.assign({id:d.id,title:d.title,icon:d.icon||'B',group:'buero',template:'interne Bürovorlage',templateDate:'--',pages:'dynamisch',author:'Betreuungsbüro',authority:'Bürobezogenes Dokument – keine amtliche Originalvorlage',sourceUrl:'',sourceLabel:'',templateKind:'docx'},BUERO_DOKINFO_V261[d.id]||{})}

// Briefkopf-Zweig für Büro-Dokumente: Absender = Büro, Empfänger frei editierbar, KEIN Fallbezug.
function bueroHeaderHTML(def,report){
  const rv=id=>{try{return (typeof getReportValue==='function'?getReportValue(id,def.id):'')||''}catch(_e){return ''}};
  const O=(typeof OFFICE!=='undefined'&&OFFICE)||{};
  return `<div class="report-head"><div class="letter-address"><div class="sender-line">${esc2(O.name)} · ${esc2(O.address)}</div>`+
    `<div class="recipient"><input data-field="bl_recipient_name" value="${att2(rv('bl_recipient_name'))}" placeholder="Empfänger / Institution">`+
    `<input data-field="bl_recipient_street" value="${att2(rv('bl_recipient_street'))}" placeholder="Straße / Postfach">`+
    `<input data-field="bl_recipient_city" value="${att2(rv('bl_recipient_city'))}" placeholder="PLZ Ort"></div></div>`+
    `<div class="office-box"><div class="box"><strong>${esc2(O.name)}</strong><br>${esc2(O.address)}<br>${esc2(O.phone)} · ${esc2(O.email)}${O.tax?`<br><strong>St.-Nr.:</strong> ${esc2(O.tax)}`:''}</div></div></div>`+
    `<h1 class="report-title">${esc2(def.title)}</h1>`+
    `<div class="report-subtitle no-print" style="color:#8794a1;font-size:11px">Bürobezogenes Dokument (ohne Bezug zu einer betreuten Person, fallunabhängig gespeichert). Empfänger im Briefkopf eintragen oder im Versand aus dem Adressbuch wählen.</div>`+
    `<div class="buerodoc-tools no-print"><button type="button" class="btn light" onclick="window.__bdocArchiveNow&&window.__bdocArchiveNow()">Als Version archivieren</button><button type="button" class="btn light" onclick="window.__bdocShowArchive&&window.__bdocShowArchive()">Büro-Archiv</button><button type="button" class="btn light" onclick="window.__bdocShowSends&&window.__bdocShowSends()">Versandhistorie</button></div>`;
}

function ensureBueroDocs(){
  try{
    if(typeof SCHEMAS!=='undefined')BUERO_DOCS.forEach(d=>{if(!SCHEMAS[d.id])SCHEMAS[d.id]=schemaFor(d);});
    if(typeof REPORT_GROUPS!=='undefined'&&!REPORT_GROUPS.some(g=>g.id==='buero'))REPORT_GROUPS.push({id:'buero',title:'Büro / Serienbriefe'});
    /* Aussendienst (Befund Testlauf 24.08.2026): setup() laeuft ausser beim Parsen auch auf
       appLoginReady und per setTimeout(900) - also NACH dem Auswahlfilter des Laders. Ohne diese
       Schranke trug es abgewaehlte Buero-Dokumente wieder ein, obwohl der Nutzer sie beim Erzeugen
       abgewaehlt hatte. __adDokumentIds ist nur in Aussendienstdateien gesetzt (Buero-Datei und
       aeltere AD-Dateien ohne kopf.dokumente bleiben unveraendert). */
    const adErlaubt=Array.isArray(window.__adDokumentIds)?new Set(window.__adDokumentIds):null;
    if(typeof REPORTS!=='undefined')BUERO_DOCS.forEach(d=>{if(adErlaubt&&!adErlaubt.has(d.id))return;if(!REPORTS.some(r=>r.id===d.id))REPORTS.push(reportEntry(d));});
  }catch(e){console.error('Büro-Dokumente konnten nicht registriert werden:',e);}
}
function wrapHeader(){
  try{
    if(typeof renderReportHeader==='function'&&!renderReportHeader.__bueroWrapped){
      const orig=renderReportHeader;
      renderReportHeader=function(def,report){if(def&&BUERO_IDS.indexOf(def.id)>=0)return bueroHeaderHTML(def,report);return orig(def,report);};
      renderReportHeader.__bueroWrapped=true;
    }
  }catch(e){console.error(e);}
}
// Für den Versand per E-Mail/Fax: neutraler Anschreibentext ohne „Betreuungssache" (kein Fallbezug).
function wrapExportText(){
  try{
    if(typeof defaultExportSubject==='function'&&!defaultExportSubject.__bueroWrapped){
      const o=defaultExportSubject;
      defaultExportSubject=function(id){if(BUERO_IDS.indexOf(id)>=0){try{const s=(typeof getReportValue==='function'&&getReportValue('bl_subject',id))||'';if(s)return s;}catch(_e){}try{if(typeof window.__betreffVorlageEffektiv==='function'&&typeof window.__betreffAufloesenPlain==='function'){const tpl=window.__betreffVorlageEffektiv(id);if(tpl){const b=window.__betreffAufloesenPlain(tpl,id,false);if(b)return b;}}}catch(_e){}const d=(typeof REPORTS!=='undefined')&&REPORTS.find(x=>x.id===id);return (d&&d.title)||'Bürobezogenes Schreiben';}return o(id);};
      defaultExportSubject.__bueroWrapped=true;
    }
    if(typeof defaultExportBody==='function'&&!defaultExportBody.__bueroWrapped){
      const o=defaultExportBody;
      defaultExportBody=function(id){if(BUERO_IDS.indexOf(id)>=0){return 'Sehr geehrte Damen und Herren,\n\nanliegend übersende ich das oben genannte Schreiben zur Kenntnisnahme und gegebenenfalls weiteren Veranlassung.\n\nMit freundlichen Grüßen\n'+OFFICE.name;}return o(id);};
      defaultExportBody.__bueroWrapped=true;
    }
  }catch(e){console.error(e);}
}
// Briefbogen-Export (Ausgabeart „Auf Briefkopf" / „kombiniert"): sauberer Bürobrief ohne
// „Betreuungssache …"/Personenbezug – Absender = Büro, Empfänger + Betreff + Fließtext des Dokuments.
function bueroLetterheadHTML(){
  const rid=(typeof currentReport!=='undefined')?currentReport:'';
  const rget=id=>{try{return (typeof getReportValue==='function'?getReportValue(id,rid):'')||''}catch(_e){return ''}};
  const O=(typeof OFFICE!=='undefined'&&OFFICE)||{};
  const recName=rget('bl_recipient_name'),recStreet=rget('bl_recipient_street'),recCity=rget('bl_recipient_city');
  const recLines=[recName,recStreet,recCity].filter(Boolean).map(esc2).join('<br>');
  const subject=rget('bl_subject'),reference=rget('bl_reference');
  const bodyEl=document.querySelector('#printArea [data-richfield="bl_body"], #printArea .free-rich-content');
  let bodyHtml;
  if(bodyEl){bodyHtml=bodyEl.innerHTML;}
  else{const raw=String(rget('bl_body')||'');bodyHtml=(typeof sanitizeRichHtml==='function')?sanitizeRichHtml(raw):esc2(raw).replace(/\n/g,'<br>');}
  const foot=(typeof officeNameWithDegree==='function')?officeNameWithDegree():(O.name||'');
  const date=(typeof todayDE==='function')?todayDE():'';
  return `<section class="export-letterhead">`+
    `<div class="export-letterhead-header">${esc2(O.name)} (Rechtliche Betreuung)</div>`+
    `<div class="export-sender-line">${esc2(O.name)}, ${esc2(O.address)}</div>`+
    `<div class="export-address">${recLines||'—'}</div>`+
    `<div class="export-date">${esc2(date)}</div>`+
    (subject?`<div class="export-subject" style="font-weight:700;margin:16px 0 2px">${esc2(subject)}</div>`:'')+
    (reference?`<div class="export-reference" style="font-weight:700;margin:0 0 10px">${esc2(reference)}</div>`:'')+
    `<div class="export-body">${bodyHtml}</div>`+
    `<div class="export-letterhead-footer">${esc2(foot)}<br>${esc2(O.address)} | ${esc2(O.phone)} | ${esc2(O.email)}${O.bank?`<br>${esc2(O.bank)} | IBAN: ${esc2(O.iban)} | BIC ${esc2(O.bic)}`:''}${O.tax?`<br>USt.Nr.: ${esc2(O.tax)}`:''}</div>`+
    `</section>`;
}
function wrapLetterhead(){
  try{
    if(typeof buildLetterheadHTML==='function'&&!buildLetterheadHTML.__bueroWrapped){
      const o=buildLetterheadHTML;
      buildLetterheadHTML=function(eo,includeForm){if(typeof currentReport!=='undefined'&&BUERO_IDS.indexOf(currentReport)>=0)return bueroLetterheadHTML();return o(eo,includeForm);};
      buildLetterheadHTML.__bueroWrapped=true;
    }
    // Büro-Dokumente: Standard-Empfänger nicht „Gericht" (kein Fallbezug), Standard-Ausgabe = Briefkopf.
    /* Export- und Unterschriftsvorgaben je Bürodokument (Kuratierung 23.08.2026). */
  const BUERO_EXPORT_V261={
    buero_freidokument:{defaultMode:'letterhead',recipientType:'export'},
    buero_uebersicht:{defaultMode:'letterhead',recipientType:'contact'},
    buero_aenderung:{defaultMode:'letterhead',recipientType:'contact'}
  };
  const BUERO_SIGNATUR_V261={buero_freidokument:'caregiver',buero_uebersicht:'caregiver',buero_aenderung:'caregiver'};
  if(typeof getDocumentOptions==='function'&&!getDocumentOptions.__bueroWrapped){
    const gdo=getDocumentOptions;
    getDocumentOptions=function(id){
      const opt=gdo(id);
      try{
        const vorgabe=BUERO_SIGNATUR_V261[id];
        const saved=(typeof state!=='undefined'&&state.ui&&state.ui.documentOptions&&state.ui.documentOptions[id])||{};
        if(vorgabe&&!(typeof saved.signatureId==='string'&&saved.signatureId!=='')){
          opt.signatureId=vorgabe;
          opt.ownSignature=!['none','blank','defer'].includes(vorgabe);
          opt.signatureBlank=vorgabe==='blank'||vorgabe==='defer';
        }
      }catch(_e){}
      return opt;
    };
    getDocumentOptions.__bueroWrapped=true;
    try{window.getDocumentOptions=getDocumentOptions}catch(_e){}
  }
  if(typeof getExportOptions==='function'&&!getExportOptions.__bueroWrapped){
      const o=getExportOptions;
      getExportOptions=function(id){const eo=o(id);try{if(BUERO_IDS.indexOf(id)>=0){const saved=(typeof state!=='undefined'&&state.ui&&state.ui.exportOptions&&state.ui.exportOptions[id])||{};const vorgabe=BUERO_EXPORT_V261[id]||{};if(!saved.recipientType)eo.recipientType=vorgabe.recipientType||'manual';if(!saved.defaultMode)eo.defaultMode=vorgabe.defaultMode||'letterhead';}}catch(_e){}return eo;};
      getExportOptions.__bueroWrapped=true;
    }
  }catch(e){console.error(e);}
}
/* ===== Fallunabhängiger Büro-Speicher: Inhalte, Archiv (Versionen) und Versandhistorie der
   bürobezogenen Dokumente – bewusst NICHT im Fall-State (state.reports/Server-Fall), sondern in einem
   eigenen localStorage-Speicher. „Klon-Trick": die Standard-Render-/Edit-Pipeline arbeitet weiter auf
   state.reports[bueroId] (Arbeitskopie); nur die PERSISTENZ wird in den Büro-Speicher umgeleitet, und
   flushReportSync überspringt buero_*-IDs (kein Server-Fallbezug). ===== */
const BDOC_KEY='betreuungsbuero.bueroDocs.v1';
function bdocStore(){try{const raw=localStorage.getItem(BDOC_KEY);const v=raw?JSON.parse(raw):null;if(v&&typeof v==='object')return {docs:(v.docs&&typeof v.docs==='object')?v.docs:{},archives:Array.isArray(v.archives)?v.archives:[],sends:Array.isArray(v.sends)?v.sends:[]};}catch(_e){}return {docs:{},archives:[],sends:[]};}
function bdocSaveStore(s){try{localStorage.setItem(BDOC_KEY,JSON.stringify(s));}catch(_e){}}
function bdocUid(){try{return 'bd'+Date.now().toString(36)+Math.random().toString(36).slice(2,7);}catch(_e){return 'bd'+Math.random().toString(36).slice(2);}}
function bdocNowISO(){try{return new Date().toISOString();}catch(_e){return '';}}
function bdocNowDE(){try{return new Date().toLocaleString('de-DE');}catch(_e){return '';}}
function bdocTitle(id){const d=(typeof REPORTS!=='undefined')&&REPORTS.find(r=>r.id===id);return (d&&d.title)||id;}
function bdocClone(x){try{return JSON.parse(JSON.stringify(x||{}));}catch(_e){return {};}}
// Inhalt aus dem Büro-Speicher in die Arbeitskopie laden (überschreibt Seed-Defaults, falls gespeichert).
function bdocLoadInto(id){
  try{const st=bdocStore();const saved=st.docs&&st.docs[id];
    if(saved&&saved.fields&&typeof state!=='undefined'&&state.reports&&state.reports[id]){
      state.reports[id].fields=bdocClone(saved.fields);
      if(saved.meta)state.reports[id].meta=Object.assign(state.reports[id].meta||{},saved.meta);
    }
  }catch(e){console.error(e);}
}
// Arbeitskopie in den Büro-Speicher schreiben.
function bdocPersist(id){
  try{if(typeof state==='undefined'||!state.reports||!state.reports[id])return;
    const st=bdocStore();st.docs[id]={fields:bdocClone(state.reports[id].fields),meta:bdocClone(state.reports[id].meta),updatedAt:bdocNowISO()};bdocSaveStore(st);
  }catch(e){console.error(e);}
}
// --- Archiv (Versionen) ---
window.__bdocArchiveNow=function(){
  const id=(typeof currentReport!=='undefined')?currentReport:'';
  if(BUERO_IDS.indexOf(id)<0){if(typeof toast==='function')toast('Bitte zuerst ein Büro-Dokument öffnen, um dessen aktuellen Stand zu archivieren.');return;}
  bdocPersist(id);
  const st=bdocStore();
  let label='Version '+bdocNowDE();
  try{const p=prompt('Bezeichnung der archivierten Version (optional):',label);if(p!==null&&String(p).trim())label=String(p).trim();else if(p===null)return;}catch(_e){}
  st.archives.unshift({id:bdocUid(),docId:id,docTitle:bdocTitle(id),at:bdocNowISO(),atDE:bdocNowDE(),label:label,fields:bdocClone(state.reports[id].fields),meta:bdocClone(state.reports[id].meta)});
  bdocSaveStore(st);
  if(typeof toast==='function')toast('Büro-Dokument als Version archiviert.');
};
window.__bdocRestoreArchive=function(archiveId){
  const st=bdocStore();const a=st.archives.find(x=>x.id===archiveId);if(!a)return;
  try{if(typeof confirm==='function'&&!confirm('Diese Version in „'+a.docTitle+'" laden? Der aktuelle Stand wird überschrieben (vorher ggf. archivieren).'))return;}catch(_e){}
  if(typeof state!=='undefined'&&state.reports&&state.reports[a.docId]){
    state.reports[a.docId].fields=bdocClone(a.fields);
    state.reports[a.docId].meta=Object.assign(state.reports[a.docId].meta||{},a.meta||{});
    bdocPersist(a.docId);
    if(typeof closeModal==='function')closeModal();
    if(typeof openReport==='function')openReport(a.docId);else if(typeof renderReport==='function')renderReport();
  }
  if(typeof toast==='function')toast('Archivierte Version geladen.');
};
window.__bdocDeleteArchive=function(archiveId){
  try{if(typeof confirm==='function'&&!confirm('Diese archivierte Version endgültig löschen?'))return;}catch(_e){}
  const st=bdocStore();st.archives=st.archives.filter(x=>x.id!==archiveId);bdocSaveStore(st);window.__bdocShowArchive();
};
// Büroweites Archiv im IDENTISCHEN Design wie das Fall-Archiv (v152: aufklappbare Karten mit
// Archivname, Notizen und Aktionsspalte). Self-contained: die Fall-Funktionen (renderArchiveView
// etc.) lesen aus state.archives und dürfen NICHT für Büro-Datensätze verwendet werden.
window.__bdocArchExpanded=window.__bdocArchExpanded||new Set();
window.__bdocArchToggle=function(id){const k=String(id);if(window.__bdocArchExpanded.has(k))window.__bdocArchExpanded.delete(k);else window.__bdocArchExpanded.add(k);window.__bdocShowArchive();};
window.__bdocArchExpandAll=function(open){const st=bdocStore();const filter=window.__bdocArchiveDocFilter||'__all';st.archives.filter(a=>filter==='__all'||a.docId===filter).forEach(a=>{if(open)window.__bdocArchExpanded.add(String(a.id));else window.__bdocArchExpanded.delete(String(a.id));});window.__bdocShowArchive();};
window.__bdocArchFav=function(id){const st=bdocStore();const a=st.archives.find(x=>x.id===id);if(!a)return;st.favByDoc=st.favByDoc||{};if(st.favByDoc[a.docId]===id)delete st.favByDoc[a.docId];else st.favByDoc[a.docId]=id;bdocSaveStore(st);window.__bdocShowArchive();};
window.__bdocArchSave=function(id){const st=bdocStore();const a=st.archives.find(x=>x.id===id);if(!a)return;const nEl=document.getElementById('bdArchName-'+id),tEl=document.getElementById('bdArchNotes-'+id);if(nEl&&nEl.value.trim())a.label=nEl.value.trim();if(tEl)a.notes=tEl.value;bdocSaveStore(st);window.__bdocShowArchive();if(typeof toast==='function')toast('Archivname und Notizen wurden gespeichert.');};
window.__bdocArchSuggest=function(id){const st=bdocStore();const a=st.archives.find(x=>x.id===id);if(!a)return;const f=a.fields||{};const rec=f.bl_recipient_name||'';const subj=f.bl_subject||'';const body=String(f.bl_body||'').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim();const parts=[];if(rec)parts.push('Empfänger: '+rec);if(subj)parts.push('Betreff: '+subj);if(body)parts.push(body.slice(0,220));const note=parts.join(' · ')||('Archivfassung vom '+(a.atDE||a.at));const tEl=document.getElementById('bdArchNotes-'+id);if(tEl)tEl.value=note;if(typeof toast==='function')toast('Lokaler Notizvorschlag eingesetzt. Zum Behalten „Speichern".');};
// KI-Zusammenfassung für Büro-Archivfassungen (Parität zum Fall-Archiv, generateArchiveNoteWithAIV151).
window.__bdocArchAiSummary=async function(id){
  const st=bdocStore();const a=st.archives.find(x=>x.id===id);
  if(!a){if(typeof toast==='function')toast('Die Archivfassung wurde nicht gefunden.');return;}
  const field=document.getElementById('bdArchNotes-'+id),button=document.getElementById('bdArchAiBtn-'+id);
  if(!field)return;
  if(typeof ensureAIConfig!=='function'||typeof providerCall!=='function'){if(typeof toast==='function')toast('Die KI-Direktverbindung ist in dieser Version nicht verfügbar.');return;}
  const cfg=ensureAIConfig(),provider=cfg.provider;
  if(typeof aiProviderKeyConfigured==='function'&&!aiProviderKeyConfigured(provider)){if(typeof showAISettings==='function')showAISettings();if(typeof toast==='function')toast('Bitte zunächst die KI-Direktverbindung konfigurieren.');return;}
  const f=a.fields||{};const rec=f.bl_recipient_name||'';const subj=f.bl_subject||'';const body=String(f.bl_body||'').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim();
  const ctx=[a.docTitle?('Dokument: '+a.docTitle):'',rec?('Empfänger: '+rec):'',subj?('Betreff: '+subj):'',body?('Inhalt: '+body.slice(0,2000)):''].filter(Boolean).join('\n')||('Archivfassung vom '+(a.atDE||a.at));
  const schema={type:'object',properties:{summary:{type:'string'}},required:['summary'],additionalProperties:false};
  const prompt=window.__aiTpl('arch.note.office')+`${ctx}`;
  const oldText=button?button.textContent:'KI-Zusammenfassung';
  if(button){button.disabled=true;button.textContent='KI arbeitet ...';}
  try{
    if(typeof setAIStatus==='function')setAIStatus(provider,'busy');
    const result=await providerCall(prompt,schema,cfg,[],'analysis',[]);
    let summary=String(result?.summary||result?.note||result?.text||'').replace(/\s+/g,' ').trim();
    if(!summary)throw new Error('Die KI hat keine Zusammenfassung zurückgegeben.');
    summary=summary.slice(0,1000);
    field.value=field.value.trim()?`${field.value.trim()}\n\n${summary}`:summary;
    field.focus();field.dispatchEvent(new Event('input',{bubbles:true}));
    if(typeof setAIStatus==='function')setAIStatus(provider,'verified');
    if(typeof toast==='function')toast('KI-Zusammenfassung wurde eingefügt. Bitte prüfen und anschließend speichern.');
  }catch(error){console.error(error);if(typeof setAIStatus==='function')setAIStatus(provider,'error');if(typeof toast==='function')toast('KI-Zusammenfassung fehlgeschlagen: '+(error?.message||error));}
  finally{if(button){button.disabled=false;button.textContent=oldText;}}
};
window.__bdocArchJson=function(id){const st=bdocStore();const a=st.archives.find(x=>x.id===id);if(!a)return;try{const blob=new Blob([JSON.stringify(a,null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const el=document.createElement('a');el.href=url;el.download=String(a.label||a.docTitle||'Büro-Archiv').replace(/[^\w .-]+/g,'_')+'.json';document.body.appendChild(el);el.click();el.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);}catch(e){console.error(e);}};
window.__bdocShowArchive=function(){
  window.__modalBueroWide=true;
  const st=bdocStore();
  const filter=window.__bdocArchiveDocFilter||'__all';
  const items=st.archives.filter(a=>filter==='__all'||a.docId===filter);
  const favByDoc=st.favByDoc||{};
  // Parität zum Fall-Archiv (Nutzerwunsch: identisches Design/Funktion): Button IMMER anzeigen -
  // ist gerade kein Büro-Dokument geöffnet, gibt __bdocArchiveNow einen erklärenden Hinweis.
  const archBtn=`<button class="btn" type="button" onclick="window.__bdocArchiveNow&&window.__bdocArchiveNow()">Aktuellen Stand archivieren</button>`;
  const toolbar=`<div class="archive-toolbar"><div><label for="bdocArchiveDocSel">Dokument</label><select id="bdocArchiveDocSel" onchange="window.__bdocArchiveDocFilter=this.value;window.__bdocShowArchive()"><option value="__all" ${filter==='__all'?'selected':''}>Alle Büro-Dokumente</option>${BUERO_DOCS.map(d=>`<option value="${d.id}" ${filter===d.id?'selected':''}>${esc2(d.title)}</option>`).join('')}</select></div>${archBtn}</div>`;
  let body;
  if(!items.length){
    body='<div class="archive-empty">Für die Auswahl sind noch keine archivierten Fassungen vorhanden. Nutze im Dokument „Als Version archivieren".</div>';
  }else{
    const controls=`<div class="archive-list-controls-v152"><div class="archive-list-controls-buttons-v152"><button class="archive-list-control-button-v152" type="button" onclick="window.__bdocArchExpandAll(true)">Alle aufklappen</button><button class="archive-list-control-button-v152" type="button" onclick="window.__bdocArchExpandAll(false)">Alle zuklappen</button></div><div class="archive-list-count-v152">${items.length} Archivfassung${items.length===1?'':'en'}</div></div>`;
    const cards=items.map(a=>{
      const isFav=favByDoc[a.docId]===a.id;
      const expanded=window.__bdocArchExpanded.has(String(a.id));
      const name=a.label||a.docTitle||'Archivfassung';
      const meta=`Archiviert: ${esc2(a.atDE||a.at)} · Dokument: ${esc2(a.docTitle)}${isFav?' · bevorzugte Fassung':''}`;
      const preview=esc2(String(a.notes||'').replace(/\s+/g,' ').trim().slice(0,160));
      return `<div class="archive-item archive-item-v152 ${isFav?'favorite':''} ${expanded?'expanded':'collapsed'}">
        <div class="archive-summary-v152">
          <button class="archive-star" type="button" title="${isFav?'Bevorzugte Fassung':'Als bevorzugte Fassung markieren'}" onclick="window.__bdocArchFav('${a.id}')">${isFav?'★':'☆'}</button>
          <button class="archive-toggle-v152" type="button" aria-expanded="${expanded?'true':'false'}" onclick="window.__bdocArchToggle('${a.id}')" title="${expanded?'Archivfassung zuklappen':'Archivfassung aufklappen'}">
            <span class="archive-chevron-v152">▶</span>
            <span class="archive-summary-text-v152"><span class="archive-summary-title-v152">${esc2(name)}</span><span class="archive-summary-meta-v152">${meta}</span>${preview?`<span class="archive-summary-note-v152">${preview}</span>`:''}</span>
          </button>
        </div>
        <div class="archive-details-v152 ${expanded?'':'hidden'}">
          <div class="archive-editor-v148">
            <label for="bdArchName-${a.id}">Archivname</label>
            <input class="archive-name-input-v148" id="bdArchName-${a.id}" value="${att2(name)}">
            <div class="archive-meta-v148">${meta}</div>
            <label for="bdArchNotes-${a.id}">Notizen zu dieser Archivfassung</label>
            <textarea class="archive-notes-input-v148" id="bdArchNotes-${a.id}" placeholder="z. B. Empfänger, Anlass, Besonderheiten oder kurze Zusammenfassung">${esc2(a.notes||'')}</textarea>
            <div class="archive-suggestion-hint-v148">Der lokale Vorschlag bleibt vollständig im Browser. Die KI-Zusammenfassung überträgt den Inhalt dieser Archivfassung an den in der KI-Direktverbindung ausgewählten Anbieter.</div>
          </div>
          <div class="archive-actions archive-actions-v148">
            <button type="button" class="btn" onclick="window.__bdocArchSave('${a.id}')">Speichern</button>
            <button type="button" onclick="window.__bdocArchSuggest('${a.id}')">Lokaler Vorschlag</button>
            <button type="button" id="bdArchAiBtn-${a.id}" onclick="window.__bdocArchAiSummary('${a.id}')">KI-Zusammenfassung</button>
            <button type="button" onclick="window.__bdocRestoreArchive('${a.id}')">Als Vorlage übernehmen</button>
            <button type="button" onclick="window.__bdocArchJson('${a.id}')">JSON</button>
            <button type="button" class="danger" onclick="window.__bdocDeleteArchive('${a.id}')">Löschen</button>
          </div>
        </div>
      </div>`;
    }).join('');
    body=`${controls}<div class="archive-list archive-list-v148 archive-list-v152 modal-scroll">${cards}</div><div class="archive-note">Fallunabhängiges Archiv der bürobezogenen Dokumente. Der Stern kennzeichnet die bevorzugte Fassung; Versionen lassen sich jederzeit wieder in das jeweilige Dokument laden.</div>`;
  }
  document.getElementById('modalTitle').textContent='Archivierte Formulare';
  document.getElementById('modalBody').innerHTML=`${toolbar}<div id="mobileOfficeArchive">${body}</div>`;
  document.getElementById('modal').classList.remove('hidden');
  if(typeof window.__insertModalCaseSwitcher==='function')window.__insertModalCaseSwitcher(window.__bdocShowArchive,'archive');
};
// --- Versandhistorie ---
window.__bdocRecordSend=function(id,info){
  try{if(BUERO_IDS.indexOf(id)<0)return;const st=bdocStore();st.sends.unshift(Object.assign({id:bdocUid(),docId:id,docTitle:bdocTitle(id),at:bdocNowISO(),atDE:bdocNowDE()},info||{}));if(st.sends.length>500)st.sends=st.sends.slice(0,500);bdocSaveStore(st);}catch(e){console.error(e);}
};
window.__bdocDeleteSend=function(sid){
  try{if(typeof confirm==='function'&&!confirm('Diesen Versandeintrag löschen?'))return;}catch(_e){}
  const st=bdocStore();st.sends=st.sends.filter(x=>x.id!==sid);bdocSaveStore(st);window.__bdocShowSends();
};
// Büroweite Versandhistorie im IDENTISCHEN Design wie die Fall-Historie (phase4: Filterleiste,
// Status-Badge, mehrfach bestätigbare Versandwege, rechtsbündige JSON/Löschen-Zeile). Self-contained –
// die phase4*-Funktionen schreiben in den Fall-State/die Falldokumentation und dürfen hier NICHT laufen.
function bdocSendChannels(s){if(!Array.isArray(s.confirmedChannels))s.confirmedChannels=[];return [...new Set(s.confirmedChannels.filter(c=>['mail','ebo','fax','post','print'].includes(c)))];}
function bdocChLabel(c){return (typeof phase4ChannelLabel==='function')?phase4ChannelLabel(c):(({mail:'Mail',ebo:'eBO',fax:'Fax',post:'Post',print:'Druck'})[c]||c||'');}
function bdocSendStatusKey(s){const cs=bdocSendChannels(s);if(cs.some(c=>c!=='print'))return 'sent';if(cs.includes('print'))return 'printed';return 'created';}
function bdocSendStatusLabel(s){const cs=bdocSendChannels(s),sent=cs.filter(c=>c!=='print'),printed=cs.includes('print');if(sent.length&&printed)return 'Versendet · '+sent.map(bdocChLabel).join(', ')+' + gedruckt';if(sent.length)return 'Versendet · '+sent.map(bdocChLabel).join(', ');if(printed)return 'Gedruckt';return 'Erstellt';}
window.__bdocSendMark=function(id,channel){const st=bdocStore();const s=st.sends.find(x=>x.id===id);if(!s||!channel)return;const cs=bdocSendChannels(s);const i=cs.indexOf(channel);if(i<0)cs.push(channel);else cs.splice(i,1);s.confirmedChannels=cs;bdocSaveStore(st);window.__bdocShowSends();if(typeof toast==='function')toast(i<0?('✓ '+bdocChLabel(channel)+' wurde als Versandweg bestätigt.'):('Bestätigung für '+bdocChLabel(channel)+' wurde entfernt.'));};
// Jüngsten Büro-Versandeintrag eines Dokuments einen Kanal als bestätigt setzen (für den Post-Export-Dialog,
// da Büro-Dokumente nicht in der Fall-Exporthistorie geführt werden). Ohne UI-Refresh (Dialog bleibt offen).
window.__bdocMarkLatestSend=function(docId,channel){try{if(!docId||typeof BUERO_IDS==='undefined'||BUERO_IDS.indexOf(docId)<0||!channel)return false;const st=bdocStore();const s=st.sends.find(x=>x.docId===docId);if(!s)return false;const cs=bdocSendChannels(s);if(!cs.includes(channel)){cs.push(channel);s.confirmedChannels=cs;bdocSaveStore(st);}return true;}catch(_e){return false;}};
window.__bdocSendCopy=async function(id){const st=bdocStore();const s=st.sends.find(x=>x.id===id);if(!s)return;const txt='Empfänger: '+(s.recipient||'')+'\nBetreff: '+(s.subject||'');try{await navigator.clipboard.writeText(txt);}catch(_e){const ta=document.createElement('textarea');ta.value=txt;document.body.appendChild(ta);ta.select();try{document.execCommand('copy');}catch(__e){}ta.remove();}if(typeof toast==='function')toast('Empfänger und Betreff wurden kopiert.');};
window.__bdocSendOpenMail=function(id){const st=bdocStore();const s=st.sends.find(x=>x.id===id);if(!s)return;try{window.location.href='mailto:'+encodeURIComponent(s.recipientEmail||'')+'?subject='+encodeURIComponent(s.subject||'');}catch(_e){}};
window.__bdocSendOpenEbo=function(){try{const g=(typeof getExportGlobal==='function')?(getExportGlobal()||{}):{};if(g.eboInboxUrl)window.open(g.eboInboxUrl,'_blank','noopener');else if(typeof toast==='function')toast('Kein eBO-Postfach in den Versand-Zugangsdaten hinterlegt.');}catch(_e){}};
window.__bdocSendOpenFax=function(){try{const g=(typeof getExportGlobal==='function')?(getExportGlobal()||{}):{};if(g.simpleFaxInboxUrl)window.open(g.simpleFaxInboxUrl,'_blank','noopener');else if(typeof toast==='function')toast('Kein Fax-Dienst in den Versand-Zugangsdaten hinterlegt.');}catch(_e){}};
window.__bdocSendNote=function(id){const st=bdocStore();const s=st.sends.find(x=>x.id===id);if(!s)return;let n;try{n=prompt('Notiz zum Versand/Export:',s.note||'');}catch(_e){n=null;}if(n===null)return;s.note=String(n).trim();bdocSaveStore(st);window.__bdocShowSends();};
window.__bdocSendJson=function(id){const st=bdocStore();const s=st.sends.find(x=>x.id===id);if(!s)return;try{const blob=new Blob([JSON.stringify(s,null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const el=document.createElement('a');el.href=url;el.download=(String(s.atDE||'').replace(/[^\d]/g,'').slice(0,12)+' '+String(s.docTitle||'Versand')).replace(/[^\w .-]+/g,'_')+'.json';document.body.appendChild(el);el.click();el.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);}catch(e){console.error(e);}};
function bdocSendListHTML(){
  const st=bdocStore();
  const docFilter=window.__bdocSendDocFilter||'__all';
  const statusF=window.__bdocSendStatusFilter||'all';
  const chanF=window.__bdocSendChanFilter||'all';
  const q=String(window.__bdocSendSearch||'').toLowerCase();
  const list=st.sends.filter(s=>docFilter==='__all'||s.docId===docFilter).filter(s=>{const cs=bdocSendChannels(s),ds=bdocSendStatusKey(s);return (statusF==='all'||ds===statusF||(statusF==='printed'&&cs.includes('print')))&&(chanF==='all'||cs.includes(chanF))&&(!q||[s.docTitle,s.recipient,s.subject,s.method].join(' ').toLowerCase().includes(q));});
  if(!list.length)return '<div class="archive-empty">Keine passenden Export- oder Versandvorgänge vorhanden.</div>';
  return list.map(s=>{
    const cs=bdocSendChannels(s),ds=bdocSendStatusKey(s);
    const cls=ch=>cs.includes(ch)?'confirmed':'';
    const meta=esc2(s.atDE||s.at)+(s.method?' · '+esc2(s.method):'')+(s.filename?'<br>'+esc2(s.filename):'');
    return `<div class="phase4-history-item"><div class="phase4-history-head"><div><div class="phase4-history-title">${esc2(s.docTitle)}</div><div class="phase4-history-meta">${meta}</div></div><span class="phase4-status ${ds}">${esc2(bdocSendStatusLabel(s))}</span></div>`+
    `<div class="phase4-history-summary"><strong>Empfänger:</strong> ${esc2(s.recipient||'–')}<br><strong>Betreff:</strong> ${esc2(s.subject||'–')}${s.pages?`<br><strong>Seiten:</strong> ${esc2(String(s.pages))}`:''}${cs.length?`<br><strong>Bestätigte Wege:</strong> ${esc2(cs.map(bdocChLabel).join(', '))}`:''}${s.note?`<br><strong>Notiz:</strong> ${esc2(s.note)}`:''}</div>`+
    `<div class="phase4-history-actions"><button onclick="window.__bdocSendCopy('${s.id}')">Kopieren</button><button onclick="window.__bdocSendOpenMail('${s.id}')">Mail öffnen</button><button onclick="window.__bdocSendOpenEbo('${s.id}')">eBO öffnen</button><button onclick="window.__bdocSendOpenFax('${s.id}')">Fax öffnen</button>`+
    `<button class="${cls('mail')}" onclick="window.__bdocSendMark('${s.id}','mail')">Mail versendet</button><button class="${cls('ebo')}" onclick="window.__bdocSendMark('${s.id}','ebo')">eBO versendet</button><button class="${cls('fax')}" onclick="window.__bdocSendMark('${s.id}','fax')">Fax versendet</button><button class="${cls('post')}" onclick="window.__bdocSendMark('${s.id}','post')">Post versendet</button><button class="${cls('print')}" onclick="window.__bdocSendMark('${s.id}','print')">Gedruckt</button>`+
    `<button onclick="window.__bdocSendNote('${s.id}')">Notiz</button>`+
    `<div class="phase4-actions-right"><button class="phase4-json-button" onclick="window.__bdocSendJson('${s.id}')">JSON herunterladen</button><button class="danger" onclick="window.__bdocDeleteSend('${s.id}')">Löschen</button></div></div></div>`;
  }).join('');
}
window.__bdocSendRefresh=function(){const el=document.getElementById('bdocSendList');if(el)el.innerHTML=bdocSendListHTML();};
window.__bdocShowSends=function(){
  window.__modalBueroWide=true;
  const docFilter=window.__bdocSendDocFilter||'__all';
  const statusF=window.__bdocSendStatusFilter||'all';
  const chanF=window.__bdocSendChanFilter||'all';
  const docSel=`<div class="archive-toolbar"><div><label for="bdocSendDocSel">Dokument</label><select id="bdocSendDocSel" onchange="window.__bdocSendDocFilter=this.value;window.__bdocShowSends()"><option value="__all" ${docFilter==='__all'?'selected':''}>Alle Büro-Dokumente</option>${BUERO_DOCS.map(d=>`<option value="${d.id}" ${docFilter===d.id?'selected':''}>${esc2(d.title)}</option>`).join('')}</select></div></div>`;
  const intro='<p style="margin-top:0;color:#5c6d78">Hier werden erstellte Ausgaben und bewusst bestätigte Versandwege der bürobezogenen Dokumente dokumentiert. Mehrere Versandwege können gleichzeitig bestätigt werden. Ein erneuter Klick hebt die jeweilige Bestätigung wieder auf.</p>';
  const opt=(v,cur,lbl)=>`<option value="${v}"${cur===v?' selected':''}>${lbl}</option>`;
  const toolbar=`<div class="phase4-history-toolbar"><div><label>Status</label><select onchange="window.__bdocSendStatusFilter=this.value;window.__bdocSendRefresh()">${opt('all',statusF,'Alle')}${opt('created',statusF,'Erstellt')}${opt('sent',statusF,'Versendet')}${opt('printed',statusF,'Gedruckt')}</select></div><div><label>Versandweg</label><select onchange="window.__bdocSendChanFilter=this.value;window.__bdocSendRefresh()">${opt('all',chanF,'Alle')}${opt('mail',chanF,'Mail')}${opt('ebo',chanF,'eBO')}${opt('fax',chanF,'Fax')}${opt('post',chanF,'Post')}${opt('print',chanF,'Druck')}</select></div><div style="flex:1"><label>Suche</label><input style="width:100%" value="${att2(window.__bdocSendSearch||'')}" oninput="window.__bdocSendSearch=this.value;window.__bdocSendRefresh()" placeholder="Dokument, Empfänger, Betreff …"></div></div>`;
  document.getElementById('modalTitle').textContent='Export- und Versandhistorie';
  document.getElementById('modalBody').innerHTML=`${docSel}${intro}${toolbar}<div id="bdocSendList" class="phase4-history-list modal-scroll" style="margin-top:10px">${bdocSendListHTML()}</div>`;
  document.getElementById('modal').classList.remove('hidden');
  if(typeof window.__insertModalCaseSwitcher==='function')window.__insertModalCaseSwitcher(window.__bdocShowSends,'history');
};
// Persistenz-/Lade-/Historie-Hooks (Klon-Trick: bestehende Pipeline nutzen, Persistenz umleiten)
function wrapBdocPersistence(){
  try{
    // seedReport: nach dem Seeden der Defaults den gespeicherten Büro-Inhalt laden (VOR dem saveState
    // innerhalb von openReport, damit keine Defaults den Speicher überschreiben).
    if(typeof seedReport==='function'&&!seedReport.__bdocWrapped){
      const o=seedReport;
      seedReport=function(id){const r=o.apply(this,arguments);try{if(BUERO_IDS.indexOf(id)>=0)bdocLoadInto(id);}catch(_e){}return r;};
      seedReport.__bdocWrapped=true;
    }
    // Persistenz NUR bei echten Nutzereingaben (source==='manual'), NICHT beim Default-Seeding
    // (source==='master') – sonst würde beim Fallwechsel der frisch geseedete Leerstand den
    // gespeicherten Inhalt im Büro-Speicher überschreiben.
    if(typeof setReportValue==='function'&&!setReportValue.__bdocWrapped){
      const o=setReportValue;
      setReportValue=function(reportId,id,value,source){const r=o.apply(this,arguments);try{if(source==='manual'&&BUERO_IDS.indexOf(reportId)>=0)bdocPersist(reportId);}catch(_e){}return r;};
      setReportValue.__bdocWrapped=true;
      try{window.setReportValue=setReportValue;}catch(_e){}
    }
    // runSelectedExport: Versand/Export eines Büro-Dokuments in der Historie erfassen.
    if(typeof runSelectedExport==='function'&&!runSelectedExport.__bdocWrapped){
      const o=runSelectedExport;
      runSelectedExport=function(){const id=(typeof currentReport!=='undefined')?currentReport:'';let info=null;
        try{if(BUERO_IDS.indexOf(id)>=0){const rget=k=>{try{return getReportValue(k,id)||'';}catch(_e){return '';}};const mode=(typeof activeExportMode!=='undefined')?activeExportMode:'';info={recipient:rget('bl_recipient_name'),subject:rget('bl_subject')||bdocTitle(id),method:mode==='letterhead'?'Briefbogen-PDF':(mode==='print'?'Druck':(mode==='combined'?'Briefbogen+Formular':'Export'))};}}catch(_e){}
        const r=o.apply(this,arguments);
        try{if(info&&window.__bdocRecordSend)window.__bdocRecordSend(id,info);}catch(_e){}
        return r;};
      runSelectedExport.__bdocWrapped=true;
    }
  }catch(e){console.error(e);}
}
function bdocInjectCss(){
  if(document.getElementById('buerodocs-style-v1'))return;
  const s=document.createElement('style');s.id='buerodocs-style-v1';
  s.textContent='.buerodoc-tools{display:flex;gap:8px;flex-wrap:wrap;margin:8px 0 2px}.buerodoc-tools .btn{font-size:12px;padding:5px 11px}.bdoc-intro{font-size:12.5px;color:#4f6676;background:#f3f8fb;border:1px solid #c4d6e1;border-radius:7px;padding:8px 10px;margin:0 0 12px}.bdoc-histlist{display:flex;flex-direction:column;gap:6px;max-height:56vh;overflow:auto}.bdoc-histrow{display:flex;align-items:center;gap:10px;justify-content:space-between;border:1px solid #dbe6ef;border-radius:8px;padding:8px 11px;background:#fff}.bdoc-histrow strong{font-size:13px;color:#23425a}.bdoc-hmeta{font-size:11.5px;color:#6a7c8b;margin-top:2px}.bdoc-hact{display:flex;gap:6px;flex:0 0 auto}.bdoc-hact .btn{font-size:11.5px;padding:4px 9px}.bdoc-empty{color:#6a7c8b;font-size:12.5px;padding:14px;text-align:center}';
  document.head.appendChild(s);
}
function setup(){ensureBueroDocs();wrapHeader();wrapExportText();wrapLetterhead();wrapBdocPersistence();bdocInjectCss();try{if(typeof currentReport!=='undefined'&&BUERO_IDS.indexOf(currentReport)>=0)bdocLoadInto(currentReport);}catch(_e){}try{if(typeof buildNav==='function')buildNav();}catch(_e){}}
setup();
window.addEventListener('appLoginReady',()=>{setup();});
setTimeout(setup,900);
window.__ensureBueroDocs=ensureBueroDocs;
})();
