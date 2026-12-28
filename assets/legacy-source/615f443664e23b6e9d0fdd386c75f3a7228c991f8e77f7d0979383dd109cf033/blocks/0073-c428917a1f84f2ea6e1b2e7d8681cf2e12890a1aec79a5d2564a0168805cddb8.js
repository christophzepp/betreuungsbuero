
/* Version 0.93 – Phase 4 vollständig */
let phase4CurrentHistoryId='';
function phase4History(){state.ui=state.ui||{};state.ui.exportHistory=Array.isArray(state.ui.exportHistory)?state.ui.exportHistory:[];return state.ui.exportHistory}
function phase4Id(){return (crypto.randomUUID?crypto.randomUUID():'exp-'+Date.now()+'-'+Math.random().toString(16).slice(2))}
function phase4ModeLabel(mode){return ({print:'Druckansicht',letterhead:'Briefkopfversion',original:'Originalvorlage',combined:'Anschreiben + Formular',package:'Kindergeld-Paket'})[mode]||mode||'Export'}
function phase4ChannelLabel(c){return ({mail:'Mail',ebo:'eBO',fax:'Fax',post:'Post',print:'Druck'})[c]||c||''}
function phase4CreateHistory(eo,d,result){
  const now=new Date().toISOString();
  /* V1.59.4: Der Modus kommt jetzt aus dem TATSAECHLICH gelaufenen Export (result.exportMode),
     nicht mehr blind aus der globalen activeExportMode. Real gemessen: eine Druckausgabe des
     Freidokuments (exportFree('print')) wurde als "Briefkopfversion" protokolliert, weil
     activeExportMode noch auf letterhead stand. Wo kein Modus mitgeliefert wird, gilt wie
     bisher die globale Variable - dort laufen Export und Global ohnehin zusammen. */
  const mode=(result&&result.exportMode)||activeExportMode||'print';const rid=(result&&result.reportId)||currentReport;   /* v176: derselbe Gedanke wie beim Modus eine Zeile darueber - der Bericht kommt aus dem TATSAECHLICH gelaufenen Export, wenn er ihn mitliefert. Liefert ihn keiner (Alt-Aufrufer), gilt weiter der offene Bericht. */
  const fallbackBase=exportBaseName(rid)+(mode==='letterhead'?' – Anschreiben':mode==='combined'?' – Anschreiben und Formular':'');
  const fallbackName=mode==='package'?exportKindergeldPackageBaseName():withSignatureSuffix(fallbackBase,exportModeHasOwnSignature(rid,mode,(mode==='combined'||mode==='letterhead')?phase3Config():null));
  const filename=((result?.cfg?.filename)|| fallbackName)+(mode==='print'?'':'.pdf');
  const entry={id:phase4Id(),createdAt:now,updatedAt:now,reportId:rid,documentTitle:(mode==='package'?'Kindergeldantrag und Anlagen Kind':(d?.title||'Dokument')),exportMode:mode,filename,recipient:resolveExportRecipientLabel(eo),recipientEmail:eo.recipientEmail||'',recipientFax:eo.recipientFax||'',subject:result?.cfg?.subject||eo.subject||'',body:result?.cfg?.body||eo.body||'',pages:result?.pages||null,parts:(result?.parts||[]).map(p=>({label:p.label,pages:p.pages})),status:'created',preparedChannel:'',channel:'',sentAt:'',note:'',events:[{at:now,type:'created',label:'Export erstellt'}]};
  // Büro-Dokumente (buero_*) NICHT in die Fall-Exporthistorie / Fall-JSON schreiben (Nutzerwunsch):
  // ihr Versand wird separat im büroweiten Speicher protokolliert (__bdocRecordSend / __bdocShowSends).
  if(/^buero_/.test(String(entry.reportId||currentReport||''))){entry.__buero=true;phase4CurrentHistoryId=entry.id;return entry;}
  phase4History().unshift(entry);phase4CurrentHistoryId=entry.id;
  saveState();return entry;
}
function phase4Find(id){return phase4History().find(x=>x.id===id)}
function phase4Event(e,type,label){e.events=Array.isArray(e.events)?e.events:[];e.events.unshift({at:new Date().toISOString(),type,label});e.updatedAt=new Date().toISOString()}
function phase4MarkPrepared(id,channel){const e=phase4Find(id);if(!e)return;e.status=e.status==='sent'?e.status:'prepared';e.preparedChannel=channel;phase4Event(e,'prepared',`${phase4ChannelLabel(channel)} geöffnet/vorbereitet`);saveState()}
function phase4MarkStatus(id,status,channel){const e=phase4Find(id);if(!e)return;e.status=status;e.channel=channel||'';e.sentAt=['sent','printed'].includes(status)?new Date().toISOString():'';phase4Event(e,status,status==='sent'?`Versand per ${phase4ChannelLabel(channel)} bestätigt`:status==='printed'?'Druck bestätigt':'Eintrag verworfen');saveState();toast(status==='sent'?`Als per ${phase4ChannelLabel(channel)} versendet markiert.`:status==='printed'?'Als gedruckt markiert.':'Status aktualisiert.');if(document.getElementById('phase4HistoryList'))showExportHistory()}
function phase4CopyText(e){return `Empfänger: ${e.recipient||''}\nBetreff: ${e.subject||''}\n\n${e.body||''}`}
async function phase4Copy(id){const e=phase4Find(id);if(!e)return;try{await navigator.clipboard.writeText(phase4CopyText(e));toast('Empfänger, Betreff und Nachricht wurden kopiert.')}catch(_){const ta=document.createElement('textarea');ta.value=phase4CopyText(e);document.body.appendChild(ta);ta.select();document.execCommand('copy');ta.remove();toast('Empfänger, Betreff und Nachricht wurden kopiert.')}}
function phase4OpenMail(id){const e=phase4Find(id);if(!e)return;phase4MarkPrepared(id,'mail');window.location.href=`mailto:${encodeURIComponent(e.recipientEmail||'')}?subject=${encodeURIComponent(e.subject||'')}&body=${encodeURIComponent(e.body||'')}`}
function phase4OpenBcc(id){const e=phase4Find(id);if(!e)return;phase4MarkPrepared(id,'mail');window.location.href=`mailto:?bcc=${encodeURIComponent(e.recipientEmail||'')}&subject=${encodeURIComponent(e.subject||'')}&body=${encodeURIComponent(e.body||'')}`}
function phase4OpenEbo(id){phase4MarkPrepared(id,'ebo');window.open(getExportGlobal().eboInboxUrl,'_blank','noopener')}
async function phase4OpenFax(id){const e=phase4Find(id);if(!e)return;if(e.recipientFax){try{await navigator.clipboard.writeText(e.recipientFax);toast(`Faxnummer ${e.recipientFax} wurde kopiert.`)}catch(_){}}phase4MarkPrepared(id,'fax');window.open(getExportGlobal().simpleFaxInboxUrl,'_blank','noopener')}
function phase4Delete(id){if(!confirm('Diesen Exporthistorieneintrag wirklich löschen?'))return;state.ui.exportHistory=phase4History().filter(x=>x.id!==id);saveState();showExportHistory()}
function phase4EditNote(id){const e=phase4Find(id);if(!e)return;const n=prompt('Notiz zum Export/Versand:',e.note||'');if(n===null)return;e.note=n.trim();phase4Event(e,'note','Notiz geändert');saveState();showExportHistory()}
function phase4Date(v){try{return new Date(v).toLocaleString('de-DE',{dateStyle:'medium',timeStyle:'short'})}catch(_){return v||''}}
function phase4RefreshHistory(){const el=document.getElementById('phase4HistoryList');if(el)el.innerHTML=phase4HistoryHTML()}
function phase4InstallMenu(){document.querySelectorAll('.sidebar-bottom').forEach(box=>{if(box.querySelector('[data-phase4-history]'))return;const b=document.createElement('button');b.type='button';b.dataset.phase4History='1';b.innerHTML='<span class="nav-icon-svg"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg></span>Export- und Versandhistorie<span style="margin-left:auto;display:flex;align-items:center;gap:5px"><span class="ai-status-indicator" data-exporthistory-count title="Export-/Versandvorgänge im laufenden Jahr">•</span></span>';b.onclick=()=>window.showExportHistory();const ref=[...box.children].find(x=>x.tagName==='BUTTON'&&x.textContent.includes('Export- und Versandkonten'));if(ref)ref.insertAdjacentElement('afterend',b);else box.appendChild(b)})}
/* Indikatoren (Nutzerwunsch): Archiv = Anzahl archivierter Dokumentversionen; Export-/Versand-
   historie = Vorgänge im laufenden Jahr. 0 = neutraler Punkt. */
function refreshArchiveIndicator(){
  let n=0;try{n=(Array.isArray(state.archives)?state.archives:[]).length;}catch(_e){n=0;}
  document.querySelectorAll('[data-archive-count]').forEach(el=>{el.className='ai-status-indicator';el.textContent=n?String(n):'•';el.title=n?(n+' archivierte Dokumentversion'+(n===1?'':'en')):'Keine archivierten Dokumentversionen';});
}
function refreshExportHistoryIndicator(){
  let n=0;try{const y=String(new Date().getFullYear());const list=(state.ui&&Array.isArray(state.ui.exportHistory))?state.ui.exportHistory:[];n=list.filter(e=>e&&String(e.createdAt||'').slice(0,4)===y).length;}catch(_e){n=0;}
  document.querySelectorAll('[data-exporthistory-count]').forEach(el=>{el.className='ai-status-indicator';el.textContent=n?String(n):'•';el.title=n?(n+(n===1?' Export-/Versandvorgang':' Export-/Versandvorgänge')+' im laufenden Jahr'):'Keine Export-/Versandvorgänge im laufenden Jahr';});
}
window.__refreshArchiveIndicator=refreshArchiveIndicator;
window.__refreshExportHistoryIndicator=refreshExportHistoryIndicator;
window.addEventListener('appLoginReady',()=>{setTimeout(refreshArchiveIndicator,900);setTimeout(refreshExportHistoryIndicator,900);});
setInterval(()=>{refreshArchiveIndicator();refreshExportHistoryIndicator();},2000);
const phase4PreviousShowPostExportDialog=showPostExportDialog;
showPostExportDialog=function(eo,d,result){
 const entry=phase4CreateHistory(eo,d,result);phase4CurrentHistoryId=entry.id;
 document.getElementById('modalTitle').textContent='Export und Versand';
 const parts=(result?.parts||[]).map(p=>`${esc(p.label)} (${p.pages} S.)`).join('<br>');
 document.getElementById('modalBody').innerHTML=`<p>Die Ausgabe wurde erstellt. Du kannst nun den Versand vorbereiten. Das Öffnen eines Dienstes wird nur als <strong>vorbereitet</strong> protokolliert.</p><div class="export-summary"><strong>Dokument:</strong> ${esc(entry.documentTitle)}<br><strong>Dateiname:</strong> ${esc(entry.filename)}${entry.pages?`<br><strong>Seitenzahl:</strong> ${entry.pages}`:''}${parts?`<br><strong>Bestandteile:</strong><br>${parts}`:''}<br><strong>Empfänger:</strong> ${esc(entry.recipient)}<br><strong>Betreff:</strong> ${esc(entry.subject)}${entry.recipientEmail?`<br><strong>E-Mail:</strong> ${esc(entry.recipientEmail)}`:''}${entry.recipientFax?`<br><strong>Fax:</strong> ${esc(entry.recipientFax)}`:''}</div><div class="phase4-send-grid"><button class="btn light" onclick="phase4Copy('${escAttr(entry.id)}')">Kopieren</button><button class="btn" onclick="phase4OpenMail('${escAttr(entry.id)}')">Mail öffnen</button><button class="btn light" onclick="phase4OpenEbo('${escAttr(entry.id)}')">eBO-Posteingang ↗</button><button class="btn light" onclick="phase4OpenFax('${escAttr(entry.id)}')">Fax-Posteingang ↗</button></div><div class="phase4-confirm-box"><h4>Versandstatus bewusst bestätigen</h4><div class="phase4-confirm-actions"><button onclick="phase4MarkStatus('${escAttr(entry.id)}','sent','mail')">Per Mail versendet</button><button onclick="phase4MarkStatus('${escAttr(entry.id)}','sent','ebo')">Per eBO versendet</button><button onclick="phase4MarkStatus('${escAttr(entry.id)}','sent','fax')">Per Fax versendet</button><button onclick="phase4MarkStatus('${escAttr(entry.id)}','sent','post')">Per Post versendet</button><button onclick="phase4MarkStatus('${escAttr(entry.id)}','printed','print')">Gedruckt</button></div><div class="phase4-route-note">Die Anwendung kann nicht erkennen, ob ein externer Dienst den Versand tatsächlich abgeschlossen hat. Der Status wird daher erst durch deine ausdrückliche Bestätigung gesetzt.</div></div><div class="export-warning">Bitte die erzeugte PDF beim gewählten Dienst als Anlage hinzufügen.</div><div class="button-row" style="margin-top:12px"><button class="btn light" onclick="showExportHistory()">Historie öffnen</button><button class="btn secondary" onclick="closeModal()">Schließen</button></div>`;
 document.getElementById('modal').classList.remove('hidden');
};
setTimeout(phase4InstallMenu,0);
