
/* Version 0.94 – bestätigte Versandwege in 02 - Betreuungsverlauf übernehmen */
function phase4ExcelContact(channel){return ({mail:'Schriftlich (E-Mail)',ebo:'Online',fax:'Schriftlich (Brief, Fax)',post:'Schriftlich (Brief, Fax)',print:'Schriftlich (Brief, Fax)'})[channel]||'Online'}
function phase4ExcelClassification(e){
  const hay=[e.recipient,e.documentTitle,e.subject,e.reportId].join(' ').toLowerCase();
  let actorGroup='Sonstige Akteure',actor='Sozialverwaltungsbehörde';
  if(/betreuungsgericht|amtsgericht|gericht/.test(hay)){actorGroup='Gerichte, Betreuungsbehörden & Justiz';actor='Betreuungsgericht (Amtsgericht)'}
  else if(/jobcenter|bürgergeld|sgb\s*ii/.test(hay)){actorGroup='Sozialleistungsträger & öffentliche Stellen';actor='Jobcenter'}
  else if(/familienkasse|kindergeld/.test(hay)){actorGroup='Sozialleistungsträger & öffentliche Stellen';actor='Agentur für Arbeit'}
  else if(/krankenkasse|pflegekasse/.test(hay)){actorGroup='Gesundheit, Pflege & Rehabilitation';actor='Krankenkasse / Pflegekasse'}
  else if(/vermieter|miet|wohnung/.test(hay)){actorGroup='Wohnen, Energie & Kommunikation';actor='Vermieter:in / Wohnungsunternehmen / Hausverwaltung'}
  else if(/bank|sparkasse|iban/.test(hay)){actorGroup='Finanzen, Vermögen & Schulden';actor='Bank / Sparkasse'}
  let detail='Dokumentenversand';
  if(e.reportId==='citizen_benefit_renewal'||/weiterbewilligungsantrag/.test(hay))detail='Weiterbewilligungsantrag';
  else if(/jahresbericht|entwicklungsbericht/.test(hay))detail='Jahresbericht / Entwicklungsbericht';
  return {actorGroup,actor,type:'Anträge, Verfahren & Rechtliches',detail};
}
phase4MarkStatus=function(id,status,channel){
  const e=phase4Find(id);if(!e)return;
  e.status=status;e.channel=channel||'';e.sentAt=['sent','printed'].includes(status)?new Date().toISOString():'';
  phase4Event(e,status,status==='sent'?`Versand per ${phase4ChannelLabel(channel)} bestätigt`:status==='printed'?'Druck bestätigt':'Eintrag verworfen');
  phase4SyncCaseHistory(e);saveState();phase4RefreshConfirmButtons(id);
  toast(status==='sent'?`✓ Als per ${phase4ChannelLabel(channel)} versendet markiert und für den Betreuungsverlauf vorgemerkt.`:status==='printed'?'✓ Als gedruckt markiert und für den Betreuungsverlauf vorgemerkt.':'Status aktualisiert.');
  if(document.getElementById('phase4HistoryList'))phase4RefreshHistory();
}
showPostExportDialog=function(eo,d,result){
 const entry=phase4CreateHistory(eo,d,result);phase4CurrentHistoryId=entry.id;
 document.getElementById('modalTitle').textContent='Export und Versand';
 const parts=(result?.parts||[]).map(p=>`${esc(p.label)} (${p.pages} S.)`).join('<br>');
 // Mail-Editor (Plan Abschnitt Z): direkter SMTP-Versand als Ergaenzung zum bisherigen mailto:-basierten
 // "Mail öffnen" (bleibt bewusst unveraendert bestehen, Nutzerwunsch "Lasse die Option zum Öffnen des
 // E-Mails-Programm aber drin"). Button nur sichtbar, wenn eine buerobezogene SMTP-Konfiguration
 // hinterlegt ist (window.__officeCredentials.smtpConfigured, vom Server beim Login mitgegeben).
 const smtpReady=!!(window.__officeCredentials&&window.__officeCredentials.smtpConfigured);
 const directMailBtnHTML=smtpReady?`<button class="btn" onclick="window.openMailEditor({entryId:'${escAttr(entry.id)}',reportId:'${escAttr(currentReport)}',recipientEmail:'${escAttr(entry.recipientEmail||'')}',subject:'${escAttr(entry.subject||'')}',body:''})">Direkt per Mail senden</button>`:'';
 document.getElementById('modalBody').innerHTML=`<p>Die Ausgabe wurde erstellt. Du kannst nun den Versand vorbereiten. Das Öffnen eines Dienstes wird nur als <strong>vorbereitet</strong> protokolliert.</p><div class="export-summary"><strong>Dokument:</strong> ${esc(entry.documentTitle)}<br><strong>Dateiname:</strong> ${esc(entry.filename)}${entry.pages?`<br><strong>Seitenzahl:</strong> ${entry.pages}`:''}${parts?`<br><strong>Bestandteile:</strong><br>${parts}`:''}<br><strong>Empfänger:</strong> ${esc(entry.recipient)}<br><strong>Betreff:</strong> ${esc(entry.subject)}${entry.recipientEmail?`<br><strong>E-Mail:</strong> ${esc(entry.recipientEmail)}`:''}${entry.recipientFax?`<br><strong>Fax:</strong> ${esc(entry.recipientFax)}`:''}</div><div class="phase4-send-grid"><div class="phase4-send-row phase4-send-row-primary">${directMailBtnHTML}<button class="btn light" onclick="phase4Copy('${escAttr(entry.id)}')">Kopieren</button><button class="btn" onclick="phase4OpenMail('${escAttr(entry.id)}')">Mail öffnen</button><button class="btn light" onclick="phase4OpenBcc('${escAttr(entry.id)}')">BCC-Mail öffnen</button></div><div class="phase4-send-row phase4-send-row-secondary"><button class="btn light" onclick="phase4OpenEbo('${escAttr(entry.id)}')">eBO-Posteingang ↗</button><button class="btn light" onclick="phase4OpenFax('${escAttr(entry.id)}')">Fax-Posteingang ↗</button></div></div><div class="phase4-confirm-box"><h4>Versandstatus bewusst bestätigen</h4><div class="phase4-confirm-actions"><button data-phase4-confirm-id="${escAttr(entry.id)}" data-status="sent" data-channel="mail" onclick="phase4MarkStatus('${escAttr(entry.id)}','sent','mail')">Per Mail versendet</button><button data-phase4-confirm-id="${escAttr(entry.id)}" data-status="sent" data-channel="ebo" onclick="phase4MarkStatus('${escAttr(entry.id)}','sent','ebo')">Per eBO versendet</button><button data-phase4-confirm-id="${escAttr(entry.id)}" data-status="sent" data-channel="fax" onclick="phase4MarkStatus('${escAttr(entry.id)}','sent','fax')">Per Fax versendet</button><button data-phase4-confirm-id="${escAttr(entry.id)}" data-status="sent" data-channel="post" onclick="phase4MarkStatus('${escAttr(entry.id)}','sent','post')">Per Post versendet</button><button data-phase4-confirm-id="${escAttr(entry.id)}" data-status="printed" data-channel="print" onclick="phase4MarkStatus('${escAttr(entry.id)}','printed','print')">Gedruckt</button></div><div class="phase4-route-note">Die Anwendung kann nicht erkennen, ob ein externer Dienst den Versand tatsächlich abgeschlossen hat. Nach der Bestätigung wird der gewählte Button dauerhaft dezent grün markiert.</div></div><div class="export-warning">Bitte die erzeugte PDF beim gewählten Dienst als Anlage hinzufügen.</div><div class="button-row" style="margin-top:12px"><button class="btn light" onclick="showExportHistory()">Historie öffnen</button><button class="btn secondary" onclick="closeModal()">Schließen</button></div>`;
 document.getElementById('modal').classList.remove('hidden');
};

/* Mail-Editor (Phase 6, Plan Abschnitt Z): direkter SMTP-Versand generierter Dokumente + Anlagen
   aus dem Sendemenü heraus. Im Online-Modus werden Anlagen serverseitig zwischengespeichert
   (case_documents) und beim erneuten Öffnen wiederverwendet; im Lokal-/Fallback-Modus gehen sie
   als frisches Base64 direkt im Sende-Request mit (keine Zwischenspeicherung möglich, da es dort
   keinen serverseitigen Fall-Datensatz gibt). */
function bytesToBase64(bytes){
  let binary='';const chunkSize=0x8000;
  for(let i=0;i<bytes.length;i+=chunkSize)binary+=String.fromCharCode.apply(null,bytes.subarray(i,i+chunkSize));
  return btoa(binary);
}
function mailEditorGuessMime(name){
  const ext=String(name||'').split('.').pop().toLowerCase();
  const map={pdf:'application/pdf',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',
    xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ods:'application/vnd.oasis.opendocument.spreadsheet',csv:'text/csv',zip:'application/zip',json:'application/json'};
  return map[ext]||'application/octet-stream';
}
async function gatherMailEditorAttachments(reportId,isAccounting){
  const out=[];
  try{
    if(isAccounting&&window.Sacc&&Array.isArray(window.Sacc.attachments)&&typeof window.accstdAttBytes==='function'){
      for(const a of window.Sacc.attachments){
        try{const bytes=await window.accstdAttBytes(a);if(bytes)out.push({name:a.name||'Anlage',bytes,mimeType:mailEditorGuessMime(a.name)})}catch(_e){}
      }
    }else if(typeof window.__docAttMaterializeAll==='function'){
      const items=await window.__docAttMaterializeAll(reportId);
      for(const it of (items||[]))if(it&&it.bytes)out.push({name:it.name||'Anlage',bytes:it.bytes,mimeType:it.type||mailEditorGuessMime(it.name)});
    }
  }catch(_e){}
  return out;
}
let __mailEditorState=null;
async function openMailEditor(ctx){
  // "accounting" ist der feste currentReport-Wert waehrend die Rechnungslegung offen ist (siehe
  // Zeile ~15725) - window.Sacc traegt selbst keine reportId, daher hierueber statt darueber erkannt.
  const isAccounting=ctx.reportId==='accounting';
  const gathered=await gatherMailEditorAttachments(ctx.reportId,isAccounting);
  const caseId=window.__activeServerCaseId||null;
  const onlineMode=window.__appMode==='online'&&!!caseId;
  const items=[];const seenNames=new Set();
  if(onlineMode){
    let serverDocs=[];
    try{
      const res=await fetch(`/api/cases/${encodeURIComponent(caseId)}/documents`,{credentials:'include'});
      if(res.ok){const data=await res.json();serverDocs=Array.isArray(data.documents)?data.documents:[]}
    }catch(_e){}
    for(const d of serverDocs){items.push({id:'srv-'+d.id,name:d.filename,size:d.size,source:'server',serverId:d.id,selected:false});seenNames.add(d.filename)}
    for(const att of gathered){
      if(seenNames.has(att.name)){const ex=items.find(i=>i.name===att.name);if(ex)ex.selected=true;continue}
      let uploaded=false;
      try{
        const b64=bytesToBase64(att.bytes);
        const up=await fetch(`/api/cases/${encodeURIComponent(caseId)}/documents`,{method:'POST',headers:{'Content-Type':'application/json'},credentials:'include',body:JSON.stringify({filename:att.name,mimeType:att.mimeType,reportId:ctx.reportId,dataBase64:b64})});
        if(up.ok){const created=await up.json();items.push({id:'srv-'+created.document.id,name:created.document.filename,size:created.document.size,source:'server',serverId:created.document.id,selected:true});seenNames.add(att.name);uploaded=true}
      }catch(_e){}
      if(!uploaded){items.push({id:'loc-'+items.length,name:att.name,size:att.bytes.length,source:'local',bytes:att.bytes,mimeType:att.mimeType,selected:true});seenNames.add(att.name)}
    }
  }else{
    gathered.forEach((att,i)=>items.push({id:'loc-'+i,name:att.name,size:att.bytes.length,source:'local',bytes:att.bytes,mimeType:att.mimeType,selected:true}));
  }
  // Signatur aus den Mail-Einstellungen unter die vorbefuellte Nachricht setzen (Nutzerwunsch
  // Signatureditor). Eigener leichter Endpunkt, damit auch Nicht-Admins mit Mail-Editor-Zugang
  // die Signatur bekommen (GET /api/admin/smtp-config verlangt Mail-Einstellungen-Rechte).
  try{
    const sigRes=await fetch('/api/send-mail/signature',{credentials:'same-origin'});
    if(sigRes.ok){
      /* 13.08.2026: eingetippte <br>-Schreibweisen als Zeilenumbrueche uebernehmen (wie im
         eingebetteten Direktversand-Editor) - der Klartext-Editor zeigt sie sonst woertlich. */
      const sig=String((await sigRes.json()).signature||'').replace(/<br\s*\/?>/gi,'\n').replace(/\s+$/,'');
      if(sig&&!String(ctx.body||'').includes(sig))ctx.body=`${String(ctx.body||'').replace(/\s+$/,'')}\n\n${sig}`;
    }
  }catch(_e){/* ohne Signatur weiter */}
  __mailEditorState={ctx,onlineMode,caseId,items,sending:false,error:''};
  renderMailEditor();
}
function mailEditorAttachmentRowsHTML(){
  const st=__mailEditorState;if(!st)return '';
  if(!st.items.length)return '<div class="archive-empty" style="margin:6px 0">Keine Anlagen gefunden.</div>';
  return st.items.map(it=>`<label style="display:flex;align-items:center;gap:8px;padding:4px 0;font-size:13px"><input type="checkbox" ${it.selected?'checked':''} onchange="window.__mailEditorToggle('${escAttr(it.id)}',this.checked)"><span style="flex:1">${esc(it.name)}</span>${it.size?`<span style="color:#8a97a1;font-size:11px">${Math.round(it.size/1024)} KB</span>`:''}</label>`).join('');
}
// Nutzerwunsch: CC/BCC-Adressen sollen sich aus dem Adressbuch des aktuellen Falls uebernehmen
// lassen - ueber ein natives <datalist> statt einer eigenen Dropdown-Komponente (funktioniert ohne
// zusaetzliches JS als Autocomplete beim Tippen, konsistent mit den restlichen schlichten
// review-field-Eingaben dieses Editors). contacts() liefert in BEIDEN Modi state.caseData.contacts
// (im Online-Modus per Realtime-Sync gespiegelt, siehe Phase 2.2) - kein separater Serverabruf noetig.
function mailEditorContactsDatalistHTML(){
  // Nutzerwunsch: im Sendemenü nicht nur die Fallkontakte, sondern auch die Bürokontakte als
  // CC/BCC-Vorschläge anbieten (E-Mails aus allen Adressbüchern, ohne Umschalter, per Autocomplete).
  let list=(typeof contacts==='function'?contacts():[]).slice();
  try{if(typeof window.__baWideRows==='function'){const buero=(window.__baWideRows()||[]).filter(r=>r&&r.__buero);const seen=new Set(list.map(c=>String(c.email||'').toLowerCase()).filter(Boolean));for(const b of buero){const e=String(b.email||'').toLowerCase();if(e&&!seen.has(e)){seen.add(e);list.push(b);}}}}catch(_e){}
  const withMail=list.filter(c=>c.email);
  if(!withMail.length)return '';
  return `<datalist id="mailEditorContactsList">${withMail.map(c=>`<option value="${escAttr(c.email)}">${esc(typeof contactName==='function'?contactName(c):c.email)}${c.__buero?' (Büro)':''}</option>`).join('')}</datalist>`;
}
function renderMailEditor(){
  const st=__mailEditorState;if(!st)return;
  document.getElementById('modalTitle').textContent='Mail-Editor';
  document.getElementById('modalBody').innerHTML=`<div class="review-field"><label>An</label><input id="mailEditorTo" list="mailEditorContactsList" value="${escAttr(st.ctx.recipientEmail||'')}" placeholder="empfaenger@example.de"></div><div class="review-field"><label>CC</label><input id="mailEditorCc" list="mailEditorContactsList" placeholder="optional"></div><div class="review-field"><label>BCC</label><input id="mailEditorBcc" list="mailEditorContactsList" placeholder="optional"></div>${mailEditorContactsDatalistHTML()}<div class="review-field"><label>Betreff</label><input id="mailEditorSubject" value="${escAttr(st.ctx.subject||'')}"></div><div class="review-field"><label>Nachricht</label><textarea id="mailEditorBody" rows="8">${esc(st.ctx.body||'')}</textarea></div><div class="review-field"><label>Anlagen</label><div id="mailEditorAttachments">${mailEditorAttachmentRowsHTML()}</div><div class="button-row" style="margin-top:6px"><label class="btn light" style="cursor:pointer">+ Datei hinzufügen<input type="file" multiple style="display:none" onchange="window.__mailEditorAddFiles(this)"></label><button type="button" class="btn light" title="Datei aus dem Datei-Explorer der Software übernehmen" onclick="window.__dokDateiNeben(this,'Als Anlage anhängen')">Aus Datei-Explorer</button></div></div><div class="review-field" style="margin-top:8px"><label style="display:flex;align-items:center;gap:7px;cursor:pointer;font-size:12px"><input type="checkbox" id="mailEditorPdfSchutz" ${st.pdfSchutz?'checked':''} onchange="window.__mailEditorPdfSchutzToggle(this.checked)" style="width:auto"> PDF-Anhänge mit Kennwort schützen</label>${st.pdfSchutz?`<div style="display:flex;gap:6px;margin-top:5px"><input id="mailEditorPdfKennwort" type="text" value="${escAttr(st.pdfKennwort||'')}" placeholder="Kennwort für die PDF-Anhänge" oninput="__mailEditorState.pdfKennwort=this.value" autocomplete="off" style="flex:1"><button type="button" class="btn light" style="font-size:12px;white-space:nowrap" onclick="window.__mailEditorPdfKennwortGenerieren()">Sicheres Kennwort</button></div><label style="display:flex;align-items:center;gap:7px;cursor:pointer;font-size:12px;margin-top:6px"><input type="checkbox" id="mailEditorPdfKennwortMail" ${st.pdfKennwortMail!==false?'checked':''} onchange="window.__mailEditorPdfKennwortMailToggle(this.checked)" style="width:auto"> Kennwort zusätzlich per separater E-Mail an die Empfänger senden</label><div style="font-size:11px;color:#66737f;margin-top:3px">${st.pdfKennwortMail!==false?'Die Kennwort-E-Mail geht direkt nach der Dokument-E-Mail an dieselben Empfänger.':'Kennwort getrennt übermitteln (z. B. telefonisch).'} Es wird nirgends gespeichert.</div>`:''}</div>${st.error?`<div class="export-warning">${esc(st.error)}</div>`:''}<div class="button-row" style="margin-top:12px"><button class="btn" id="mailEditorSendBtn" onclick="window.__mailEditorSend()" ${st.sending?'disabled':''}>${st.sending?'Wird gesendet …':'Senden'}</button><button class="btn secondary" onclick="closeModal()">Abbrechen</button></div>`;
  document.getElementById('modal').classList.remove('hidden');
}
window.__sicheresPdfKennwort=function(){
  /* diktierfreundlich: 4er-Gruppen, ohne verwechselbare Zeichen (0/O, 1/l/I), ~93 bit */
  const zeichen='ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  const werte=new Uint32Array(16);crypto.getRandomValues(werte);
  let s='';for(let i=0;i<16;i++){s+=zeichen[werte[i]%zeichen.length];if(i%4===3&&i<15)s+='-'}
  return s;
};
window.__mailEditorPdfKennwortGenerieren=function(){
  const st=__mailEditorState;if(!st)return;
  st.pdfKennwort=window.__sicheresPdfKennwort();
  renderMailEditor();
};
window.__mailEditorPdfKennwortMailToggle=function(an){
  const st=__mailEditorState;if(!st)return;
  st.pdfKennwortMail=!!an;
  renderMailEditor();
};
window.__mailEditorPdfSchutzToggle=function(an){
  const st=__mailEditorState;if(!st)return;
  st.pdfSchutz=!!an;if(!an)st.pdfKennwort='';
  renderMailEditor();
};
window.__mailEditorToggle=function(id,checked){
  const st=__mailEditorState;if(!st)return;
  const it=st.items.find(x=>x.id===id);if(it)it.selected=checked;
};
window.__mailEditorAddFiles=async function(input){
  const st=__mailEditorState;if(!st||!input.files)return;
  for(const file of Array.from(input.files)){
    const bytes=new Uint8Array(await file.arrayBuffer());
    let uploaded=false;
    if(st.onlineMode&&st.caseId){
      try{
        const b64=bytesToBase64(bytes);
        const up=await fetch(`/api/cases/${encodeURIComponent(st.caseId)}/documents`,{method:'POST',headers:{'Content-Type':'application/json'},credentials:'include',body:JSON.stringify({filename:file.name,mimeType:file.type,reportId:st.ctx.reportId,dataBase64:b64})});
        if(up.ok){const created=await up.json();st.items.push({id:'srv-'+created.document.id,name:created.document.filename,size:created.document.size,source:'server',serverId:created.document.id,selected:true});uploaded=true}
      }catch(_e){}
    }
    if(!uploaded)st.items.push({id:'loc-manual-'+st.items.length+'-'+file.name,name:file.name,size:bytes.length,source:'local',bytes,mimeType:file.type,selected:true});
  }
  renderMailEditor();
};
window.__mailEditorSend=async function(){
  const st=__mailEditorState;if(!st)return;
  const to=(document.getElementById('mailEditorTo')?.value||'').trim();
  if(!to){st.error='Bitte eine Empfänger-E-Mail-Adresse angeben.';renderMailEditor();return}
  st.sending=true;st.error='';renderMailEditor();
  const cc=(document.getElementById('mailEditorCc')?.value||'').trim();
  const bcc=(document.getElementById('mailEditorBcc')?.value||'').trim();
  const subject=document.getElementById('mailEditorSubject')?.value||'';
  const body=document.getElementById('mailEditorBody')?.value||'';
  const pdfKennwort=st.pdfSchutz?String(st.pdfKennwort||'').trim():'';
  if(st.pdfSchutz&&!pdfKennwort){st.sending=false;st.error='Bitte ein Kennwort für die PDF-Anhänge angeben (oder den Schutz deaktivieren).';renderMailEditor();return}
  const pdfKennwortMail=st.pdfSchutz&&st.pdfKennwortMail!==false;
  const selected=st.items.filter(i=>i.selected);
  const attachmentIds=selected.filter(i=>i.source==='server').map(i=>i.serverId);
  const extraAttachments=selected.filter(i=>i.source==='local').map(i=>({filename:i.name,mimeType:i.mimeType||'application/octet-stream',dataBase64:bytesToBase64(i.bytes)}));
  const url=(st.onlineMode&&st.caseId)?`/api/cases/${encodeURIComponent(st.caseId)}/send-mail`:'/api/send-mail';
  try{
    const res=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},credentials:'include',body:JSON.stringify({to,cc,bcc,subject,body,attachmentIds,extraAttachments,pdfKennwort,pdfKennwortMail})});
    const data=await res.json().catch(()=>({}));
    if(!res.ok)throw new Error(data.error||'Mail konnte nicht gesendet werden.');
    if(data.kennwortMailFehler&&typeof toast==='function')toast('⚠️ '+data.kennwortMailFehler);
    const entryId=st.ctx.entryId;
    if(!entryId&&typeof window.createAutoDokuEntry==='function'){
      let caseLabel='';try{caseLabel=typeof window.caseLabelOf==='function'?window.caseLabelOf(state):(typeof fullName==='function'?fullName():'');}catch(_e){}
      await window.createAutoDokuEntry({sourceModule:'mail',sourceId:String(data.messageId||data.id||('direct-'+Date.now())),action:'sent',
        payload:{caseId:st.caseId||'',caseLabel,recipient:to,title:subject,description:body,date:new Date().toISOString().slice(0,10)}});
    }
    __mailEditorState=null;
    closeModal();
    if(entryId&&typeof phase4MarkStatus==='function')phase4MarkStatus(entryId,'sent','mail');
    else toast('Mail wurde versendet.');
  }catch(err){
    st.sending=false;st.error=err.message||'Mail konnte nicht gesendet werden.';renderMailEditor();
  }
};
window.openMailEditor=openMailEditor;

/* Minimaler XLSX-ZIP-Schreiber: Originalarbeitsmappe bleibt vollständig erhalten, nur Blatt 02 wird ergänzt. */
const phase4CrcTable=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=(c&1)?(0xEDB88320^(c>>>1)):(c>>>1);t[n]=c>>>0}return t})();
function phase4Crc32(bytes){let c=0xFFFFFFFF;for(const b of bytes)c=phase4CrcTable[(c^b)&255]^(c>>>8);return (c^0xFFFFFFFF)>>>0}
function phase4U16(v){return new Uint8Array([v&255,(v>>>8)&255])}
function phase4U32(v){return new Uint8Array([v&255,(v>>>8)&255,(v>>>16)&255,(v>>>24)&255])}
function phase4Cat(parts){const n=parts.reduce((a,b)=>a+b.length,0),o=new Uint8Array(n);let p=0;for(const b of parts){o.set(b,p);p+=b.length}return o}
function phase4DosTime(){const d=new Date(),time=((d.getHours()&31)<<11)|((d.getMinutes()&63)<<5)|((Math.floor(d.getSeconds()/2))&31),date=(((d.getFullYear()-1980)&127)<<9)|(((d.getMonth()+1)&15)<<5)|(d.getDate()&31);return {time,date}}
function phase4ZipStore(entries){
 const enc=new TextEncoder(),locals=[],centrals=[];let offset=0;const dt=phase4DosTime();
 for(const ent of entries){const name=enc.encode(ent.name),data=ent.data instanceof Uint8Array?ent.data:new Uint8Array(ent.data),crc=phase4Crc32(data),flags=0x0800;
  const local=phase4Cat([phase4U32(0x04034b50),phase4U16(20),phase4U16(flags),phase4U16(0),phase4U16(dt.time),phase4U16(dt.date),phase4U32(crc),phase4U32(data.length),phase4U32(data.length),phase4U16(name.length),phase4U16(0),name,data]);locals.push(local);
  const central=phase4Cat([phase4U32(0x02014b50),phase4U16(20),phase4U16(20),phase4U16(flags),phase4U16(0),phase4U16(dt.time),phase4U16(dt.date),phase4U32(crc),phase4U32(data.length),phase4U32(data.length),phase4U16(name.length),phase4U16(0),phase4U16(0),phase4U16(0),phase4U16(0),phase4U32(0),phase4U32(offset),name]);centrals.push(central);offset+=local.length;
 }
 const centralSize=centrals.reduce((a,b)=>a+b.length,0),eocd=phase4Cat([phase4U32(0x06054b50),phase4U16(0),phase4U16(0),phase4U16(entries.length),phase4U16(entries.length),phase4U32(centralSize),phase4U32(offset),phase4U16(0)]);
 return phase4Cat([...locals,...centrals,eocd]);
}
function phase4SetCell(doc,rowNum,col,value,numeric=false){
 const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main',sheetData=doc.getElementsByTagNameNS(ns,'sheetData')[0];if(!sheetData)throw new Error('sheetData fehlt.');
 let row=[...sheetData.getElementsByTagNameNS(ns,'row')].find(r=>r.getAttribute('r')===String(rowNum));
 if(!row){row=doc.createElementNS(ns,'row');row.setAttribute('r',String(rowNum));sheetData.appendChild(row)}
 const ref=col+rowNum;let cell=[...row.getElementsByTagNameNS(ns,'c')].find(c=>c.getAttribute('r')===ref);
 if(!cell){cell=doc.createElementNS(ns,'c');cell.setAttribute('r',ref);row.appendChild(cell)}
 while(cell.firstChild)cell.removeChild(cell.firstChild);
 if(numeric){cell.removeAttribute('t');const v=doc.createElementNS(ns,'v');v.textContent=String(value);cell.appendChild(v)}
	 else{cell.setAttribute('t','inlineStr');const is=doc.createElementNS(ns,'is'),t=doc.createElementNS(ns,'t');t.setAttributeNS('http://www.w3.org/XML/1998/namespace','xml:space','preserve');t.textContent=((typeof window!=='undefined'&&window.__xmlSauber)?window.__xmlSauber(value):String(value??''));is.appendChild(t);cell.appendChild(is)}
	}
function phase4BlankCell(doc,rowNum,col){
 const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main',sheetData=doc.getElementsByTagNameNS(ns,'sheetData')[0];if(!sheetData)throw new Error('sheetData fehlt.');
 let row=[...sheetData.getElementsByTagNameNS(ns,'row')].find(r=>r.getAttribute('r')===String(rowNum));
 if(!row){row=doc.createElementNS(ns,'row');row.setAttribute('r',String(rowNum));sheetData.appendChild(row)}
 const ref=col+rowNum;let cell=[...row.getElementsByTagNameNS(ns,'c')].find(c=>c.getAttribute('r')===ref);
 if(!cell){cell=doc.createElementNS(ns,'c');cell.setAttribute('r',ref);row.appendChild(cell)}
 while(cell.firstChild)cell.removeChild(cell.firstChild);
 cell.removeAttribute('t');
}
	// Formel in eine Zelle schreiben (fuer Reparatur der Differenz-Spalte: Operanden muessen Zahlen
	// sein, sonst #WERT!). Leerer formula-String loescht den Zellinhalt (blanke Zelle).
	function phase4SetFormula(doc,rowNum,col,formula){
 const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main',sheetData=doc.getElementsByTagNameNS(ns,'sheetData')[0];if(!sheetData)throw new Error('sheetData fehlt.');
	 let row=[...sheetData.getElementsByTagNameNS(ns,'row')].find(r=>r.getAttribute('r')===String(rowNum));
	 if(!row){row=doc.createElementNS(ns,'row');row.setAttribute('r',String(rowNum));sheetData.appendChild(row)}
	 const ref=col+rowNum;let cell=[...row.getElementsByTagNameNS(ns,'c')].find(c=>c.getAttribute('r')===ref);
	 if(!cell){cell=doc.createElementNS(ns,'c');cell.setAttribute('r',ref);row.appendChild(cell)}
	 while(cell.firstChild)cell.removeChild(cell.firstChild);
	 cell.removeAttribute('t');
	 if(formula){const f=doc.createElementNS(ns,'f');f.textContent=formula;cell.appendChild(f)}else phase4BlankCell(doc,rowNum,col);
	}
function phase4RowKey(row){return row.map(v=>String(v??'').trim()).join('\u241f')}
