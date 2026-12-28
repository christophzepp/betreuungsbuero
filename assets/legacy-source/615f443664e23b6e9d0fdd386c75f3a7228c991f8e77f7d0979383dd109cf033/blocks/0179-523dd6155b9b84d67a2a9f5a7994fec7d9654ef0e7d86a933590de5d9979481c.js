
(()=>{
'use strict';

const ACCOUNTING_ID='accounting';

function isStandardReport(id=currentReport){
  return String(id||'')!==ACCOUNTING_ID;
}

function appState(){
  try{
    if(typeof state!=='undefined'&&state)return state;
  }catch(_e){}
  return window.state||null;
}

function rawOptions(id){
  return appState()?.ui?.exportOptions?.[id]||{};
}

function contactKey(c){
  return c?.key||
    window.phase5ContactKey?.(c)||
    [
      c?.status,c?.role,c?.institution,c?.title,c?.firstName,c?.lastName,
      c?.street,c?.house,c?.houseLetter,c?.postal,c?.city,c?.email,c?.fax,c?.fileNumber
    ].map(v=>String(v||'').trim().toLowerCase()).join('|');
}

function activeContacts(){
  const list=appState()?.caseData?.contacts;
  return Array.isArray(list)
    ? list.filter(c=>String(c.status||'').trim().toLowerCase()==='aktiv')
    : [];
}

function findContact(key){
  if(!key)return null;
  try{
    const direct=window.phase5FindContact?.(key);
    if(direct)return direct;
  }catch(_e){}
  return activeContacts().find(c=>contactKey(c)===key)||null;
}

function courtLines(){
  const c=appState()?.caseData?.care||{};
  return [
    c.courtName,
    c.courtStreet||(c.courtPostbox?`Postfach ${c.courtPostbox}`:''),
    [c.courtPostal,c.courtCity].filter(Boolean).join(' ')
  ].filter(Boolean);
}

function manualLines(manual){
  const m=manual||{};
  return [
    m.institution,
    m.person,
    m.street,
    [m.postal,m.city].filter(Boolean).join(' ')
  ].map(v=>String(v||'').trim()).filter(Boolean);
}

function contactLines(c){
  if(!c)return [];
  const lines=[];
  const institution=String(c.institution||'').trim();
  const person=[c.title,c.firstName,c.lastName].filter(Boolean).join(' ').trim();
  if(institution)lines.push(institution);
  if(person&&person!==institution)lines.push(person);

  const street=[
    c.street,
    [c.house,c.houseLetter].filter(Boolean).join('')
  ].filter(Boolean).join(' ').trim();

  if(street)lines.push(street);
  else if(c.postbox)lines.push(`Postfach ${c.postbox}`);

  const city=[c.postal,c.city].filter(Boolean).join(' ').trim();
  if(city)lines.push(city);

  return lines.filter(Boolean).slice(0,6);
}

function contactLabel(c){
  if(!c)return '';
  return [
    c.institution,
    [c.title,c.firstName,c.lastName].filter(Boolean).join(' ').trim()
  ].filter(Boolean).join(' – ')||c.role||'Empfänger';
}

function contactReference(c){
  if(!c)return null;
  const fields=[
    ['Ihr Az.',c.fileNumber],
    ['Ordnungsnummer',c.orderNumber],
    ['Vorgangsnummer',c.processNumber],
    ['Kundennummer',c.customerNumber],
    ['BG-Nummer',c.bgNumber],
    ['Mitgliedsnummer',c.memberNumber],
    ['Versichertennummer',c.insuranceNumber]
  ];
  const hit=fields.find(([,value])=>String(value||'').trim());
  return hit?{label:hit[0],value:String(hit[1]).trim()}:null;
}

function withReference(subject,c){
  let text=String(subject||'').trim();
  const ref=contactReference(c);
  if(!ref?.value)return text;
  if(text.toLowerCase().includes(ref.value.toLowerCase()))return text;
  return `${text} – ${ref.label}: ${ref.value}`.replace(/\s+/g,' ').trim();
}

function recipientMode(id){
  return window.__unifiedExportRecipientMode?.[id]||'addressbook';
}

function transient(id){
  return window.__exportTransientRecipients?.[id]||null;
}

function selectedBulkKey(){
  const bulk=window.__bulkExportState;
  if(!bulk?.keys||bulk.keys.size!==1)return '';
  return [...bulk.keys][0]||'';
}

function effectiveContactKey(id,eo){
  const raw=rawOptions(id);
  const t=transient(id);

  if(t?.kind==='contact'&&t.key)return t.key;
  if(eo?.recipientContactKey)return eo.recipientContactKey;
  if(raw.recipientContactKey)return raw.recipientContactKey;

  if(recipientMode(id)==='addressbook'){
    const bulkKey=selectedBulkKey();
    if(bulkKey)return bulkKey;
  }

  return '';
}

function effectiveContact(id,eo){
  return findContact(effectiveContactKey(id,eo));
}

function effectiveKind(id,eo){
  const mode=recipientMode(id);
  const t=transient(id);
  const raw=rawOptions(id);

  if(mode==='court'||t?.kind==='court')return 'court';
  if(mode==='blank'||t?.kind==='blank')return 'blank';
  if(effectiveContact(id,eo))return 'contact';

  const type=String(eo?.recipientType||raw.recipientType||'court');
  if(type==='manual')return 'manual';
  if(type==='court')return 'court';
  if(type==='contact'||type==='authority')return 'contact';
  if(type==='export')return 'export';
  return 'court';
}

function resolvedLines(id,eo){
  const kind=effectiveKind(id,eo);
  if(kind==='blank')return [];
  if(kind==='court')return courtLines();
  if(kind==='manual')return manualLines(eo?.manualRecipient||rawOptions(id).manualRecipient);
  if(kind==='contact'){
    const lines=contactLines(effectiveContact(id,eo));
    return lines.length?lines:[];
  }
  return [];
}

function resolvedLabel(id,eo){
  const kind=effectiveKind(id,eo);
  if(kind==='blank')return 'Kein Empfänger';
  if(kind==='court')return courtLines().join(', ')||'Betreuungsgericht';
  if(kind==='manual')return manualLines(eo?.manualRecipient||rawOptions(id).manualRecipient).join(', ')||'Manueller Empfänger';
  if(kind==='contact'){
    const c=effectiveContact(id,eo);
    return [contactLabel(c),contactLines(c).slice(-2).join(', ')].filter(Boolean).join(', ');
  }
  return 'Empfänger beim Export auswählen';
}

/* 1. Exportoptionen: die vorübergehend gewählte Kontakt-ID nicht mehr verlieren. */
const previousGet=window.getExportOptions;
window.getExportOptions=function(id){
  const eo=previousGet(id);
  if(!isStandardReport(id))return eo;

  const key=effectiveContactKey(id,eo);
  const c=findContact(key);
  const kind=effectiveKind(id,eo);

  if(kind==='contact'&&c){
    eo.recipientContactKey=key;
    eo.recipientEmail=c.email||'';
    eo.recipientFax=c.fax||'';
    eo._effectiveContact=c;
    eo.subject=withReference(eo.subject,c);

    /* Der gespeicherte Typ „export“ bleibt semantisch erhalten.
       Für die konkrete Ausgabe ist der Empfänger dennoch vollständig aufgelöst. */
    if(eo.recipientType!=='manual'&&eo.recipientType!=='court'){
      eo._resolvedRecipientType='contact';
    }
  }else if(kind==='court'){
    eo._resolvedRecipientType='court';
  }else if(kind==='blank'){
    eo._resolvedRecipientType='blank';
  }else if(kind==='manual'){
    eo._resolvedRecipientType='manual';
  }

  return eo;
};
try{getExportOptions=window.getExportOptions}catch(_e){}

/* 2. Einheitliche Adresszeilen für alle PDF-Erzeuger und Vorschauen. */
const previousLines=window.phase3RecipientLines;
window.phase3RecipientLines=function(eo){
  if(!isStandardReport(currentReport)){
    return typeof previousLines==='function'?previousLines(eo):[];
  }
  return resolvedLines(currentReport,eo);
};
try{phase3RecipientLines=window.phase3RecipientLines}catch(_e){}

/* 3. Einheitliche HTML-Ausgabe des Adressfelds. */
const previousRecipientHtml=window.exportRecipientHTML;
window.exportRecipientHTML=function(eo){
  if(!isStandardReport(currentReport)){
    return typeof previousRecipientHtml==='function'?previousRecipientHtml(eo):'';
  }
  const lines=resolvedLines(currentReport,eo);
  if(lines.length)return lines.map(line=>esc(line)).join('<br>');
  if(effectiveKind(currentReport,eo)==='blank')return '';
  return '<span style="color:#7a8790;font-style:italic">Empfänger beim Export auswählen</span>';
};
try{exportRecipientHTML=window.exportRecipientHTML}catch(_e){}

/* 4. Zusammenfassung im Exportdialog und Versandhistorie. */
const previousResolve=window.resolveExportRecipientLabel;
window.resolveExportRecipientLabel=function(eo){
  if(!isStandardReport(currentReport)){
    return typeof previousResolve==='function'?previousResolve(eo):'';
  }
  return resolvedLabel(currentReport,eo);
};
try{resolveExportRecipientLabel=window.resolveExportRecipientLabel}catch(_e){}

/* 5. Standarddialog nach Auswahländerungen konsistent aktualisieren. */
function refreshStandardSummary(){
  if(!isStandardReport())return;
  const body=document.getElementById('modalBody');
  if(!body||body.dataset.accountingUnified==='1')return;
  const summary=body.querySelector('.export-summary');
  if(!summary)return;

  const eo=window.getExportOptions(currentReport);
  const lines=summary.innerHTML.split('<br>');
  const recipient=`<strong>Empfänger:</strong> ${esc(resolvedLabel(currentReport,eo))}`;
  const index=lines.findIndex(line=>/Empfänger:/i.test(line));
  if(index>=0)lines[index]=recipient;
  summary.innerHTML=lines.join('<br>');
}

for(const name of [
  'bulkExportSelect','bulkExportSuggested','bulkExportVisible',
  'bulkExportAll','bulkExportClear','setUnifiedExportRecipientMode',
  'phase5ChooseExportRecipient'
]){
  const old=window[name];
  if(typeof old!=='function'||old.__v15764Wrapped)continue;
  const wrapped=function(){
    const result=old.apply(this,arguments);
    queueMicrotask(refreshStandardSummary);
    return result;
  };
  wrapped.__v15764Wrapped=true;
  window[name]=wrapped;
  try{eval(name+'=window[name]')}catch(_e){}
}

/* 6. Vor Export und Vorschau Eingaben aus dem Paketbereich sichern. */
function capturePackageFields(){
  if(!isStandardReport())return;
  if(document.getElementById('phase3Filename')&&typeof window.savePhase3ConfigFromDialog==='function'){
    try{window.savePhase3ConfigFromDialog()}catch(_e){}
  }else if(document.getElementById('phase3Filename')&&typeof savePhase3ConfigFromDialog==='function'){
    try{savePhase3ConfigFromDialog()}catch(_e){}
  }
}

const previousRun=window.runSelectedExport;
window.runSelectedExport=async function(){
  if(isStandardReport())capturePackageFields();
  return previousRun.apply(this,arguments);
};
try{runSelectedExport=window.runSelectedExport}catch(_e){}

const previousPreview=window.previewCombinedPhase3;
if(typeof previousPreview==='function'){
  window.previewCombinedPhase3=async function(){
    if(isStandardReport())capturePackageFields();
    return previousPreview.apply(this,arguments);
  };
  try{previewCombinedPhase3=window.previewCombinedPhase3}catch(_e){}
}

/* 7. Prüffunktion für die Systemdiagnose und manuelle Kontrolle. */
window.standardExportDiagnostics=function(id=currentReport){
  if(!isStandardReport(id))return {skipped:true,reason:'Rechnungslegung verwendet einen separaten Exportpfad.'};

  const eo=window.getExportOptions(id);
  const c=effectiveContact(id,eo);
  const lines=resolvedLines(id,eo);
  const mode=recipientMode(id);
  const attachments=appState()?.ui?.documentAttachments?.[id]||[];

  return {
    reportId:id,
    recipientMode:mode,
    recipientKind:effectiveKind(id,eo),
    recipientContactKey:effectiveContactKey(id,eo),
    contactFound:!!c,
    recipientLines:lines,
    recipientLabel:resolvedLabel(id,eo),
    subject:eo.subject||'',
    email:eo.recipientEmail||'',
    fax:eo.recipientFax||'',
    outputModes:{
      print:!!eo.print,
      letterhead:!!eo.letterhead,
      original:!!eo.original,
      combined:!!eo.combined,
      package:!!eo.package
    },
    attachments:{
      count:attachments.length,
      mergeable:attachments.filter(x=>x.archiveId||x.kind==='pdf'||x.kind==='image').length,
      separateStyle:appState()?.ui?.documentAttachmentExportStyles?.[id]==='separate'
    },
    checks:{
      addressResolved:effectiveKind(id,eo)==='blank'||lines.length>0,
      contactKeyPreserved:effectiveKind(id,eo)!=='contact'||!!effectiveContactKey(id,eo),
      contactObjectResolved:effectiveKind(id,eo)!=='contact'||!!c,
      subjectAvailable:!!String(eo.subject||'').trim(),
      bodyAvailable:!!String(eo.body||'').trim()
    }
  };
};

document.title=document.title.replace(/v1\.57\.\d+\b/,'v1.57.70');
console.info('Version 1.57.64: Standardexport zentral geprüft und Empfängerauflösung repariert.');
})();
