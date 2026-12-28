
/* Version 0.89 – vollständige Phase 3 */
let phase3Components=[];
let phase3ExternalFiles=new Map();
let phase3LastResult=null;

function letterSignaturePickerHTML(pick,id='phase3LetterSignaturePick'){
  const selected=String(pick||'document'),list=window.__sigStore?.cached?.()||[];
  const own=list.filter(item=>item.isOwn),shared=list.filter(item=>!item.isOwn);
  const option=(value,label)=>`<option value="${escAttr(value)}" ${selected===String(value)?'selected':''}>${esc(label)}</option>`;
  let html=option('document','— Wie Unterschrift im Dokument —')+option('none','— Keine Unterschrift —')+option('caregiver','— Unterschrift des Betreuers —');
  if(own.length)html+=`<optgroup label="Meine Unterschriften">${own.map(item=>option(item.id,item.name+(item.visibility==='public'?' · büroweit':''))).join('')}</optgroup>`;
  if(shared.length)html+=`<optgroup label="Büroweit geteilt">${shared.map(item=>option(item.id,item.name)).join('')}</optgroup>`;
  if(!['document','none','caregiver'].includes(selected)&&!list.some(item=>String(item.id)===selected))html+=option(selected,'(nicht mehr verfügbar)');
  return `<select id="${escAttr(id)}" class="sig-pick" title="Unterschrift für das Anschreiben auswählen">${html}</select>`;
}
async function phase3LetterSignatureDataUrl(cfg,id=currentReport){
  const pick=String(cfg?.letterSignatureId||'');
  if(!pick||pick==='document')return docSignatureDataUrl(id);
  if(pick==='none')return '';
  if(pick==='caregiver')await window.__sigStore?.ensureCaregiver?.(window.__activeServerCaseId||'',false);
  const dataUrl=window.__sigStore?.resolve?.(pick)||'';
  if(!dataUrl)throw new Error(pick==='caregiver'?'Für den zuständigen Betreuer ist keine Unterschrift hinterlegt.':'Die für das Anschreiben ausgewählte Unterschrift ist nicht mehr verfügbar.');
  return dataUrl;
}

function phase3Config(id=currentReport){
  state.ui=state.ui||{};state.ui.phase3=state.ui.phase3||{};
  const saved=state.ui.phase3[id]||{};
  const docOpt=getDocumentOptions(id);
  const letterSignatureId=String(saved.letterSignatureId||(id==='care_application_person'?'caregiver':(saved.letterSignature===false?'none':'document')));
  const letterSignature=letterSignatureId!=='none';
  /* Beim Anfangsbericht wird die Betreuer-Unterschrift in der Dokumentausgabe selbst
     eingesetzt; ein separates Unterschriftenblatt am Paketende waere eine Dublette. */
  const formSignature=id==='initial'?'none':(saved.formSignature|| (docOpt.ownSignature?'additional':'none'));
  return {
    filename:saved.filename||withSignatureSuffix(`${exportBaseName(id)} – Anschreiben und Formular`,letterSignature||formSignature==='additional'),
    subject:saved.subject||getExportOptions(id).subject,
    subjectMitFormat:saved.subjectMitFormat||(saved.subject?'':(getExportOptions(id).subjectMitFormat||'')),
    body:saved.body||getExportOptions(id).body,
    letterSignature,
    letterSignatureId,
    formSignature,
    foreignSignatures:Number.isFinite(Number(saved.foreignSignatures))?Math.max(0,Math.min(10,Number(saved.foreignSignatures))):docOpt.foreignSignatures,
    includeLetter:saved.includeLetter!==false,
    includeForm:saved.includeForm!==false,
    letterStyle:saved.letterStyle||docOpt.combinedLetterStyle,
    formStyle:id==='care_application_person'?'print':(saved.formStyle||docOpt.combinedFormStyle)
  };
}
function savePhase3ConfigFromDialog(){
  const cfg=phase3Config();
  const val=id=>document.getElementById(id)?.value??'';
  cfg.filename=String(val('phase3Filename')||cfg.filename).trim();
  /* Der Betreff darf Bausteine (NAME, AZ …) und Formatmarker enthalten: Bausteine werden
     hier mit den Daten des Falls aufgelöst, die Marker-Fassung wandert ins Anschreiben. */
  const phase3BetreffRoh=String(val('phase3Subject')||'').trim();
  let phase3BetreffVoll=phase3BetreffRoh;
  try{if(typeof window.__betreffAufloesen==='function')phase3BetreffVoll=window.__betreffAufloesen(phase3BetreffRoh,currentReport,false)}catch(_e){}
  cfg.subject=typeof window.__betreffKlartext==='function'?window.__betreffKlartext(phase3BetreffVoll):phase3BetreffVoll;
  cfg.subjectMitFormat=phase3BetreffVoll!==cfg.subject?phase3BetreffVoll:'';
  cfg.body=String(val('phase3Body')||'');
  const letterSignaturePick=document.getElementById('phase3LetterSignaturePick');
  if(letterSignaturePick){
    cfg.letterSignatureId=String(letterSignaturePick.value||'none');
    cfg.letterSignature=cfg.letterSignatureId!=='none';
  }
  cfg.formSignature=String(val('phase3FormSignature')||'none');
  cfg.foreignSignatures=Math.max(0,Math.min(10,Number(val('phase3ForeignSignatures'))||0));
  cfg.letterStyle=val('phase3LetterStyle')==='print'?'print':'letterhead';
  cfg.formStyle=currentReport==='care_application_person'?'print':(val('phase3FormStyle')==='letterhead'?'letterhead':'print');
  /* Ein unverändert gelassener (Standard-)Betreff wird nicht je Fall festgeschrieben – so
     bleibt die Betreff-Vorlage aus dem Dokumenteninformationen-Dialog künftig wirksam. */
  const phase3SubjectFix=cfg.subject===defaultExportSubject(currentReport)?'':cfg.subject;
  state.ui.phase3[currentReport]={...cfg,subject:phase3SubjectFix};
  const eo=getExportOptions(currentReport);eo.subject=cfg.subject;eo.body=cfg.body;
  state.ui.exportOptions[currentReport]={...(state.ui.exportOptions[currentReport]||{}),subject:phase3SubjectFix,body:cfg.body};
  saveState();return cfg;
}
function phase3InitComponents(force=false){
  if(phase3Components.length&&!force)return;
  const cfg=phase3Config();
  phase3Components=[];phase3ExternalFiles=new Map();
  phase3Components.push({id:'letter',type:'letter',label:'Anschreiben auf Briefkopf',meta:'echte PDF-Seite im Briefkopfdesign',enabled:cfg.includeLetter});
  const official=!!OFFICIAL_PDF_TEMPLATES[currentReport]?.ready;
  phase3Components.push({id:'current',type:'current',reportId:currentReport,label:REPORTS.find(r=>r.id===currentReport)?.title||'Aktuelles Formular',meta:official?'ausgefüllte amtliche Originalvorlage':'strukturierte PDF-Fassung des aktuellen Dokuments',enabled:cfg.includeForm});
}
function phase3ArchiveOptions(){
  return (state.archives||[]).map(a=>{const d=REPORTS.find(r=>r.id===a.reportId);const date=a.archivedAt?new Date(a.archivedAt).toLocaleDateString('de-DE'):'';return `<option value="${escAttr(a.id)}">${esc(d?.title||a.reportId)}${date?' – '+esc(date):''}</option>`}).join('');
}
function phase3PageEstimate(c){
  if(c.type==='letter')return 1;
  if(c.type==='external')return c.pages||'?';
  const id=c.reportId||currentReport, cfg=OFFICIAL_PDF_TEMPLATES[id];if(cfg?.ready)return cfg.pages||'?';
  const data=c.type==='archive'?c.data:state.reports?.[id];const count=(SCHEMAS[id]?.sections||[]).reduce((n,s)=>n+1+(s.fields||[]).filter(f=>!isEmpty(data?.fields?.[f.id]?.value)).length,0);return Math.max(1,Math.ceil(count/18));
}
function phase3ComponentsHTML(){
  return `<div class="phase3-components">${phase3Components.map((c,i)=>`<div class="phase3-component ${c.enabled?'':'off'}"><input type="checkbox" ${c.enabled?'checked':''} onchange="phase3Toggle('${escAttr(c.id)}',this.checked)"><div><strong>${esc(c.label)}</strong><small>${esc(c.meta||'')} · ca. ${phase3PageEstimate(c)} Seite(n)</small></div><div class="phase3-component-actions"><button type="button" ${i===0?'disabled':''} onclick="phase3Move('${escAttr(c.id)}',-1)" title="nach oben">↑</button><button type="button" ${i===phase3Components.length-1?'disabled':''} onclick="phase3Move('${escAttr(c.id)}',1)" title="nach unten">↓</button>${['letter','current'].includes(c.id)?'':`<button type="button" onclick="phase3Remove('${escAttr(c.id)}')" title="entfernen">×</button>`}</div></div>`).join('')}</div>`;
}
function phase3CaptureConfig(){if(document.getElementById('phase3Filename'))savePhase3ConfigFromDialog()}
function phase3Toggle(id,on){phase3CaptureConfig();const c=phase3Components.find(x=>x.id===id);if(c)c.enabled=on;renderExportDialog()}
function phase3Move(id,dir){phase3CaptureConfig();const i=phase3Components.findIndex(x=>x.id===id),j=i+dir;if(i<0||j<0||j>=phase3Components.length)return;[phase3Components[i],phase3Components[j]]=[phase3Components[j],phase3Components[i]];renderExportDialog()}
function phase3Remove(id){phase3CaptureConfig();phase3Components=phase3Components.filter(x=>x.id!==id);phase3ExternalFiles.delete(id);renderExportDialog()}
function phase3AddArchive(){phase3CaptureConfig();const id=document.getElementById('phase3ArchiveSelect')?.value;if(!id)return;const a=(state.archives||[]).find(x=>String(x.id)===String(id));if(!a)return;const key='archive:'+id;if(phase3Components.some(x=>x.id===key)){toast('Dieses Archivdokument ist bereits enthalten.');return}const d=REPORTS.find(r=>r.id===a.reportId);phase3Components.push({id:key,type:'archive',reportId:a.reportId,archiveId:a.id,data:a.data,label:d?.title||a.reportId,meta:`Archivstand vom ${new Date(a.archivedAt||Date.now()).toLocaleDateString('de-DE')}`,enabled:true});renderExportDialog()}
async function phase3AddExternal(input){phase3CaptureConfig();for(const file of [...(input.files||[])]){if(file.type!=='application/pdf'&&!file.name.toLowerCase().endsWith('.pdf')){toast(`${file.name}: nur PDF-Dateien sind zulässig.`);continue}const id='external:'+Date.now()+':'+Math.random().toString(36).slice(2);let pages='?';try{const bytes=new Uint8Array(await file.arrayBuffer());const pdf=await PDFLib.PDFDocument.load(bytes,{ignoreEncryption:true});pages=pdf.getPageCount();phase3ExternalFiles.set(id,{file,bytes})}catch(e){toast(`${file.name} konnte nicht als PDF gelesen werden.`);continue}phase3Components.push({id,type:'external',label:file.name,meta:'extern ausgewählte PDF-Anlage',enabled:true,pages})}input.value='';renderExportDialog()}
function phase3PreviewSummaryHTML(){const active=phase3Components.filter(c=>c.enabled),estimate=active.reduce((n,c)=>n+(Number(phase3PageEstimate(c))||0),0),missing=[];if(!active.length)missing.push('Keine Bestandteile ausgewählt.');if(active.some(c=>c.type==='letter')){const body=document.getElementById('phase3Body')?.value??phase3Config().body;if(!String(body).trim())missing.push('Das Anschreiben enthält keinen Nachrichtentext.')}const official=active.find(c=>c.type==='current'&&OFFICIAL_PDF_TEMPLATES[c.reportId]?.ready);if(official){const d=officialTemplateDiagnostics(official.reportId);if(d.requiredMissing.length)missing.push(`${d.requiredMissing.length} Pflichtangabe(n) in der Originalvorlage fehlen.`)}return `<div class="phase3-preview"><strong>Vorschau der Zusammenstellung</strong><br>${active.map((c,i)=>`${i+1}. ${esc(c.label)}`).join('<br>')||'—'}<br><strong>Geschätzter Umfang:</strong> ${estimate||'noch unbekannt'} Seite(n)</div>${missing.length?`<div class="phase3-warning">${missing.map(esc).join('<br>')}</div>`:''}`}
function phase3CombinedBoxHTML(){const cfg=phase3Config();phase3InitComponents();return `<div class="phase3-box"><h4>Anschreiben und PDF-Paket</h4><div class="phase3-note">Alle Bestandteile werden im Browser zu einer einzigen echten PDF-Datei zusammengeführt. Die Reihenfolge kann mit den Pfeilen geändert werden.</div><div class="phase3-grid"><div class="wide"><label>Dateiname</label><input id="phase3Filename" value="${escAttr(cfg.filename)}"></div><div class="wide"><label>Betreff des Anschreibens</label>${typeof window.__betreffWerkzeugHTML==='function'?window.__betreffWerkzeugHTML('phase3Subject'):''}<input id="phase3Subject" data-betreff-id="${escAttr(currentReport)}" data-betreff-vorschau="phase3BetreffVorschau" value="${escAttr(cfg.subjectMitFormat||cfg.subject)}" spellcheck="false" style="font-family:ui-monospace,Menlo,monospace" oninput="window.__betreffVorschau&&window.__betreffVorschau(this)"><div id="phase3BetreffVorschau" style="margin-top:3px;font-size:12px;color:#5c6d78;overflow-wrap:anywhere">${typeof window.__betreffVorschauHTML==='function'?window.__betreffVorschauHTML(cfg.subjectMitFormat||cfg.subject,currentReport):''}</div></div><div class="wide"><label>Text des Anschreibens</label><textarea id="phase3Body">${esc(cfg.body)}</textarea></div><div><label for="phase3LetterSignaturePick">Unterschrift im Anschreiben</label>${letterSignaturePickerHTML(cfg.letterSignatureId)}</div><div><label>Unterschrift am Formular/Paketende</label><select id="phase3FormSignature"><option value="none" ${cfg.formSignature==='none'?'selected':''}>keine zusätzliche Unterschrift</option><option value="additional" ${cfg.formSignature==='additional'?'selected':''}>digitale Unterschrift als zusätzlicher Signaturblock</option><option value="placeholder" ${cfg.formSignature==='placeholder'?'selected':''}>leerer Platzhalter zur späteren Signatur</option></select></div><div><label>Zusätzliche fremde Unterschriftsfelder</label><input id="phase3ForeignSignatures" type="number" min="0" max="10" value="${cfg.foreignSignatures}"></div><div><label>Stil des Anschreibens</label><select id="phase3LetterStyle" onchange="phase3CaptureConfig();renderExportDialog()"><option value="letterhead" ${cfg.letterStyle==='letterhead'?'selected':''}>Briefkopf</option><option value="print" ${cfg.letterStyle==='print'?'selected':''}>Druckversion</option></select></div><div><label>Stil des Dokuments</label><select id="phase3FormStyle" onchange="phase3CaptureConfig();renderExportDialog()"><option value="print" ${cfg.formStyle==='print'?'selected':''}>Druckversion</option><option value="letterhead" ${cfg.formStyle==='letterhead'?'selected':''}>Briefkopf</option></select></div></div><h4 style="margin-top:14px">Enthaltene Dokumente</h4>${phase3ComponentsHTML()}<div class="phase3-add-row"><select id="phase3ArchiveSelect"><option value="">Archiviertes Dokument auswählen …</option>${phase3ArchiveOptions()}</select><button type="button" class="btn light" onclick="phase3AddArchive()">Hinzufügen</button></div><div class="phase3-add-row"><input type="file" accept="application/pdf,.pdf" multiple onchange="phase3AddExternal(this)"><span class="phase3-note">Externe PDF-Anlagen</span></div>${phase3PreviewSummaryHTML()}</div>`}

function pdfSafeText(v){return String(v??'').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/[–—]/g,'-').replace(/[„“”]/g,'"').replace(/[’]/g,"'").replace(/…/g,'...').replace(/[•‣▪◦·]/g,'·').replace(/→/g,'->').replace(/[^\x20-\x7E\xA0-\xFF€\n]/g,'?')}
window.__pdfSafeTextOriginal=pdfSafeText;
function pdfWrap(text,font,size,width){const out=[];for(const para of pdfSafeText(text).split(/\n/)){if(!para){out.push('');continue}let line='';for(const word of para.split(/\s+/)){const test=line?line+' '+word:word;if(font.widthOfTextAtSize(test,size)<=width)line=test;else{if(line)out.push(line);line=word}}if(line)out.push(line)}return out}
function pdfDrawWrapped(page,text,opt){const {font,size=10,x,y,width,lineHeight=size*1.3,color=PDFLib.rgb(0.12,0.17,0.21),maxLines=999}=opt;let yy=y;const lines=pdfWrap(text,font,size,width).slice(0,maxLines);for(const line of lines){page.drawText(line,{x,y:yy,size,font,color});yy-=lineHeight}return yy}
/* Unterschrift in eine PDF einbetten. dataUrl weglassen = die für das AKTUELLE Dokument gewählte
   (docSignatureDataUrl) – vorher stand hier stur SIGNATURE_DATA, wodurch die Auswahl im Export
   wirkungslos blieb. '' bzw. kein Treffer → null, der Aufrufer lässt die Stelle dann frei.
   SVG kann pdf-lib nicht einbetten (nur PNG/JPEG) → dort bleibt das Feld im PDF leer; in Ansicht und
   Druck (HTML) wird eine SVG-Unterschrift dagegen angezeigt. */
async function phase3EmbedSignature(pdf,dataUrl){try{const src=String((dataUrl===undefined?docSignatureDataUrl():dataUrl)||'');const m=src.match(/^data:image\/(png|jpeg|jpg);base64,(.+)$/);if(!m)return null;const bytes=Uint8Array.from(atob(m[2]),c=>c.charCodeAt(0));return m[1]==='png'?await pdf.embedPng(bytes):await pdf.embedJpg(bytes)}catch(e){return null}}
function phase3RecipientLines(eo){const c=state.caseData?.care||{};if(eo.recipientType==='court')return [c.courtName,c.courtStreet||(c.courtPostbox?`Postfach ${c.courtPostbox}`:''),[c.courtPostal,c.courtCity].filter(Boolean).join(' ')].filter(Boolean);return [resolveExportRecipientLabel(eo)]}
async function createLetterheadPdf(cfg){const pdf=await PDFLib.PDFDocument.create(),page=pdf.addPage([595.28,841.89]),reg=await pdf.embedFont(PDFLib.StandardFonts.Helvetica),bold=await pdf.embedFont(PDFLib.StandardFonts.HelveticaBold),blue=PDFLib.rgb(.12,.31,.47),muted=PDFLib.rgb(.35,.42,.47);page.drawText((OFFICE.name+' (Rechtliche Betreuung)'),{x:50,y:804,size:11,font:bold,color:blue});page.drawText(pdfSafeText(`${OFFICE.name}, ${OFFICE.address}`),{x:50,y:770,size:7.5,font:reg,color:muted});page.drawLine({start:{x:50,y:766},end:{x:305,y:766},thickness:.5,color:muted});let y=748;for(const l of phase3RecipientLines(getExportOptions(currentReport))){page.drawText(pdfSafeText(l),{x:50,y,size:10,font:reg});y-=14}page.drawText(todayDE(),{x:450,y:748,size:10,font:reg});const p=state.caseData?.person||{},c=state.caseData?.care||{};const personAddress=p.address||[p.street,p.houseNumber,[p.postalCode,p.city].filter(Boolean).join(' ')].filter(Boolean).join(', ');y=680;y=pdfDrawWrapped(page,`Betreuungssache ${fullName()}\ngeboren am ${p.birthDate||''}${personAddress?'\nwohnhaft in '+personAddress:''}${c.courtName?'\nBetreuungsgericht '+c.courtName:''}${c.fileNumber?'; Az.: '+c.fileNumber:''}`,{font:reg,size:9.5,x:50,y,width:495,lineHeight:13});y-=18;if(cfg.subjectMitFormat&&typeof window.__betreffPdfZeile==='function'){y=await window.__betreffPdfZeile(pdf,page,cfg.subjectMitFormat,{x:50,y,size:11,fett:bold,color:blue,breite:495})}else{page.drawText(pdfSafeText(cfg.subject),{x:50,y,size:11,font:bold,color:blue})}y-=24;y=pdfDrawWrapped(page,cfg.body,{font:reg,size:10.5,x:50,y,width:495,lineHeight:15,maxLines:25});const sig=cfg.letterSignature?await phase3EmbedSignature(pdf,await phase3LetterSignatureDataUrl(cfg)):null;if(sig){const dims=sig.scaleToFit(150,55);page.drawImage(sig,{x:50,y:Math.max(94,y-62),width:dims.width,height:dims.height})}else if(cfg.letterSignature){page.drawText('Unterschrift hinterlegt, konnte aber nicht eingebettet werden.',{x:50,y:Math.max(100,y-25),size:8,font:reg,color:muted})}page.drawLine({start:{x:42,y:72},end:{x:553,y:72},thickness:.6,color:blue});const footer=`${officeNameWithDegree()}\n${OFFICE.address} | ${OFFICE.phone} | ${OFFICE.email}\n${OFFICE.bank} | IBAN: ${OFFICE.iban} | BIC ${OFFICE.bic} | USt.Nr.: ${OFFICE.tax}`;pdfDrawWrapped(page,footer,{font:reg,size:7.2,x:50,y:60,width:500,lineHeight:9,color:muted});return new Uint8Array(await pdf.save({useObjectStreams:false}))}
async function createPlainLetterPdf(cfg){const pdf=await PDFLib.PDFDocument.create(),page=pdf.addPage([595.28,841.89]),reg=await pdf.embedFont(PDFLib.StandardFonts.Helvetica),bold=await pdf.embedFont(PDFLib.StandardFonts.HelveticaBold),blue=PDFLib.rgb(.12,.31,.47),muted=PDFLib.rgb(.38,.44,.48),ink=PDFLib.rgb(.05,.07,.09);let y=795;page.drawText('Anschreiben',{x:45,y,size:17,font:bold,color:blue});y-=26;page.drawText(pdfSafeText(`Betreuung: ${fullName()}${state.caseData?.care?.fileNumber?' · Az. '+state.caseData.care.fileNumber:''}`),{x:45,y,size:9,font:reg,color:muted});y-=28;const recipientLines=phase3RecipientLines(getExportOptions(currentReport));page.drawText(todayDE(),{x:450,y,size:10,font:reg});for(const l of recipientLines){page.drawText(pdfSafeText(l),{x:45,y,size:10,font:reg});y-=14}y-=14;if(cfg.subjectMitFormat&&typeof window.__betreffPdfZeile==='function'){y=(await window.__betreffPdfZeile(pdf,page,cfg.subjectMitFormat,{x:45,y,size:11,fett:bold,color:blue,breite:505}))-15}else{y=pdfDrawWrapped(page,cfg.subject||'',{font:bold,size:11,x:45,y,width:505,color:blue,maxLines:3})}y-=24;
  // pdfWrap erkennt keine Absätze (Zeilenumbrüche werden vor dem Umbrechen entfernt), daher wird der
  // Text wie beim Briefkopf-Anschreiben in Anrede/Haupttext/Grußformel zerlegt und mit eigenen
  // Abständen gezeichnet statt als ein einziger durchlaufender Textblock.
  const parsed=phase3ParseLetterText(cfg.body);
  page.drawText(pdfSafeText(parsed.salutation),{x:45,y,size:10.5,font:reg,color:ink});y-=24;
  y=pdfDrawWrapped(page,parsed.body,{font:reg,size:10.5,x:45,y,width:505,lineHeight:15,color:ink,maxLines:22});y-=24;
  page.drawText(pdfSafeText(parsed.closing),{x:45,y,size:10.5,font:reg,color:ink});y-=18;
  page.drawText(OFFICE.name,{x:45,y,size:10.5,font:reg,color:ink});
  const sig=cfg.letterSignature?await phase3EmbedSignature(pdf,await phase3LetterSignatureDataUrl(cfg)):null;if(sig){const dims=sig.scaleToFit(150,55);page.drawImage(sig,{x:45,y:Math.max(90,y-62),width:dims.width,height:dims.height})}return new Uint8Array(await pdf.save({useObjectStreams:false}))}
function phase3Value(data,id){return data?.fields?.[id]?.value??''}
function phase3FormatValue(v){if(Array.isArray(v))return v.join(', ');if(v&&typeof v==='object'){try{return JSON.stringify(v)}catch(e){return String(v)}}return normalizePdfDate(v)}
async function createGenericReportPdf(reportId,data,label){
  const pdf=await PDFLib.PDFDocument.create(),reg=await pdf.embedFont(PDFLib.StandardFonts.Helvetica),bold=await pdf.embedFont(PDFLib.StandardFonts.HelveticaBold),blue=PDFLib.rgb(.12,.31,.47),muted=PDFLib.rgb(.38,.44,.48);
  let page,y;
  const newPage=()=>{
    page=pdf.addPage([595.28,841.89]);y=795;
    page.drawText(pdfSafeText(label||REPORTS.find(r=>r.id===reportId)?.title||'Dokument'),{x:45,y,size:17,font:bold,color:blue});y-=26;
    page.drawText(pdfSafeText(`Betreuung: ${fullName()}${state.caseData?.care?.fileNumber?' · Az. '+state.caseData.care.fileNumber:''}`),{x:45,y,size:9,font:reg,color:muted});y-=24;
  };
  const drawExternalSignatureField=f=>{
    const raw=phase3Value(data,f.id);
    const enabled=typeof raw==='boolean'?raw:(isEmpty(raw)?f.defaultValue===true:Boolean(raw));
    if(!enabled)return;
    if(y-82<75)newPage();
    page.drawText(pdfSafeText(f.label),{x:49,y,size:8.5,font:bold,color:muted});
    y-=47;
    page.drawLine({start:{x:55,y},end:{x:315,y},thickness:.7,color:muted});
    y-=12;
    page.drawText(pdfSafeText(`${f.signer||'Unterzeichnende Person'} - Unterschrift`),{x:55,y,size:8,font:reg,color:muted});
    y-=22;
  };
  newPage();
  for(const sec of (SCHEMAS[reportId]?.sections||[])){
    if(y<120)newPage();
    page.drawRectangle({x:42,y:y-4,width:511,height:21,color:blue});
    page.drawText(pdfSafeText(sec.title),{x:49,y:y+2,size:10,font:bold,color:PDFLib.rgb(1,1,1)});y-=30;
    for(const f of (sec.fields||[])){
      if(f.type==='signatureExternal'){drawExternalSignatureField(f);continue}
      if(f.type==='signatureOwn')continue;/* Eigene Unterschriftsfelder speichern eine Auswahl, keinen anzuzeigenden Textwert. */
      const raw=phase3Value(data,f.id);if(isEmpty(raw))continue;
      const value=phase3FormatValue(raw),need=18+pdfWrap(value,reg,9,475).length*12;
      if(y-need<75)newPage();
      page.drawText(pdfSafeText(f.label),{x:49,y,size:8.5,font:bold,color:muted});y-=12;
      y=pdfDrawWrapped(page,value,{font:reg,size:9,x:55,y,width:490,lineHeight:12,maxLines:12});y-=9;
    }
  }
  return new Uint8Array(await pdf.save({useObjectStreams:false}));
}
function __reportSwapAn(rid){try{const k=String(rid||'');if(!k)return;const m=window.__reportSwapDepth=window.__reportSwapDepth||{};if(!m[k])try{(window.__reportSwapHeimat=window.__reportSwapHeimat||{})[k]=(typeof state!=='undefined')?state:null}catch(_e2){}m[k]=(m[k]||0)+1}catch(_e){}}function __reportSwapAus(rid){try{const k=String(rid||'');const m=window.__reportSwapDepth;if(!m||!m[k])return;m[k]--;if(m[k]<=0)delete m[k]}catch(_e){}}/* v178: Der Ruecktausch schrieb blind state.reports[rid]=arbeitsstand. Nach einem Fallwechsel ist `state` ein NEUES Objekt - die Zeile legte damit den Bericht des ALTEN Falls in die Berichte des NEUEN. Hier wird der Fall verglichen: gleich -> zurueckschreiben wie immer; gewechselt -> beiseitelegen, __reportSwapSenden schickt ihn an den gemerkten Fall. Geschachtelte Tausche (Tiefe > 1) legen wie bisher nur den aeusseren Schnappschuss zurueck. */function __reportSwapZurueck(rid,arbeitsstand){try{const k=String(rid||'');const d=window.__reportSwapDepth;const heim=(window.__reportSwapHeimat||{})[k];const jetzt=(typeof state!=='undefined')?state:null;if((d&&d[k]>1)||!heim||heim===jetzt){if(typeof state!=='undefined'&&state&&state.reports)state.reports[k]=arbeitsstand;return false}(window.__reportSwapHeimatlos=window.__reportSwapHeimatlos||{})[k]=arbeitsstand;return true}catch(_e){try{if(typeof state!=='undefined'&&state&&state.reports)state.reports[String(rid||'')]=arbeitsstand}catch(_e2){}return false}}/* v178: nach Ruecktausch UND Zettelkasten - der beiseitegelegte Stand geht an den Fall, in dem er entstanden ist. Ohne Fallwechsel gibt es nichts zu tun. */function __reportSwapSenden(rid){try{const k=String(rid||'');if(!k)return false;const d=window.__reportSwapDepth;if(d&&d[k])return false;const h=window.__reportSwapHeimatlos||{};const hl=h[k];delete h[k];try{if(window.__reportSwapHeimat)delete window.__reportSwapHeimat[k]}catch(_e2){}const stand=hl||((typeof state!=='undefined'&&state&&state.reports)?state.reports[k]:null);if(!stand||typeof window.__reportNachsendeLauf!=='function')return false;return window.__reportNachsendeLauf(k,stand.fields||{})===true}catch(_e){return false}}/* v173 ZETTELKASTEN - waehrend des Tauschs liegt eine KOPIE auf dem Platz des Arbeitsstandes; was in diesen Millisekunden geschrieben wird (eigene Tastatur oder Aenderung eines Kollegen), wuerde mit ihr verworfen. Die Schreiber merken ihre Aenderung hier, der Ruecktausch traegt sie auf das echte Blatt nach. EINZEILIG halten: die Pruefstaende schneiden nach Zeilennummern. */function __reportSwapMerken(rid,fn){try{const k=String(rid||'');if(!k||typeof fn!=='function')return false;const d=window.__reportSwapDepth;if(!d||!d[k])return false;const n=window.__reportSwapNotiz=window.__reportSwapNotiz||{};(n[k]=n[k]||[]).push(fn);return true}catch(_e){return false}}function __reportSwapNachtragen(rid){try{const k=String(rid||'');if(!k)return 0;const d=window.__reportSwapDepth;if(d&&d[k])return 0;const n=window.__reportSwapNotiz;if(!n||!Array.isArray(n[k])||!n[k].length)return 0;const liste=n[k];delete n[k];const hl178=(window.__reportSwapHeimatlos||{})[k];const ziel=hl178||((typeof state!=='undefined'&&state.reports)?state.reports[k]:null);if(!ziel)return 0;let c=0;liste.forEach(function(fn){try{fn(ziel);c++}catch(_e){}});if(c){try{if(ziel.meta)ziel.meta.updatedAt=new Date().toISOString()}catch(_e){}if(!hl178){try{if(typeof window.__reportSyncTouch==='function')window.__reportSyncTouch(k)}catch(_e){}try{if(typeof saveState==='function')saveState()}catch(_e){}try{if(typeof window.__uiSyncWhenIdle==='function')window.__uiSyncWhenIdle(function(){try{if(typeof renderReport==='function'&&typeof currentReport!=='undefined'&&currentReport===k)renderReport()}catch(_e){}})}catch(_e){}}/* v178: Anmeldung zum Sync, Speichern und Neuzeichnen gehoeren alle zum GERADE OFFENEN Fall. Ist der Stand heimatlos, waere jedes davon falsch - dann uebernimmt __reportSwapSenden. */}return c}catch(_e){return 0}}window.__reportSwapMerken=__reportSwapMerken;window.__reportSwapNachtragen=__reportSwapNachtragen;window.__reportSwapZurueck=__reportSwapZurueck;window.__reportSwapSenden=__reportSwapSenden;/* V1.59.5 (Befund 4): phase3WithReportData TAUSCHT die Felder eines Berichts gegen einen alten Schnappschuss (Archivweg der PDF-Erzeugung, "Versendete Fassung ansehen", Bestandsauslagerung). Feuerte in diesem Fenster der 600-ms-flushReportSync, las er die EINGETAUSCHTEN Felder und schickte den alten Stand als aktuellen Arbeitsstand an den Server. Der Tausch meldet sich deshalb hier an (zaehlend, damit verschachtelte und parallele Rekonstruktionen tragen) und im finally wieder ab - auch wenn die PDF-Erzeugung mittendrin wirft. flushReportSync fragt __reportSwapDepth ab und verschiebt den Sync, statt ihn zu verwerfen. */async function phase3WithReportData(reportId,data,fn){const old=state.reports?.[reportId];state.reports=state.reports||{};state.reports[reportId]=(function(d){try{return d&&typeof d==='object'?JSON.parse(JSON.stringify(d)):d}catch(_e){return d}})(data);__reportSwapAn(reportId);   /* v171: KOPIE - sonst schreibt jede Eingabe in diesem Fenster in den archivierten Schnappschuss */try{return await fn()}finally{__reportSwapZurueck(reportId,old);__reportSwapAus(reportId);if(window.__reportSwapNachtragen)window.__reportSwapNachtragen(reportId);if(window.__reportSwapSenden)window.__reportSwapSenden(reportId)}}
async function phase3ComponentBytes(c,cfg){if(c.type==='letter')return cfg.letterStyle==='print'?createPlainLetterPdf(cfg):createLetterheadPdf(cfg);if(c.type==='external')return phase3ExternalFiles.get(c.id)?.bytes;if(c.type==='current'){if(OFFICIAL_PDF_TEMPLATES[c.reportId]?.ready)return (await createOfficialPdf(c.reportId)).bytes;return createGenericReportPdf(c.reportId,state.reports?.[c.reportId],c.label)}if(c.type==='archive'){if(OFFICIAL_PDF_TEMPLATES[c.reportId]?.ready)return phase3WithReportData(c.reportId,c.data,async()=>(await createOfficialPdf(c.reportId)).bytes);return createGenericReportPdf(c.reportId,c.data,c.label)}throw new Error('Unbekannter PDF-Bestandteil')}
async function appendPhase3SignaturePage(out,cfg){if(cfg.formSignature==='none'&&!cfg.foreignSignatures)return;let page=out.addPage([595.28,841.89]),reg=await out.embedFont(PDFLib.StandardFonts.Helvetica),bold=await out.embedFont(PDFLib.StandardFonts.HelveticaBold),blue=PDFLib.rgb(.12,.31,.47);page.drawText('Unterschriftenblatt',{x:45,y:790,size:17,font:bold,color:blue});page.drawText(pdfSafeText(`Betreuungssache ${fullName()}`),{x:45,y:762,size:10,font:reg});let y=690;if(cfg.formSignature==='additional'){const sig=await phase3EmbedSignature(out);page.drawText(pdfSafeText(`St. Goarshausen, ${todayDE()}`),{x:45,y,size:9,font:reg});if(sig){const d=sig.scaleToFit(170,60);page.drawImage(sig,{x:315,y:y-38,width:d.width,height:d.height})}page.drawLine({start:{x:305,y:y-45},end:{x:530,y:y-45},thickness:.7});page.drawText(pdfSafeText(OFFICE.name+' – Unterschrift'),{x:305,y:y-58,size:8,font:reg});y-=105}else if(cfg.formSignature==='placeholder'){page.drawLine({start:{x:45,y:y-45},end:{x:255,y:y-45},thickness:.7});page.drawText('Ort, Datum',{x:45,y:y-58,size:8,font:reg});page.drawLine({start:{x:305,y:y-45},end:{x:530,y:y-45},thickness:.7});page.drawText('Unterschrift',{x:305,y:y-58,size:8,font:reg});y-=105}for(let i=1;i<=cfg.foreignSignatures;i++){if(y<120){page=out.addPage([595.28,841.89]);y=760}page.drawLine({start:{x:45,y:y-45},end:{x:255,y:y-45},thickness:.7});page.drawText('Ort, Datum',{x:45,y:y-58,size:8,font:reg});page.drawLine({start:{x:305,y:y-45},end:{x:530,y:y-45},thickness:.7});page.drawText(pdfSafeText(`Unterschrift ${i}${cfg.foreignSignatures>1?' von '+cfg.foreignSignatures:''}`),{x:305,y:y-58,size:8,font:reg});y-=95}}
async function createCombinedPhase3Pdf(){const cfg=savePhase3ConfigFromDialog(),active=phase3Components.filter(c=>c.enabled);if(!active.length)throw new Error('Es ist kein Dokumentbestandteil ausgewählt.');for(const c of active)if(c.type==='current'&&!window.__reportSwapDepth?.[c.reportId])window.__housingReportSyncV259?.sync(c.reportId,{save:false});const out=await PDFLib.PDFDocument.create(),parts=[];for(const c of active){const styled=(c.type==='current'||c.type==='archive')?{...c,formStyle:cfg.formStyle}:c;const bytes=await phase3ComponentBytes(styled,cfg);if(!bytes)throw new Error(`${c.label} konnte nicht erzeugt werden.`);const src=await PDFLib.PDFDocument.load(bytes,{ignoreEncryption:true});const pages=await out.copyPages(src,src.getPageIndices());pages.forEach(p=>out.addPage(p));if(c.reportId==='asset_inventory')window.v159AdoptAssetFields(out,pages,'part'+(parts.length+1));parts.push({label:c.label,pages:pages.length})}await appendPhase3SignaturePage(out,cfg);const bytes=new Uint8Array(await out.save({useObjectStreams:false}));return {bytes,pages:out.getPageCount(),parts,cfg}}
async function previewCombinedPhase3(){try{toast('PDF-Vorschau wird erzeugt …');const r=await createCombinedPhase3Pdf();const blob=new Blob([r.bytes],{type:'application/pdf'}),url=URL.createObjectURL(blob);window.open(url,'_blank','noopener');setTimeout(()=>URL.revokeObjectURL(url),60000);toast(`Vorschau mit ${r.pages} Seiten geöffnet.`)}catch(e){console.error(e);toast('Vorschau fehlgeschlagen: '+(e.message||e))}}

const phase3OldOpenExportDialog=openExportDialog;
openExportDialog=function(){const eo=getExportOptions(currentReport);activeExportMode=eo[eo.defaultMode]?eo.defaultMode:(['print','letterhead','original','combined'].find(m=>eo[m])||'print');if(currentReport==='child_benefit_application'&&activeExportMode==='package')activeExportMode='package';phase3InitComponents(true);renderExportDialog();document.getElementById('modal').classList.remove('hidden')};
/* Briefkopf-Zeile im Exportdialog (P4): Stand der Bürovorgabe samt wirksamer eigener Anpassung und
   Sprunglink in den Editor - nur bei Ausgaben mit Briefkopf (Briefkopfversion, Anschreiben + Formular).
   Der Link schließt den Exportdialog (gleiches #modal) und öffnet das Einstellungsmenü. */
function exportBriefkopfZeile(){
  try{
    if(!['letterhead','combined'].includes(activeExportMode)||typeof window.__briefkopfStatus!=='function'||typeof window.__briefkopfOeffnen!=='function'||window.__adSnapshotId)return '';
    const st=window.__briefkopfStatus();const u=window.__currentUser||{};
    const darf=!!((window.isBueroLocalMode&&window.isBueroLocalMode())||u.isAdmin||u.canManageOfficeProfile);
    return `<br><strong>Briefkopf:</strong> ${esc(st.text)} · <a href="#" onclick="closeModal();return window.__briefkopfOeffnen()">${darf?'Briefkopf gestalten':'Briefkopf ansehen'}</a>`;
  }catch(_e){return ''}
}
renderExportDialog=function(){const d=REPORTS.find(x=>x.id===currentReport),eo=getExportOptions(currentReport);document.getElementById('modalTitle').textContent=`Export: ${d?.title||'Dokument'}`;const modes=[['print','Druckansicht','Wie bisher auf Papier drucken oder über den Browser als PDF speichern.'],['letterhead','Briefkopfversion','Anschreiben als echte PDF-Datei im Briefkopfdesign erzeugen.'],['original','Originalvorlage','In die amtliche Original-PDF-Vorlage übertragen.'],['combined','Anschreiben + Formular','Anschreiben, Formular und Anlagen zu einer echten PDF zusammenführen.']];const cfg=phase3Config(),summaryName=activeExportMode==='package'?exportKindergeldPackageBaseName():(activeExportMode==='combined'?cfg.filename:withSignatureSuffix(exportBaseName(currentReport),exportModeHasOwnSignature(currentReport,activeExportMode,cfg)));const packageBox=activeExportMode==='package'?kgPackageSelectorHTML():'';const combinedBox=activeExportMode==='combined'?phase3CombinedBoxHTML():'';document.getElementById('modalBody').innerHTML=`<p>Wähle die gewünschte Ausgabeart. Die Einstellungen können für jedes Dokument gespeichert werden.</p><div class="export-dialog-modes">${modes.map(([id,title,desc])=>{const enabled=id==='package'?true:(eo[id]&&(id!=='original'||eo.originalTemplateReady));return `<button type="button" class="export-choice ${activeExportMode===id?'active':''}" ${enabled?'':'disabled'} onclick="selectExportMode('${id}')"><strong>${title}</strong><small>${desc}${id==='original'&&!eo.originalTemplateReady?' Diese Vorlage benötigt noch eine kompatible Zuordnung.':''}</small></button>`}).join('')}</div><div class="export-summary"><strong>Dateiname:</strong> ${esc(summaryName)}.pdf<br><strong>Empfänger:</strong> ${esc(resolveExportRecipientLabel(eo))}<br><strong>Betreff:</strong> ${esc(activeExportMode==='combined'?cfg.subject:eo.subject)}${exportBriefkopfZeile()}</div>${combinedBox}${packageBox}${!['combined','package'].includes(activeExportMode)&&eo.originalTemplateReady?officialDiagnosticsHTML(currentReport):''}${activeExportMode!=='combined'?`<div class="button-row"><button class="btn secondary" onclick="closeModal()">Abbrechen</button><button class="btn" onclick="runSelectedExport()">Export starten</button></div>`:`<div class="phase3-footer-actions"><button class="btn secondary" onclick="closeModal()">Abbrechen</button><div class="right"><button class="btn light" onclick="previewCombinedPhase3()">PDF-Vorschau</button><button class="btn" onclick="runSelectedExport()">PDF-Paket exportieren</button></div></div>`}`};
const phase3OldSelectExportMode=selectExportMode;selectExportMode=function(mode){activeExportMode=mode;if(mode==='combined')phase3InitComponents();renderExportDialog()};
const phase3OldRunSelectedExport=runSelectedExport;
runSelectedExport=async function(){if(activeExportMode==='combined'){try{toast('PDF-Paket wird erzeugt …');const result=await createCombinedPhase3Pdf();phase3LastResult=result;downloadPdfBytes(result.bytes,(result.cfg.filename||exportBaseName(currentReport)+' – Anschreiben und Formular')+'.pdf');closeModal();toast(`PDF-Paket mit ${result.pages} Seiten wurde erstellt.`);(function(){const r176=currentReport,e176=getExportOptions(r176),d176=REPORTS.find(x=>x.id===r176);try{result.exportMode='combined';result.reportId=r176}catch(_e){}/* v176: dieselbe Falle wie im Altpfad, nur mit 500 ms - Bericht und Empfaenger vor dem Zeitgeber einfangen. */setTimeout(()=>showPostExportDialog(e176,d176,result),500)})()}catch(e){console.error(e);toast('PDF-Paket konnte nicht erzeugt werden: '+(e.message||e))}return}if(activeExportMode==='letterhead'){try{const cfg=phase3Config();cfg.filename=withSignatureSuffix(exportBaseName(currentReport)+' – Anschreiben',cfg.letterSignature===true);const bytes=await createLetterheadPdf(cfg);downloadPdfBytes(bytes,cfg.filename+'.pdf');closeModal();phase3LastResult={pages:1,parts:[{label:'Anschreiben',pages:1}],cfg};(function(){const r176=currentReport,e176=getExportOptions(r176),d176=REPORTS.find(x=>x.id===r176);try{phase3LastResult.exportMode='letterhead';phase3LastResult.reportId=r176}catch(_e){}/* v176: dieselbe Falle wie im Altpfad, nur mit 500 ms. */setTimeout(()=>showPostExportDialog(e176,d176,phase3LastResult),500)})()}catch(e){toast('Briefkopf-PDF konnte nicht erzeugt werden: '+(e.message||e))}return}return phase3OldRunSelectedExport()};
const phase3OldShowPostExportDialog=showPostExportDialog;
showPostExportDialog=function(eo,d,result){if(!result)return phase3OldShowPostExportDialog(eo,d);document.getElementById('modalTitle').textContent='Export und Versand';const parts=(result.parts||[]).map(p=>`${esc(p.label)} (${p.pages} S.)`).join('<br>');document.getElementById('modalBody').innerHTML=`<p>Die PDF wurde erstellt und heruntergeladen. Du kannst nun den Versand vorbereiten.</p><div class="export-summary"><strong>Dokument:</strong> ${esc(d?.title||'PDF-Paket')}<br><strong>Dateiname:</strong> ${esc(result.cfg?.filename||exportBaseName(currentReport))}.pdf<br><strong>Seitenzahl:</strong> ${result.pages}<br><strong>Bestandteile:</strong><br>${parts}<br><strong>Empfänger:</strong> ${esc(resolveExportRecipientLabel(eo))}<br><strong>Betreff:</strong> ${esc(result.cfg?.subject||eo.subject)}</div><div class="post-export-actions"><button class="btn light" onclick="copyExportMessage()">Kopieren</button><button class="btn" onclick="openPreparedMail()">Mail</button><button class="btn light" onclick="openEboInbox()">eBO-Posteingang ↗</button><button class="btn light" onclick="openSimpleFaxInbox()">Fax-Posteingang ↗</button></div><div class="export-warning">Bitte die heruntergeladene PDF beim gewählten Dienst als Anlage hinzufügen.</div>`;document.getElementById('modal').classList.remove('hidden')};


/* Version 0.89 – reparierte PDF-Vorschau und überarbeitetes Anschreiben */
function phase3ParseLetterText(raw){
  let text=String(raw||'').replace(/\r\n?/g,'\n').trim();
  let salutation='Sehr geehrte Damen und Herren,';
  const sal=text.match(/^\s*((?:Sehr geehrte|Sehr geehrter|Guten Tag)[^,\n]*,?)\s*/i);
  if(sal){salutation=sal[1].trim().replace(/,$/, '')+',';text=text.slice(sal[0].length).trim()}
  let closing='Mit freundlichen Grüßen';
  // Absendername aus den Buerostammdaten (OFFICE.name) statt hartkodiert.
  const closeName=String((typeof OFFICE!=='undefined'&&OFFICE&&OFFICE.name)||'').trim().replace(/[.*+?^${}()|[\]\\]/g,'\\$&').replace(/\s+/g,'\\s+');
  const closeRe=new RegExp('\\s*(Mit freundlichen Gr(?:ü|ue)ßen|Freundliche Grüße|Hochachtungsvoll)\\s*(?:\\n|\\s)+'+(closeName?'(?:'+closeName+'(?:\\s*\\([^)]*\\))?)?':'')+'\\s*$','i');
  const cl=text.match(closeRe);
  if(cl){closing=cl[1].replace(/ue/g,'ü');text=text.slice(0,cl.index).trim()}
  return {salutation,body:text,closing};
}
createLetterheadPdf=async function(cfg){
  const pdf=await PDFLib.PDFDocument.create();
  const reg=await pdf.embedFont(PDFLib.StandardFonts.Helvetica);
  const bold=await pdf.embedFont(PDFLib.StandardFonts.HelveticaBold);
  const blue=PDFLib.rgb(.12,.31,.47),muted=PDFLib.rgb(.35,.42,.47),ink=PDFLib.rgb(.08,.10,.12);
  const page=pdf.addPage([595.28,841.89]);
  page.drawText((OFFICE.name+' (Rechtliche Betreuung)'),{x:50,y:800,size:12,font:bold,color:blue});
  page.drawText(pdfSafeText(`${OFFICE.name} · ${OFFICE.address}`),{x:50,y:734,size:7.2,font:reg,color:muted});
  page.drawLine({start:{x:50,y:730},end:{x:315,y:730},thickness:.45,color:muted});
  let ry=711;
  for(const l of phase3RecipientLines(getExportOptions(currentReport)).filter(Boolean).slice(0,5)){
    page.drawText(pdfSafeText(l),{x:50,y:ry,size:10,font:reg,color:ink});ry-=14;
  }
  /* 13.08.2026: editierte Ort/Datum-Angabe des Dokuments, rechtsbuendig (laengere Ortsnamen
     duerfen nicht ueber den Seitenrand laufen). */
  const pdKopf=(window.__docPlaceDate?window.__docPlaceDate():{text:todayDE()}).text;
  page.drawText(pdfSafeText(pdKopf),{x:545-reg.widthOfTextAtSize(pdfSafeText(pdKopf),10),y:711,size:10,font:reg,color:ink});
  const p=state.caseData?.person||{},c=state.caseData?.care||{};
  const personAddress=p.address||[p.street,p.houseNumber,[p.postalCode,p.city].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  const caseLines=[`Betreuungssache ${fullName()}`];
  if(p.birthDate)caseLines.push(`geboren am ${p.birthDate}`);
  if(personAddress)caseLines.push(`wohnhaft in ${personAddress}`);
  if(c.courtName||c.fileNumber)caseLines.push(`${c.courtName?'Betreuungsgericht '+c.courtName:''}${c.fileNumber?`${c.courtName?'; ':''}Az.: ${c.fileNumber}`:''}`);
  let y=620;
  y=pdfDrawWrapped(page,caseLines.join('\n'),{font:reg,size:9.3,x:50,y,width:495,lineHeight:13,color:ink});
  y-=22;
  y=pdfDrawWrapped(page,cfg.subject||'',{font:bold,size:11,x:50,y,width:495,lineHeight:14,color:blue,maxLines:3});
  y-=22;
  const parsed=phase3ParseLetterText(cfg.body);
  page.drawText(pdfSafeText(parsed.salutation),{x:50,y,size:10.5,font:reg,color:ink});
  y-=24;
  y=pdfDrawWrapped(page,parsed.body,{font:reg,size:10.5,x:50,y,width:495,lineHeight:15,color:ink,maxLines:17});
  y-=24;
  page.drawText(pdfSafeText(parsed.closing),{x:50,y,size:10.5,font:reg,color:ink});
  y-=18;
  page.drawText(OFFICE.name,{x:50,y,size:10.5,font:reg,color:ink});
  if(cfg.letterSignature){
    const sig=await phase3EmbedSignature(pdf,await phase3LetterSignatureDataUrl(cfg));
    if(sig){const dims=sig.scaleToFit(150,52);page.drawImage(sig,{x:48,y:Math.max(88,y-68),width:dims.width,height:dims.height});}
  }
  phase3DrawLetterFooter(page,reg,blue,muted);
  return new Uint8Array(await pdf.save({useObjectStreams:false}));
};
previewCombinedPhase3=async function(){
  let previewWindow=null;
  try{
    previewWindow=window.open('about:blank','_blank');
    if(previewWindow){
      previewWindow.document.write('<!doctype html><html><head><meta charset="utf-8"><title>PDF-Vorschau wird erstellt …</title></head><body style="font-family:Arial,sans-serif;padding:30px;color:#244f6d">PDF-Vorschau wird erstellt …</body></html>');
      previewWindow.document.close();
    }
    toast('PDF-Vorschau wird erzeugt …');
    const r=await createCombinedPhase3Pdf();
    const blob=new Blob([r.bytes],{type:'application/pdf'}),url=URL.createObjectURL(blob);
    if(previewWindow&&!previewWindow.closed){previewWindow.location.replace(url)}
    else{
      const a=document.createElement('a');a.href=url;a.target='_blank';a.rel='noopener';a.click();
    }
    setTimeout(()=>URL.revokeObjectURL(url),300000);
    toast(`Vorschau mit ${r.pages} Seiten geöffnet.`);
  }catch(e){
    console.error(e);
    if(previewWindow&&!previewWindow.closed)previewWindow.close();
    toast('Vorschau fehlgeschlagen: '+(e.message||e));
  }
};

/* Version 0.91 – Signaturabstand, Programmblau und gekürzte Absenderlinie */
function phase3DrawLetterFooter(page,reg,blue,muted,fonts){
  /* Briefkopf-Editor P3 (06.09.2026): die Fußzeilen kommen aus der Briefkopf-Karte
     (window.__unifiedLetterFooter, y = 58/45/32/19 wie heute). Aufrufer mit vollem Schriftsatz
     reichen ihn als 5. Argument; sonst entsteht aus `reg` ein Satz ohne Fett/Kursiv mit
     ASCII-Absicherung (unicode:false) - das heutige Verhalten dieser Funktion. */
  const satz=(fonts&&fonts.regular)?fonts:{regular:reg,bold:reg,italic:reg,boldItalic:reg,unicode:false,italicUnicode:false};
  window.__unifiedLetterFooter(page,satz,{palette:{ci:blue}});
}
createLetterheadPdf=async function(cfg){
  const pdf=await PDFLib.PDFDocument.create();
  const __fonts=await window.__unifiedDocumentFonts(pdf);
  const reg=__fonts.regular,bold=__fonts.bold;
  const pdfSafeText=__fonts.unicode?window.__unifiedText:window.__pdfSafeTextOriginal;
  const blue=PDFLib.rgb(31/255,78/255,120/255),ink=PDFLib.rgb(.05,.07,.09),muted=PDFLib.rgb(.20,.24,.27);
  const page=pdf.addPage([595.28,841.89]);

  const __kopfY=window.__unifiedLetterHead(page,__fonts);
  /* Absenderzeile aus der Briefkopf-Karte (P3) auf der Rückgabe-Grundlinie des Kopfs (Standard 724). */
  window.__unifiedLetterSenderLine(page,__fonts,__kopfY,{tinte:ink});
  let ry=704;
  const rec=phase3RecipientLines(getExportOptions(currentReport)).filter(Boolean).slice(0,6);
  for(const l of rec){page.drawText(pdfSafeText(l),{x:80,y:ry,size:10.5,font:reg,color:ink});ry-=16;}

  window.__unifiedLetterInfoBlock(page,__fonts,{ortDatum:(window.__docPlaceDate?window.__docPlaceDate():{text:todayDE()}).text});
  const p=state.caseData?.person||{},c=state.caseData?.care||{};
  const personAddress=p.address||[p.street,p.houseNumber,[p.postalCode,p.city].filter(Boolean).join(' ')].filter(Boolean).join(' ');
  const caseLines=[];
  caseLines.push(`Betreuungssache ${fullName()}`);
  if(p.birthDate)caseLines.push(`geboren am ${p.birthDate}`);
  if(personAddress)caseLines.push(`wohnhaft in ${personAddress}`);
  if(c.courtName||c.fileNumber)caseLines.push(`${c.courtName?'Betreuungsgericht '+c.courtName:''}${c.fileNumber?`${c.courtName?'; ':''}Az.: ${c.fileNumber}`:''}`);
  let y=538;
  for(const line of caseLines){
    y=pdfDrawWrapped(page,line,{font:bold,size:10.5,x:80,y,width:438,lineHeight:15,color:ink,maxLines:2});
  }
  y-=18;
  y=pdfDrawWrapped(page,cfg.subject||'',{font:bold,size:11,x:80,y,width:438,lineHeight:15,color:ink,maxLines:3});
  y-=28;

  const parsed=phase3ParseLetterText(cfg.body);
  page.drawText(pdfSafeText(parsed.salutation),{x:80,y,size:10.5,font:reg,color:ink});
  y-=28;
  y=pdfDrawWrapped(page,parsed.body,{font:reg,size:10.5,x:80,y,width:438,lineHeight:16,color:ink,maxLines:14});
  y-=28;
  page.drawText(pdfSafeText(parsed.closing),{x:80,y,size:10.5,font:reg,color:ink});

  if(cfg.letterSignature){
    const sig=await phase3EmbedSignature(pdf,await phase3LetterSignatureDataUrl(cfg));
    if(sig){
      const dims=sig.scaleToFit(150,48);
      const sigY=y-70;
      page.drawImage(sig,{x:78,y:sigY,width:dims.width,height:dims.height});
      page.drawText(pdfSafeText(documentSignatureLabel()),{x:80,y:sigY-18,size:10.5,font:reg,color:ink});
    }else{
      page.drawText(pdfSafeText(documentSignatureLabel()),{x:80,y:y-42,size:10.5,font:reg,color:ink});
    }
  }else{
    page.drawText(pdfSafeText(documentSignatureLabel()),{x:80,y:y-42,size:10.5,font:reg,color:ink});
  }
  phase3DrawLetterFooter(page,reg,blue,muted,__fonts);
  return new Uint8Array(await pdf.save({useObjectStreams:false}));
};

previewCombinedPhase3=async function(){
  try{
    toast('PDF-Vorschau wird erzeugt …');
    const r=await createCombinedPhase3Pdf();
    const blob=new Blob([r.bytes],{type:'application/pdf'});
    const url=URL.createObjectURL(blob);
    const w=window.open(url,'_blank','noopener');
    if(!w){
      const a=document.createElement('a');
      a.href=url;a.target='_blank';a.rel='noopener';
      document.body.appendChild(a);a.click();a.remove();
      toast('Vorschau ist fertig. Falls kein Tab erscheint, bitte Pop-ups für diese Datei erlauben.');
    }else toast(`Vorschau mit ${r.pages} Seiten geöffnet.`);
    setTimeout(()=>URL.revokeObjectURL(url),300000);
  }catch(e){
    console.error(e);
    toast('Vorschau fehlgeschlagen: '+(e.message||e));
  }
};

