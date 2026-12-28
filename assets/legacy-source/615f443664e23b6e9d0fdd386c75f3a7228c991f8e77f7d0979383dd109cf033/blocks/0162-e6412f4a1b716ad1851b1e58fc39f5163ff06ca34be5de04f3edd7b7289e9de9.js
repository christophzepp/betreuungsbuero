
(function(){
'use strict';
if(window.__v15734AccountingStandardExport)return;
window.__v15734AccountingStandardExport=true;
const S={mode:'summary',recipient:'addressbook',selected:new Set(),includeLetter:false,subject:'Rechnungslegung',body:'Anbei übersende ich die Rechnungslegung mit den zugehörigen Unterlagen.',attachments:[],attachmentOutput:'combined'};
const FILES=new Map();
function e(v){return String(v??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]))}
function ea(v){return e(v).replace(/`/g,'&#96;')}
function ck(c){return c.key||[c.role,c.institution,c.firstName,c.lastName,c.postal,c.city,c.email].join('|')}
function cn(c){return c.institution||[c.title,c.firstName,c.lastName].filter(Boolean).join(' ')||c.role||'Kontakt'}
function ca(c){return [[c.street,[c.house,c.houseLetter].filter(Boolean).join('')].filter(Boolean).join(' '),[c.postal,c.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')}
function cs(){return (state.caseData?.contacts||[]).filter(c=>String(c.status||'').trim().toLowerCase()==='aktiv')}
function base(){return `${yymmdd()} ${accSafeName(accFullName())}`}
function fname(){const n=S.mode==='summary'?`${base()} Rechnungslegung Übersicht`:S.mode==='full'?`${base()} Rechnungslegung Gesamt`:S.mode==='lists'?`${base()} Buchungslisten`:`${base()} Belege`;return withSignatureSuffix(n,S.ownSignature===true||S.signatureMode==='digital')}
function recipientLabel(){if(S.recipient==='court')return state.caseData?.care?.courtName||'Betreuungsgericht';if(S.recipient==='blank')return 'Kein Empfänger';const x=cs().filter(c=>S.selected.has(ck(c)));return x.length?x.map(cn).join(', '):'Noch kein Adressbuchkontakt ausgewählt'}
function modeCards(){const a=[['summary','Gesamtübersicht','Vermögensübersicht und Kontensummen als PDF.'],['full','Vollständige Rechnungslegung','Vermögensübersicht, Buchungslisten, gebündelte Belege, Einzeldateien und Gesamt-PDF.'],['lists','Buchungslisten','Nur die Buchungslisten aller Konten als PDF.'],['receipts','Belege','Nur die gestempelten Belege als Sammel-PDF.']];return `<div class="export-dialog-modes accstd-modes">${a.map(x=>`<button type="button" class="export-choice ${S.mode===x[0]?'active':''}" onclick="accstdMode('${x[0]}')"><strong>${x[1]}</strong><small>${x[2]}</small></button>`).join('')}</div>`}
function recipientHtml(){const list=cs();return `<section class="accstd-section"><h4>Empfängerauswahl</h4><div class="accstd-recipient-choice">${[['addressbook','Adressbuch'],['court','Betreuungsgericht (Stammdaten)'],['blank','Kein Empfänger (leeres Adressfeld)']].map(x=>`<label class="${S.recipient===x[0]?'active':''}"><input type="radio" name="accstdRecipient" ${S.recipient===x[0]?'checked':''} onchange="accstdRecipient('${x[0]}')">${x[1]}</label>`).join('')}</div></section><section class="accstd-section accstd-addressbook ${S.recipient==='addressbook'?'':'disabled'}"><h4>Adressbuch</h4><div class="accstd-search-row"><div><label>Suche</label><input id="accstdSearch" type="search" placeholder="Name, Institution, Rolle, Ort, Aktenzeichen …" oninput="accstdFilter()"></div><div><strong>${list.length} Treffer</strong></div></div><div id="accstdContacts" class="accstd-contact-list">${list.map(c=>`<label class="accstd-contact" data-search="${ea([cn(c),c.role,c.city,c.email,c.fileNumber].join(' ').toLowerCase())}"><input type="checkbox" ${S.selected.has(ck(c))?'checked':''} onchange="accstdToggle('${ea(ck(c))}',this.checked)"><span><strong>${e(cn(c))}</strong><small>${e([c.role,ca(c),c.fileNumber].filter(Boolean).join(' · '))}</small></span></label>`).join('')||'<div class="status-line">Kein aktives Adressverzeichnis geladen.</div>'}</div></section>`}
function packageHtml(){return `<section class="accstd-section"><h4>Anschreiben und PDF-Paket</h4><div class="accstd-grid"><div class="wide"><label class="accstd-check"><input type="checkbox" ${S.includeLetter?'checked':''} onchange="accstdLetter(this.checked)">Anschreiben als erste Seite einfügen</label></div><div class="wide ${S.includeLetter?'':'accx29-disabled'}"><label>Betreff</label><input value="${ea(S.subject)}" oninput="Sacc.subject=this.value"></div><div class="wide ${S.includeLetter?'':'accx29-disabled'}"><label>Text</label><textarea oninput="Sacc.body=this.value">${e(S.body)}</textarea></div></div></section>`}
function archiveOptions(){return `<option value="">Archivierte Fassung auswählen …</option>${(state.archives||[]).map(a=>`<option value="${ea(a.id)}">${e(REPORTS.find(r=>r.id===a.reportId)?.title||'Dokument')} · ${e(fmtDEDate(a.archivedAt||''))}</option>`).join('')}`}
function attachmentsHtml(){const ext=S.attachments.filter(a=>a.type==='external').map(a=>a.name);return `<section class="accstd-section"><h4>Anlagen</h4><div class="accstd-source-row"><div class="accstd-file-display" title="${ea(ext.join(', '))}">${ext.length?e(ext.join(', ')):'Noch keine externe Datei ausgewählt'}</div><label class="btn light">Dateien hinzufügen<input type="file" accept=".pdf" multiple hidden onchange="accstdAddFiles(this)"></label><button type="button" class="btn light" title="Datei aus dem Datei-Explorer der Software übernehmen" onclick="window.__dokDateiNeben(this,'Als Anlage übernehmen')">Aus Datei-Explorer</button></div><div class="accstd-source-row"><select id="accstdArchive">${archiveOptions()}</select><button type="button" class="btn light" onclick="accstdAddArchive()">Archivfassung hinzufügen</button></div>${S.attachments.length?`<div>${S.attachments.map((a,i)=>`<div class="accstd-attachment"><div><strong>${e(a.name)}</strong><small>${i+1}. Anlage · ${a.type==='archive'?'Archivfassung':'PDF'}</small></div><div class="accstd-attachment-actions"><button ${i===0?'disabled':''} onclick="accstdMove('${ea(a.id)}',-1)">↑</button><button ${i===S.attachments.length-1?'disabled':''} onclick="accstdMove('${ea(a.id)}',1)">↓</button><button onclick="accstdRemove('${ea(a.id)}')">×</button></div></div>`).join('')}</div>`:'<div class="status-line">Noch keine Anlagen ausgewählt.</div>'}</section><section class="accstd-section"><h4>Ausgabe der Anlagen</h4><div class="accstd-output-options"><label class="${S.attachmentOutput==='combined'?'active':''}"><input type="radio" name="accstdOutput" ${S.attachmentOutput==='combined'?'checked':''} onchange="accstdOutput('combined')"><span><strong>Gemeinsame PDF / gemeinsames Paket</strong><small>Kompatible Anlagen werden in der festgelegten Reihenfolge angefügt.</small></span></label><label class="${S.attachmentOutput==='separate'?'active':''}"><input type="radio" name="accstdOutput" ${S.attachmentOutput==='separate'?'checked':''} onchange="accstdOutput('separate')"><span><strong>Getrennte Dateien</strong><small>Hauptdokument und Anlagen werden gemeinsam als ZIP ausgegeben.</small></span></label></div></section>`}
function render(){document.getElementById('modalTitle').textContent='Export: Rechnungslegung';document.getElementById('modalBody').innerHTML=`<p>Wähle die gewünschte Ausgabeart. Die Einstellungen können für die Rechnungslegung gespeichert werden.</p>${modeCards()}<div class="export-summary"><strong>Dateiname:</strong> ${e(fname())}.${S.mode==='full'||S.attachmentOutput==='separate'?'zip':'pdf'}<br><strong>Empfänger:</strong> ${e(recipientLabel())}<br><strong>Betreff:</strong> ${e(S.subject)}</div>${recipientHtml()}${packageHtml()}${attachmentsHtml()}<div class="accstd-footer"><button type="button" class="btn secondary" onclick="closeModal()">Schließen</button><button type="button" class="btn" onclick="accstdRun()">Export erstellen</button></div>`;document.getElementById('modal').classList.remove('hidden');document.getElementById('modalBody').scrollTop=0}
window.Sacc=S;
window.accstdMode=m=>{S.mode=m;render()};window.accstdRecipient=m=>{S.recipient=m;render()};window.accstdToggle=(k,v)=>{v?S.selected.add(k):S.selected.delete(k);const sum=document.querySelector('.export-summary');if(sum)sum.innerHTML=`<strong>Dateiname:</strong> ${e(fname())}.${S.mode==='full'||S.attachmentOutput==='separate'?'zip':'pdf'}<br><strong>Empfänger:</strong> ${e(recipientLabel())}<br><strong>Betreff:</strong> ${e(S.subject)}`};window.accstdFilter=()=>{const q=(document.getElementById('accstdSearch')?.value||'').toLowerCase();document.querySelectorAll('#accstdContacts .accstd-contact').forEach(x=>x.style.display=x.dataset.search.includes(q)?'grid':'none')};window.accstdLetter=v=>{S.includeLetter=v;render()};window.accstdOutput=v=>{S.attachmentOutput=v;render()};
window.accstdAddFiles=async input=>{for(const f of [...(input.files||[])]){try{const b=new Uint8Array(await f.arrayBuffer());await PDFLib.PDFDocument.load(b,{ignoreEncryption:true});const id='f'+Date.now()+Math.random();FILES.set(id,b);S.attachments.push({id,type:'external',name:f.name})}catch(err){toast(`${f.name} konnte nicht als PDF gelesen werden.`)}}input.value='';render()};
window.accstdAddArchive=()=>{const id=document.getElementById('accstdArchive')?.value,a=(state.archives||[]).find(x=>String(x.id)===String(id));if(!a)return;const aid='a'+a.id;if(S.attachments.some(x=>x.id===aid))return;S.attachments.push({id:aid,type:'archive',name:REPORTS.find(r=>r.id===a.reportId)?.title||a.reportId,archive:a});render()};window.accstdMove=(id,d)=>{const i=S.attachments.findIndex(x=>x.id===id),j=i+d;if(i<0||j<0||j>=S.attachments.length)return;[S.attachments[i],S.attachments[j]]=[S.attachments[j],S.attachments[i]];render()};window.accstdRemove=id=>{S.attachments=S.attachments.filter(x=>x.id!==id);FILES.delete(id);render()};
async function attBytes(a){if(a.type==='external')return FILES.get(a.id);if(a.type==='archive')return createGenericReportPdf(a.archive.reportId,a.archive.data,a.name);return null}
// Fuer den Mail-Editor (Plan Abschnitt Z) von aussen aufrufbar - attBytes selbst ist eine
// Closure-lokale Funktion dieser IIFE und war bisher nicht ausserhalb erreichbar.
window.accstdAttBytes=attBytes;
function rlines(){if(S.recipient==='blank')return [];if(S.recipient==='court'){const c=state.caseData?.care||{};return [c.courtName,c.courtStreet||(c.courtPostbox?`Postfach ${c.courtPostbox}`:''),[c.courtPostal,c.courtCity].filter(Boolean).join(' ')].filter(Boolean)}const c=cs().find(x=>S.selected.has(ck(x)));if(!c)return [];return [c.institution,[c.title,c.firstName,c.lastName].filter(Boolean).join(' '),[c.street,[c.house,c.houseLetter].filter(Boolean).join('')].filter(Boolean).join(' '),[c.postal,c.city].filter(Boolean).join(' ')].filter(Boolean)}
async function cover(){if(!S.includeLetter)return null;const pdf=await PDFLib.PDFDocument.create(),p=pdf.addPage([595.28,841.89]),__fonts=await window.__unifiedDocumentFonts(pdf),reg=__fonts.regular,bold=__fonts.bold,pdfSafeText=__fonts.unicode?window.__unifiedText:window.__pdfSafeTextOriginal,blue=PDFLib.rgb(.12,.31,.47);window.__unifiedLetterHead(p,__fonts);let y=704;for(const l of rlines()){p.drawText(pdfSafeText(l),{x:80,y,size:10,font:reg});y-=14}window.__unifiedLetterInfoBlock(p,__fonts,{ortDatum:todayDE()});y=650;p.drawText(pdfSafeText(S.subject||'Rechnungslegung'),{x:80,y,size:12,font:bold,color:blue});y-=28;pdfDrawWrapped(p,`Sehr geehrte Damen und Herren,\n\n${S.body||''}\n\nMit freundlichen Grüßen\n${OFFICE.name}`,{font:reg,size:10.5,x:80,y,width:437,lineHeight:15});return new Uint8Array(await pdf.save({useObjectStreams:false}))}
async function merge(x){return accMergePdfs(x.filter(Boolean))}
async function buildMain(){
  const rep=accReport();
  const c=await cover();
  if(S.mode==='summary'){
    return {name:`${fname()}.pdf`,bytes:await merge([c,await accBuildSummaryPdf()]),parts:['Gesamtübersicht']};
  }
  if(S.mode==='lists'){
    const x=[];
    for(const a of rep.accounts)x.push(await accBuildAccountPdf(a));
    return {name:`${fname()}.pdf`,bytes:await merge([c,...x]),parts:rep.accounts.map(a=>'Buchungsliste '+accLast4(a.iban))};
  }
  if(S.mode==='receipts'){
    const x=[];
    for(const a of rep.accounts){
      const b=await accBuildReceiptsPdf(a);
      if(b)x.push(b);
    }
    if(!x.length)throw new Error('Keine verfügbaren gestempelten Belege.');
    return {name:`${fname()}.pdf`,bytes:await merge([c,...x]),parts:['Gestempelte Belege']};
  }
  const parts=[];
  const files=[];
  if(c)parts.push(c);
  const summary=await accBuildSummaryPdf();
  parts.push(summary);
  files.push({name:`${base()} Vermögensübersicht.pdf`,bytes:summary});
  for(const a of rep.accounts){
    const list=await accBuildAccountPdf(a);
    parts.push(list);
    files.push({name:`${base()} Buchungsliste Konto ${accLast4(a.iban)}.pdf`,bytes:list});
    const receipts=await accBuildReceiptsPdf(a);
    if(receipts){
      parts.push(receipts);
      files.push({name:`${base()} Belege Konto ${accLast4(a.iban)}.pdf`,bytes:receipts});
    }
  }
  const total=await merge(parts);
  files.unshift({name:`${fname()}.pdf`,bytes:total});
  return {name:`${fname()}.zip`,bytes:total,files,parts:files.map(f=>f.name)};
}
window.accstdRun=async()=>{try{if(S.recipient==='addressbook'&&!S.selected.size){toast('Bitte mindestens einen Empfänger auswählen oder eine andere Empfängerart verwenden.');return}const at=[];for(const a of S.attachments){const b=await attBytes(a);if(b)at.push({name:a.name,bytes:b})}const r=await buildMain();if(S.attachmentOutput==='combined'&&S.mode!=='full'&&at.length)r.bytes=await merge([r.bytes,...at.map(x=>x.bytes)]);if(S.mode==='full'){for(const x of at)r.files.push(x);if(S.attachmentOutput==='combined'&&at.length){const totalIndex=r.files.findIndex(x=>x.name===`${fname()}.pdf`);if(totalIndex>=0)r.files[totalIndex].bytes=await merge([r.files[totalIndex].bytes,...at.map(x=>x.bytes)])}if(typeof downloadZip==='function')downloadZip(r.files,r.name);else r.files.forEach(x=>accDownload(x.bytes,x.name))}else if(S.attachmentOutput==='separate'&&at.length){const fs=[{name:r.name,bytes:r.bytes},...at];const zn=r.name.replace(/\.pdf$/i,'')+'.zip';if(typeof downloadZip==='function')downloadZip(fs,zn);else fs.forEach(x=>accDownload(x.bytes,x.name))}else accDownload(r.bytes,r.name);closeModal();const chosen=cs().find(c=>S.selected.has(ck(c)));const eo=getExportOptions('accounting');eo.recipientType=S.recipient==='court'?'court':S.recipient==='blank'?'manual':'contact';eo.recipientContactKey=chosen?ck(chosen):'';eo.recipientEmail=chosen?.email||'';eo.recipientFax=chosen?.fax||'';eo.subject=S.subject;state.ui.exportOptions.accounting=eo;setTimeout(()=>showPostExportDialog(eo,{id:'accounting',title:'Rechnungslegung'},{pages:0,parts:(r.parts||[]).map(x=>({label:x,pages:'—'})),cfg:{filename:r.name.replace(/\.(pdf|zip)$/i,''),subject:S.subject}}),250)}catch(err){console.error(err);toast('Export konnte nicht erstellt werden: '+(err.message||err));render()}};
window.__openAccountingExportV15730=render;window.accOpenExportDialog=render;try{accOpenExportDialog=render}catch(_err){}
setTimeout(()=>{try{document.title=document.title.replace(/v1\.57\.\d+\b/,'v1.57.34');/* Stand aus dem Katalog */}catch(_err){}},0);
})();
