
(function(){
'use strict';
/* Posteingang (Nutzerwunsch Abschnitt BB): gescannte Eingangspost hochladen, per OCR (bestehende
   Hybrid-Pipeline accLocalOcrTextV1575) + KI (providerCall) analysieren, automatische
   Zusammenfassung, anpassbare Vorschlaege fuer Kalender/Aufgaben/Falldokumentation/zu erstellende
   Dokumente, Umbenennung nach dem Buero-Muster "YYMMDD Nachname Vorname Absender Kurzbeschreibung"
   (Vorname/Nachname = betreute Person des zugeordneten Falls) und ein mitwachsender KI-Notizkasten
   je Dokument. Bueroweit (Buero-Gruppe der Sidebar). Speicherung: online Server (inbox_documents +
   Datei auf Platte), lokal NUR Metadaten/Ergebnisse in bueroLocal.inboxDocuments (Nutzerentscheid -
   localStorage traegt keine PDF-Bytes); die Datei selbst bleibt lokal als File-Objekt in der
   Sitzung (inboxLocalFiles) und wird als umbenannter Download in die eigene Ablage uebernommen. */
let inboxDocs=[];
const inboxLocalFiles={};
let inboxCaseLabelsCache=[],inboxCasesCache=[];
// Auf-/zugeklappte Dokumentkarten (Laufzeit, nicht persistiert). Enthält die IDs der ZUGEKLAPPTEN
// Karten – Standard also aufgeklappt. „Alle zuklappen" füllt das Set, „Alle aufklappen" leert es.
let inboxCollapsed=new Set();
// Fall-Filter fuer den Posteingang (Nutzerwunsch "mehrere Dokumente/mehrere Faelle"): '__all' zeigt
// alles, '__none' nur ohne Fall-Zuordnung, sonst genau die gewaehlte Fall-Bezeichnung. Reiner
// Anzeigefilter - jedes Dokument traegt seine eigene Fall-Zuordnung und wird bei der Uebernahme in
// SEINEN Fall geschrieben (online per Fall-ID aus dem Label, siehe inboxResolveCaseId), unabhaengig
// davon, welcher Fall gerade geoeffnet ist.
let inboxCaseFilter='__all';
let inboxDateFilter=inboxTodayIso();
let inboxDateAll=false;
function inboxTodayIso(){const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`}
function inboxDocDay(doc){
  const raw=String((doc&&doc.inboxDate)||(doc&&doc.uploadedAt)||(doc&&doc.createdAt)||(doc&&doc.created_at)||(doc&&doc.addedAt)||(doc&&doc.receivedDate)||'').slice(0,10);
  return /^\d{4}-\d{2}-\d{2}$/.test(raw)?raw:inboxTodayIso();
}
function inboxCaseRecords(){
  const out=[],seen=new Set();
  const add=(id,label,birthDate)=>{id=String(id||'');label=String(label||'');if(!id&&!label)return;const key=id?('id:'+id):('label:'+label);if(seen.has(key))return;seen.add(key);out.push({id,label,birthDate:String(birthDate||'')});};
  (inboxCasesCache||[]).forEach(c=>add(c&&c.id,c&&c.label,c&&c.birthDate));
  try{(window.caseRegistry||[]).forEach((e,i)=>{const cd=e&&e.state&&e.state.caseData||{};add(e&&((e.id||e.caseId||e.key))||('local-'+i),e&&(e.label||e.name),cd.person&&cd.person.birthDate);});}catch(_e){}
  (inboxDocs||[]).forEach(d=>add(d&&d.caseId,d&&d.caseLabel,''));
  return out;
}
function inboxCaseMatches(item,ref){
  if(!ref||ref==='__all__')return true;
  if(typeof window.__caseRefMatches==='function')return window.__caseRefMatches(item,ref.caseId||'',ref.caseLabel||'',inboxCaseRecords());
  const itemId=String(item&&item.caseId||''),targetId=String(ref.caseId||'');
  if(itemId)return !!targetId&&itemId===targetId;
  const label=String(ref.caseLabel||''),hits=inboxCaseRecords().filter(c=>c.id&&c.label===label);
  return !!(targetId&&label&&hits.length===1&&hits[0].id===targetId&&String(item&&item.caseLabel||'')===label);
}
function inboxTargetRef(doc){
  if(doc&&(doc.caseId||doc.caseLabel))return {caseId:String(doc.caseId||''),caseLabel:String(doc.caseLabel||'')};
  const id=String((inboxIsLocal()&&typeof caseIdentityOf==='function'&&typeof state!=='undefined')?caseIdentityOf(state):(window.__activeServerCaseId||''));
  const rec=inboxCaseRecords().find(c=>c.id===id);
  return {caseId:id,caseLabel:rec?rec.label:''};
}
function inboxFindCaseRecord(list,doc){
  const arr=Array.isArray(list)?list:[];
  const id=String(doc&&doc.caseId||'');
  if(id)return arr.find(x=>String(x&&((x.id||x.caseId||x.key))||'')===id)||null;
  const label=String(doc&&doc.caseLabel||'');
  if(!label)return null;
  const hits=arr.filter(x=>String(x&&x.label||'')===label);
  return hits.length===1?hits[0]:null;
}
function inboxVisibleDocs(){
  let docs=inboxDocs;
  if(!inboxDateAll)docs=docs.filter(d=>inboxDocDay(d)===inboxDateFilter);
  if(inboxCaseFilter==='__all')return docs;
  if(inboxCaseFilter==='__none')return docs.filter(d=>!d.caseId&&!d.caseLabel);
  const c=inboxCaseRecords().find(x=>x.id===inboxCaseFilter);
  return c?docs.filter(d=>inboxCaseMatches(d,{caseId:c.id,caseLabel:c.label})):[];
}
function inboxDateSwitcherHTML(){
  const visible=inboxVisibleDocs().length,total=(inboxDocs||[]).length;
  return `<span class="inbox-datefilter" title="Posteingang tageweise anzeigen">
    <button type="button" class="btn light" onclick="window.__inboxShiftDate(-1)" ${inboxDateAll?'disabled':''}>‹</button>
    <input type="date" value="${escAttr(inboxDateFilter)}" ${inboxDateAll?'disabled':''} onchange="window.__inboxSetDate(this.value)">
    <button type="button" class="btn light" onclick="window.__inboxToday()" ${inboxDateAll?'disabled':''}>Heute</button>
    <button type="button" class="btn light" onclick="window.__inboxShiftDate(1)" ${inboxDateAll?'disabled':''}>›</button>
    <button type="button" class="btn light ${inboxDateAll?'active':''}" onclick="window.__inboxToggleAllDates()">${inboxDateAll?'Tageweise':'Alle Tage'}</button>
    <span class="inbox-datefilter-count">${visible}/${total}</span>
  </span>`;
}
window.__inboxSetDate=function(v){if(/^\d{4}-\d{2}-\d{2}$/.test(String(v||''))){inboxDateFilter=v;inboxDateAll=false;inboxRerenderKeepScroll();}};
window.__inboxToday=function(){inboxDateFilter=inboxTodayIso();inboxDateAll=false;inboxRerenderKeepScroll();};
window.__inboxShiftDate=function(delta){const d=new Date((inboxDateFilter||inboxTodayIso())+'T00:00:00');d.setDate(d.getDate()+Number(delta||0));inboxDateFilter=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;inboxDateAll=false;inboxRerenderKeepScroll();};
window.__inboxToggleAllDates=function(){inboxDateAll=!inboxDateAll;inboxRerenderKeepScroll();};
function inboxCaseFilterHTML(){
  const refs=inboxCaseRecords().filter(c=>c.id&&(inboxDocs||[]).some(d=>inboxCaseMatches(d,{caseId:c.id,caseLabel:c.label}))).sort((a,b)=>a.label.localeCompare(b.label,'de'));
  const hasNone=inboxDocs.some(d=>!d.caseId&&!d.caseLabel);
  if(inboxCaseFilter!=='__all'&&inboxCaseFilter!=='__none'&&!refs.some(c=>c.id===inboxCaseFilter))inboxCaseFilter='__all';
  if(inboxCaseFilter==='__none'&&!hasNone)inboxCaseFilter='__all';
  if(!refs.length&&!hasNone)return '';
  const opt=(v,t,n)=>`<option value="${escAttr(v)}" ${inboxCaseFilter===v?'selected':''}>${esc(t)}${n!=null?` (${n})`:''}</option>`;
  const parts=[opt('__all','Alle Fälle',inboxDocs.length)];
  refs.forEach(c=>parts.push(opt(c.id,inboxCaseDisplay(c),inboxDocs.filter(d=>inboxCaseMatches(d,{caseId:c.id,caseLabel:c.label})).length)));
  if(hasNone)parts.push(opt('__none','Ohne Fall-Zuordnung',inboxDocs.filter(d=>!d.caseId&&!d.caseLabel).length));
  return `<span class="inbox-casefilter"><label style="font-size:12px;color:var(--muted)">Fall:</label><select class="mobile-case-picker-v171" onchange="window.__inboxCaseFilter(this.value)">${parts.join('')}</select></span>`;
}
window.__inboxCaseFilter=function(v){inboxCaseFilter=v;inboxRerenderKeepScroll();};

function inboxIsLocal(){return !!(window.isBueroLocalMode&&window.isBueroLocalMode())}
function inboxFindDoc(id){return inboxDocs.find(d=>d.id===id)}
function inboxNewId(){return 'inb-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8)}

async function inboxLoad(){
  if(inboxIsLocal()){
    window.bueroLocal.inboxDocuments=window.bueroLocal.inboxDocuments||[];
    inboxDocs=window.bueroLocal.inboxDocuments;
  }else{
    try{
      const res=await fetch('/api/inbox',{credentials:'same-origin'});
      inboxDocs=res.ok?((await res.json()).documents||[]):[];
    }catch(_e){inboxDocs=[]}
  }
  // Büroorganisation-Gruppenindikator (Posteingang-Rückstand) direkt aus den frisch geladenen
  // Dokumenten aktualisieren - ohne zweiten Netzabruf, deckt Upload/Analyse/Löschen/Leeren mit ab.
  try{
    const n=(inboxDocs||[]).filter(d=>d&&d.status!=='verarbeitet').length;
    const urgent=(inboxDocs||[]).filter(d=>d&&d.frist&&inboxFristUrgency(d.frist).level==='over'||d&&d.frist&&inboxFristUrgency(d.frist).level==='soon').length;
    document.querySelectorAll('[data-group-buero-status]').forEach(el=>{
      if(urgent>0){el.className='ai-status-indicator error';el.textContent=String(urgent);el.title=`${urgent} Widerspruchs-/Antragsfrist(en) überfällig oder in den nächsten 7 Tagen fällig - im Posteingang prüfen`;return}
      el.className='ai-status-indicator';
      if(n>0){el.textContent=String(n);el.title=`${n} noch nicht verarbeitete(s) Dokument(e) im Posteingang`}else{el.textContent='•';el.title='Posteingang: alles verarbeitet'}
    });
  }catch(_e){}
}
// Laufzeit-Felder (mit _ beginnend, z.B. der Cross-Fall-Eintrags-Cache _entries) werden NICHT
// persistiert – sie sind nur für die aktuelle Sitzung/Darstellung gedacht.
function inboxStripRuntime(s){const o={};Object.keys(s||{}).forEach(k=>{if(k[0]!=='_')o[k]=s[k];});return o;}
function inboxCleanPayload(doc){
  return {caseId:doc.caseId||'',caseLabel:doc.caseLabel||'',sender:doc.sender||'',shortDesc:doc.shortDesc||'',
    inboxDate:doc.inboxDate||'',
    receivedDate:doc.receivedDate||'',summary:doc.summary||'',ocrText:doc.ocrText||'',
    aiNotes:doc.aiNotes||'',suggestions:(doc.suggestions||[]).map(inboxStripRuntime),retention:doc.retention||null,frist:doc.frist||null,genehmigung:doc.genehmigung||null,status:doc.status||'neu'};
}
async function inboxPersist(doc){
  if(inboxIsLocal()){try{window.saveBueroLocal()}catch(_e){}return}
  try{
    await fetch(`/api/inbox/${encodeURIComponent(doc.id)}`,{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(inboxCleanPayload(doc))});
  }catch(_e){}
}
function inboxCaseDisplay(c){
  const label=String(c&&c.label||'');
  const raw=String(c&&c.birthDate||'');
  const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  return label+(m?' (geb. '+m[3]+'.'+m[2]+'.'+m[1]+')':'');
}
async function inboxCaseLabels(){
  let cases=[];
  if(inboxIsLocal()){
    try{
      const reg=Array.isArray(window.caseRegistry)?window.caseRegistry:[];
      cases=reg.map((r,index)=>{const cd=r&&r.state&&r.state.caseData||{};const p=cd.person||{};return {id:String(r&&((r.id||r.caseId||r.key))||('local-'+index)),label:String(r&&(r.label||r.name)||''),birthDate:String(p.birthDate||'')};});
    }catch(_e){cases=[]}
  }else{
    try{
      const res=await fetch('/api/cases',{credentials:'same-origin'});
      if(res.ok)cases=((await res.json()).cases||[]).filter(c=>!c.archived);
    }catch(_e){cases=[]}
  }
  inboxCasesCache=cases.map(c=>({id:String(c&&c.id||''),label:String(c&&c.label||''),birthDate:String(c&&c.birthDate||'')})).filter(c=>c.label);
  return inboxCasesCache.map(c=>c.label);
}
function fileToBase64(file){
  return new Promise((resolve,reject)=>{
    const r=new FileReader();
    r.onload=()=>resolve(String(r.result||'').split(',')[1]||'');
    r.onerror=reject;
    r.readAsDataURL(file);
  });
}
async function inboxGetFile(doc){
  if(inboxIsLocal())return inboxLocalFiles[doc.id]||null;
  try{
    const res=await fetch(`/api/inbox/${encodeURIComponent(doc.id)}/file`,{credentials:'same-origin'});
    if(!res.ok)return null;
    return new File([await res.arrayBuffer()],doc.fileName||'dokument',{type:doc.mimeType||'application/octet-stream'});
  }catch(_e){return null}
}

/* --- Umbenennung: YYMMDD Nachname Vorname Absender Kurzbeschreibung (max. 3 Worte) --- */
function inboxLimitWords(text,n){return String(text||'').trim().split(/\s+/).filter(Boolean).slice(0,n).join(' ')}
// Fall-Label „Nachname, Vorname" → „Nachname Vorname" (NACHNAME ZUERST – Aktenordnung, Nutzervorgabe;
// war früher „Vorname Nachname"). Die drei anderen Aufrufer nutzen das Ergebnis nur zum Namensabgleich
// (`person.split(/\s+/).every(part=>fn.includes(part))`) und sind daher reihenfolge-unabhängig.
function inboxPersonFromCaseLabel(label){
  const clean=String(label||'').replace(/\([^)]*\)/g,'').trim();
  if(!clean)return '';
  const parts=clean.split(',');
  if(parts.length>=2)return `${parts[0].trim()} ${parts[1].trim()}`.trim();
  return clean;
}
// Fuer den Buero-Excel-Export (bueroorg-workbook-script-v1) freigegeben: das Posteingang-Blatt
// traegt den UMBENANNTEN Dateinamen (Spalte E), der nur hier berechnet wird. Zuweisung vor der
// Deklaration ist dank Function-Hoisting innerhalb dieser IIFE gueltig.
window.__inboxRenamedName=(doc)=>inboxRenamedName(doc);
/* Dateiname des KI-Auftrags: „260715 KI-Auftrag Mustermann Max Absender Kurzbeschreibung.json"
   (Nutzerwunsch). Das DATUM bleibt vorne – sonst sortiert der Downloads-Ordner alle Aufträge unter „K"
   statt chronologisch; die Auftragsmarke steht direkt dahinter. Ohne erkanntes Datum (inboxRenamedName
   lässt yymmdd dann weg) beginnt der Name mit der Marke. */
function inboxAiJobName(doc){
  const base=inboxRenamedName(doc).replace(/\.[A-Za-z0-9]+$/,'');
  const m=base.match(/^(\d{6})\s+(.+)$/);
  return (m?`${m[1]} KI-Auftrag ${m[2]}`:`KI-Auftrag ${base}`)+'.json';
}
/* Sammel-Auftrag: „260717 KI-Auftrag Posteingang (3 Dokumente).json". Datum = HEUTE (Erstelldatum) –
   ein Stapel hat kein eigenes Schreibendatum. Singular/Plural korrekt („1 Dokument"): vorher stand
   immer „Dokumente", also auch „(1 Dokumente)". */
function inboxAiJobNameAll(n){
  const d=new Date(),p=x=>String(x).padStart(2,'0');
  const yymmdd=`${p(d.getFullYear()%100)}${p(d.getMonth()+1)}${p(d.getDate())}`;
  return `${yymmdd} KI-Auftrag Posteingang (${n} ${n===1?'Dokument':'Dokumente'}).json`;
}
function inboxRenamedName(doc){
  const d=String(doc.receivedDate||'').replace(/-/g,'');
  const yymmdd=d.length===8?d.slice(2):'';
  const parts=[yymmdd,inboxPersonFromCaseLabel(doc.caseLabel),String(doc.sender||'').trim(),inboxLimitWords(doc.shortDesc,3)]
    .map(s=>String(s||'').trim()).filter(Boolean);
  const ext=(String(doc.fileName||'').match(/\.[A-Za-z0-9]+$/)||[''])[0];
  const base=parts.join(' ').replace(/[\\/:*?"<>|]+/g,'').replace(/\s+/g,' ').trim();
  return base?base+ext:(doc.fileName||'dokument');
}

/* --- Lokale (KI-freie) Vorschläge (Nutzerwunsch): Absender, Datum, Kurzbeschreibung und Fall aus
   dem ORIGINAL-DATEINAMEN und – sofern vorhanden – dem OCR-TEXT ableiten. Füllt nur LEERE Felder
   (bzw. das automatische Upload-Datum), damit manuelle/KI-Werte nie überschrieben werden. --- */
function inboxGuessDateFromFilename(name){
  let m=/^(\d{2})(\d{2})(\d{2})(?:\D|$)/.exec(String(name||''));
  if(m){const y=2000+ +m[1],mo=+m[2],d=+m[3];if(mo>=1&&mo<=12&&d>=1&&d<=31)return `${y}-${String(mo).padStart(2,'0')}-${String(d).padStart(2,'0')}`;}
  m=/(\d{4})-(\d{2})-(\d{2})/.exec(String(name||''));if(m)return `${m[1]}-${m[2]}-${m[3]}`;
  m=/(\d{1,2})\.(\d{1,2})\.(\d{4})/.exec(String(name||''));if(m){const d=+m[1],mo=+m[2];if(mo>=1&&mo<=12&&d>=1&&d<=31)return `${m[3]}-${String(mo).padStart(2,'0')}-${String(d).padStart(2,'0')}`;}
  return '';
}
function inboxGuessDateFromOcr(text){
  const t=String(text||'').slice(0,3000);
  let m=/Datum[^0-9]{0,14}(\d{1,2})\.\s?(\d{1,2})\.\s?(\d{2,4})/i.exec(t);
  if(!m)m=/\b(\d{1,2})\.\s?(\d{1,2})\.\s?(\d{4})\b/.exec(t);
  if(m){let y=+m[3];if(y<100)y+=2000;const mo=+m[2],d=+m[1];if(mo>=1&&mo<=12&&d>=1&&d<=31)return `${y}-${String(mo).padStart(2,'0')}-${String(d).padStart(2,'0')}`;}
  m=/\b(\d{4})-(\d{2})-(\d{2})\b/.exec(t);if(m)return `${m[1]}-${m[2]}-${m[3]}`;
  return '';
}
const INBOX_SENDER_HINTS=/(amt|beh[öo]rde|kasse\b|jobcenter|finanzamt|sozialamt|amtsgericht|\bgericht\b|versicherung|krankenkasse|rentenversicherung|sparkasse|\bbank\b|gmbh|mbh|\bag\b|\be\.?\s?v\.?\b|inkasso|stadtverwaltung|gemeinde|landkreis|kreisverwaltung|agentur f[üu]r arbeit|\baok\b|barmer|\bdak\b|techniker krankenkasse|deutsche rentenversicherung|pflegekasse|beitragsservice|stadtwerke|hausverwaltung|jobagentur)/i;
const INBOX_DOCTYPE_HINTS=[/einstellungsbescheid/i,/bewilligungsbescheid/i,/ablehnungsbescheid/i,/änderungsbescheid/i,/aufhebungsbescheid/i,/[a-zäöü]*bescheid/i,/jahreskontoauszug/i,/kontoauszug/i,/mahnbescheid/i,/vollstreckungsbescheid/i,/mahnung/i,/zahlungserinnerung/i,/rechnung/i,/widerspruch/i,/antrag/i,/kündigung/i,/heimvertrag/i,/mietvertrag/i,/mitteilung/i,/attest/i,/gutachten/i,/arztbrief/i,/befund/i,/medikationsplan/i,/pfändung/i,/renteninformation/i,/beitragsbescheid/i];
function inboxGuessSenderFromOcr(text){
  const lines=String(text||'').split(/\r?\n/).map(s=>s.trim()).filter(Boolean).slice(0,20);
  for(const l of lines){if(l.length>=4&&l.length<=70&&INBOX_SENDER_HINTS.test(l)&&!/^(herr|frau|sehr geehrte|an\b)/i.test(l))return l.replace(/\s{2,}/g,' ').trim();}
  return '';
}
// personNames = ALLE Namensbestandteile des zugeordneten Falls (Nachname UND Vorname(n)), z. B.
// ['Mustermann','Max','Moritz']. Sie müssen komplett aus der Kurzbeschreibung fliegen: der Fallname steht
// im Dateinamen ohnehin schon vorne (inboxRenamedName). Wurde früher nur der NACHNAME gefiltert, blieb
// der Vorname in der Kurzbeschreibung stehen → er tauchte doppelt im Titel auf und blieb beim Entfernen
// des Falls als Rest übrig (Nutzerbericht). Auch ein String („Mustermann, Max Moritz") wird akzeptiert.
function inboxGuessShortDesc(name,ocr,personNames){
  let base=String(name||'').replace(/\.[A-Za-z0-9]+$/,'').replace(/^\d{2,8}[\s._-]*/,'');
  let tokens=base.split(/[\s._]+/).filter(Boolean).filter(tok=>/[a-zäöüß]/i.test(tok)&&!/^(19|20)\d{2}$/.test(tok)&&tok.replace(/[^a-zäöüß]/gi,'').length>=3);
  const drop=new Set((Array.isArray(personNames)?personNames:String(personNames||'').split(/[\s,]+/)).map(s=>String(s||'').trim().toLowerCase()).filter(Boolean));
  if(drop.size)tokens=tokens.filter(t=>!drop.has(t.toLowerCase()));
  const desc=inboxLimitWords(tokens.join(' '),3);
  if(desc)return desc;
  for(const re of INBOX_DOCTYPE_HINTS){const m=re.exec(String(ocr||''));if(m)return m[0];}
  return '';
}
function inboxGuessCaseLabel(name,ocr){
  const labels=Array.isArray(inboxCaseLabelsCache)?inboxCaseLabelsCache:[];
  const hay=(String(name||'')+' '+String(ocr||'').slice(0,4000)).toLowerCase();
  for(const label of labels){
    const parts=String(label||'').replace(/\([^)]*\)/g,'').split(',').map(s=>s.trim()).filter(Boolean);
    const last=(parts[0]||'').toLowerCase(),first=(parts[1]||'').toLowerCase();
    if(last&&last.length>=3&&hay.includes(last)){ if(!first||hay.includes(first)||labels.filter(x=>String(x).replace(/\([^)]*\)/g,'').split(',')[0].trim().toLowerCase()===last).length===1)return label; }
  }
  return '';
}
// Füllt leere Felder von doc (in-place). useOcr=true → auch aus doc.ocrText. Liefert true bei Änderung.
function inboxLocalGuess(doc,useOcr){
  if(!doc)return false;
  let changed=false;const name=doc.fileName||'',ocr=useOcr?(doc.ocrText||''):'';
  // Datum: aus Datei (bevorzugt) bzw. OCR – überschreibt das automatische Upload-Datum, aber KEINE
  // vom Nutzer manuell geänderte Datumsangabe (_dateEdited-Marker, siehe __inboxField).
  const gd=inboxGuessDateFromFilename(name)||(useOcr?inboxGuessDateFromOcr(ocr):'');
  if(gd&&gd!==doc.receivedDate&&!doc._dateEdited){doc.receivedDate=gd;changed=true;}
  // Fall zuerst (liefert ALLE Namensbestandteile für die Kurzbeschreibung – Nachname UND Vorname(n),
  // sonst bleibt der Vorname in der Kurzbeschreibung hängen, siehe inboxGuessShortDesc).
  let personNames=[];
  if(!String(doc.caseLabel||'').trim()){const cl=inboxGuessCaseLabel(name,ocr);if(cl){doc.caseLabel=cl;changed=true;}}
  if(doc.caseLabel){personNames=String(doc.caseLabel).replace(/\([^)]*\)/g,'').split(/[\s,]+/).map(s=>s.trim()).filter(Boolean);}
  if(!String(doc.shortDesc||'').trim()){const sd=inboxGuessShortDesc(name,ocr,personNames);if(sd){doc.shortDesc=sd;changed=true;}}
  if(useOcr&&!String(doc.sender||'').trim()){const s=inboxGuessSenderFromOcr(ocr);if(s){doc.sender=s;changed=true;}}
  return changed;
}

/* --- Upload --- */
window.__inboxUpload=async function(input){
  const files=[...(input.files||[])];
  input.value='';
  if(!files.length)return;
  const uploadedNames=new Set(files.map(f=>f.name));
  const today=new Date(),pad=n=>String(n).padStart(2,'0');
  const iso=`${today.getFullYear()}-${pad(today.getMonth()+1)}-${pad(today.getDate())}`;
  let ok=0;
  for(const f of files){
    if(inboxIsLocal()){
      const doc={id:inboxNewId(),fileName:f.name,mimeType:f.type,size:f.size,inboxDate:iso,caseLabel:'',sender:'',shortDesc:'',receivedDate:iso,summary:'',ocrText:'',aiNotes:'',suggestions:[],frist:null,status:'neu'};
      inboxDocs.unshift(doc);
      inboxLocalFiles[doc.id]=f;
      ok++;
    }else{
      try{
        if(f.size>25*1024*1024){toast(`„${f.name}“ ist größer als 25 MB - übersprungen.`);continue}
        const res=await fetch('/api/inbox',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({fileName:f.name,mimeType:f.type,dataBase64:await fileToBase64(f),receivedDate:iso,inboxDate:iso})});
        if(res.ok)ok++;else toast(`„${f.name}“ konnte nicht hochgeladen werden.`);
      }catch(_e){toast(`„${f.name}“ konnte nicht hochgeladen werden.`);}
    }
  }
  if(inboxIsLocal()){try{window.saveBueroLocal()}catch(_e){}}
  // Lokale (KI-freie) Vorschläge direkt aus dem Dateinamen (Datum/Kurzbeschreibung/Fall), noch vor OCR.
  try{
    await inboxLoad();
    try{inboxCaseLabelsCache=await inboxCaseLabels();}catch(_e){}
    for(const doc of inboxDocs){if(doc&&uploadedNames.has(doc.fileName)&&!doc.ocrText){if(inboxLocalGuess(doc,false)){try{await inboxPersist(doc);}catch(_e){}}}}
  }catch(_e){}
  await renderInboxModal();
  if(ok)toast(`${ok} Datei(en) in den Posteingang übernommen.`);
};

/* --- OCR + KI-Analyse --- */
// Excel-Wertelisten der Falldokumentation (aus dem "Daten"-Blatt, siehe dokuBuildSuggestions) -
// genutzt als Schema-Enums + Prompt-Vorgaben, damit die KI VOLLSTAENDIGE Doku-Eintraege liefert
// (Nutzerwunsch: kein zweiter KI-Durchlauf im Falldokumentations-Modul mehr noetig).
function inboxDokuVocab(){
  const v=window.__dokuSuggestions||{};
  const ok=k=>Array.isArray(v[k])&&v[k].length?v[k]:null;
  return {actorGroup:ok('actorGroup'),actor:ok('actor'),type:ok('type'),detail:ok('detail'),contactType:ok('contactType')};
}
// Dokumentarten der Anwendung (REPORTS-Titel) fuer die "Zu erstellende Dokumente"-Vorschlaege -
// Freidokument steht vorn (Standard fuer freie Schreiben wie Widersprueche/Antraege/Mitteilungen).
function inboxDocTypes(){
  const titles=(typeof REPORTS!=='undefined'&&Array.isArray(REPORTS)?REPORTS:[]).map(r=>r&&r.title).filter(Boolean);
  if(!titles.length)return ['Freidokument'];
  return ['Freidokument',...titles.filter(t=>t!=='Freidokument')];
}
async function inboxEnsureDokuVocab(){
  if(inboxDokuVocab().type)return;
  try{if(typeof window.dokuBuildSuggestions==='function')await window.dokuBuildSuggestions()}catch(_e){}
  if(inboxDokuVocab().type)return;
  // Online ohne geoeffneten Fall: Blanko-Vorlage laden (enthaelt das "Daten"-Blatt) - der Aufruf
  // baut die Listen ueber den in loadBlankTemplatesIntoArchives ergaenzten Hook gleich mit auf.
  if(!inboxIsLocal()&&window.__onlineCaseSync&&typeof window.__onlineCaseSync.loadBlankTemplates==='function'){
    try{await window.__onlineCaseSync.loadBlankTemplates()}catch(_e){}
  }
}
// D45: Auch der Fallbeginn baut sein KI-Schema mit diesem Baustein. Er liegt in diesem IIFE,
// deshalb hier nach aussen reichen - eine Quelle fuer beide Wege statt zweier Schemata.
function goalDecisionChangeSchema(){
  const str={type:'string'};
  return {type:'array',items:{type:'object',additionalProperties:false,
    required:['mode','entryType','targetId','targetTitle','title','description','area','status','priority','responsible','targetDate','reviewDate','source','progress','favorite','smart','decision','reason'],
    properties:{
      mode:{type:'string',enum:['neu','aenderung','loeschen']},
      entryType:{type:'string',enum:['wish','goal','need','measure','decision','review']},
      targetId:str,targetTitle:str,title:str,description:str,area:str,status:str,priority:str,
      responsible:str,targetDate:str,reviewDate:str,source:str,progress:{type:'number'},
      favorite:{type:'boolean'},
      smart:{type:'object',additionalProperties:false,
        required:['formulation','specific','measurable','attractive','realistic','timeBound'],
        properties:{formulation:str,specific:str,measurable:str,attractive:str,realistic:str,timeBound:str}},
      decision:{type:'object',additionalProperties:false,
        required:['question','will','options','support','result','reasoning','decisionDate'],
        properties:{question:str,will:str,options:str,support:str,result:str,reasoning:str,decisionDate:str}},
      reason:str
    }
  }};
}
window.__gdpChangeSchema=goalDecisionChangeSchema;
function inboxSchema(){
  // WICHTIG: OpenAIs Responses-API mit strict:true verlangt additionalProperties:false an JEDEM
  // Objekt und dass required ALLE properties-Schluessel enthaelt (gleiches Muster wie alle anderen
  // Schemas der App, z.B. accAiDocumentSchemaV1575). Die urspruengliche, teil-optionale Fassung
  // wurde von OpenAI mit 400 abgelehnt - die KI-Analyse schlug dadurch komplett fehl (gemeldeter
  // Bug "keinerlei Vorschläge"). Unbekannte Werte liefert das Modell als leeren String (Prompt
  // sagt ausdruecklich "leer lassen"), inboxNormalizeSuggestions filtert leere Eintraege.
  const str={type:'string'};
  // dokuEntries: enum erzwingt strukturell exakte Werte aus den Excel-Vorgabelisten (dasselbe
  // Muster wie dokuAiSuggest im Falldokumentations-Modul); ohne geladene Listen freier String.
  const v=inboxDokuVocab();
  const es=list=>list?{type:'string',enum:list}:str;
  // Multi-Feld-Änderung je Themenkomplex (Nutzerwunsch): pro Zeile ein Themenkomplex mit einer oder
  // mehreren Feldänderungen (alt->neu). path = erlaubter Stammdaten-Pfad (siehe INBOX_STAMM_CATALOG).
  const fieldChange={type:'object',additionalProperties:false,required:['path','label','oldValue','newValue'],properties:{path:str,label:str,oldValue:str,newValue:str}};
  return {type:'object',additionalProperties:false,
    required:['caseLabel','sender','shortDesc','receivedDate','summary','retention','frist','genehmigung','events','todos','followUps','dokuEntries','personalContacts','goalDecisionChanges','documentsToCreate','stammdatenChanges','contactChanges','taskAreaChanges','schuldenChanges','fristChanges','vorsorgeChanges','genehmigungChanges','actions'],
    properties:{
      caseLabel:str,sender:str,shortDesc:str,receivedDate:str,summary:str,
      retention:{type:'object',additionalProperties:false,required:['paper','digital','reason'],properties:{paper:{type:'string',enum:['erforderlich','nicht_erforderlich']},digital:{type:'string',enum:['aufbewahren','nicht_noetig']},reason:str}},
      frist:{type:'object',additionalProperties:false,required:['type','reason'],properties:{type:{type:'string',enum:['widerspruch','antrag','keine']},reason:str}},
      genehmigung:{type:'object',additionalProperties:false,required:['pflichtig','art','vorgang','reason'],properties:{pflichtig:{type:'string',enum:['ja','nein','unklar']},art:str,vorgang:str,reason:str}},
      /* 2026-07-26: Bis hierher gab es nur das skalare Objekt darueber (Klassifikation fuer die
         Banner-Leiste). Die Plan-Leiste bietet "Genehmigung" aber als eigene Vorschlagszeile an
         und inboxCardHTML kennt die Gruppe - ohne dieses Array blieb sie nach jeder KI-Analyse
         leer und musste von Hand gefuellt werden. */
      genehmigungChanges:{type:'array',items:{type:'object',additionalProperties:false,
        required:['mode','art','vorgang','status','reason'],
        properties:{mode:{type:'string',enum:['neu','aenderung','loeschen']},art:str,vorgang:str,
          status:{type:'string',enum:['erwogen','beantragt','genehmigt','abgelehnt','erledigt','nicht_erforderlich']},
          reason:str}}},
      // allDay/endTime/onlineUrl nachgezogen: die Termin-Zeile kann das längst, die KI konnte es nicht.
      events:{type:'array',items:{type:'object',additionalProperties:false,required:['title','date','time','endTime','allDay','location','onlineUrl','note'],properties:{title:str,date:str,time:str,endTime:str,allDay:{type:'string',enum:['ja','nein']},location:str,onlineUrl:str,note:str}}},
      todos:{type:'array',items:{type:'object',additionalProperties:false,required:['title','dueDate','priority','note'],properties:{title:str,dueDate:str,priority:{type:'string',enum:['high','normal','low']},note:str}}},
      followUps:{type:'array',items:{type:'object',additionalProperties:false,required:['title','dueDate','priority','note','reason'],properties:{title:str,dueDate:str,priority:{type:'string',enum:['high','normal','low']},note:str,reason:str}}},
      dokuEntries:{type:'array',items:{type:'object',additionalProperties:false,required:['actorGroup','actor','type','detail','contactType','freeDetail','note'],properties:{actorGroup:es(v.actorGroup),actor:es(v.actor),type:es(v.type),detail:es(v.detail),contactType:es(v.contactType),freeDetail:str,note:str}}},
      personalContacts:{type:'array',items:{type:'object',additionalProperties:false,required:['date','art','note'],properties:{date:str,art:str,note:str}}},
      goalDecisionChanges:goalDecisionChangeSchema(),
      documentsToCreate:{type:'array',items:{type:'object',additionalProperties:false,required:['docType','title','reason'],properties:{docType:{type:'string',enum:inboxDocTypes()},title:str,reason:str}}},
      // Vorschläge, Stammdaten des Falls zu ändern (Nutzerwunsch). Je Eintrag ein Themenkomplex mit
      // gebündelten Feldänderungen (alt->neu). section='' = skalare Felder (setPath); 'benefits'/'insurances'
      // = neuer Listeneintrag (mode='neu'); mode='aenderung' = bestehende Felder ändern.
      // section-enum wird aus INBOX_SECTION_FIELDS ABGELEITET (vorher handgepflegte Zwillingsliste –
      // der Prompt leitet an derselben Stelle schon ab; eine neue Sektion wäre hier sonst vergessen worden).
      // mode 'loeschen' ergänzt: den zu löschenden Eintrag wählt der NUTZER in der Zeile (kein Auto-Ziel).
      stammdatenChanges:{type:'array',items:{type:'object',additionalProperties:false,required:['topic','section','mode','fields','reason'],properties:{topic:str,section:{type:'string',enum:['',...Object.keys(INBOX_SECTION_FIELDS)]},mode:{type:'string',enum:['aenderung','neu','loeschen']},fields:{type:'array',items:fieldChange},reason:str}}},
      // Vorschläge fürs Adressverzeichnis: neuer Kontakt (Absender noch nicht im Fall) oder Änderung.
      // target (Fall-/Büro-Adressbuch), status und mode 'loeschen' nachgezogen – die Kontakt-Zeile kann
      // das alles, im Schema fehlte es. Den konkreten Kontakt bei aenderung/loeschen wählt der Nutzer.
      contactChanges:{type:'array',items:{type:'object',additionalProperties:false,required:['mode','target','status','category','role','salutation','firstName','lastName','institution','street','house','postal','city','phone','mobile','email','fax','fileNumber','reason'],properties:{mode:{type:'string',enum:['neu','aenderung','loeschen']},target:{type:'string',enum:['fall','buero']},status:{type:'string',enum:['Aktiv','Beendet']},category:str,role:str,salutation:str,firstName:str,lastName:str,institution:str,street:str,house:str,postal:str,city:str,phone:str,mobile:str,email:str,fax:str,fileNumber:str,reason:str}}},
      // Aufgabenkreise/Betreuungsumfang (Nutzerwunsch): Erweiterung ODER Kürzung wird nur über die
      // vollständige RESULTIERENDE Liste abgebildet (sonst nicht eindeutig). propose='ja' + areas =
      // die komplette gewünschte Liste (bestehende, die bleiben, PLUS neue, OHNE gestrichene), je mit
      // Einwilligungsvorbehalt. propose='nein' + leeres areas, wenn der Brief nichts daran ändert.
      taskAreaChanges:{type:'object',additionalProperties:false,required:['propose','reason','areas'],properties:{propose:{type:'string',enum:['ja','nein']},reason:str,areas:{type:'array',items:{type:'object',additionalProperties:false,required:['name','consentReservation'],properties:{name:str,consentReservation:{type:'string',enum:['ja','nein']}}}}}},
      // Schuldenregulierung (Inkasso-/Gläubigerschreiben): neue Schuld anlegen. Beträge als Zahl mit
      // Punkt; status offen/ratenzahlung/pausiert/erledigt; ratenintervall monatlich/… ; iban des Gläubigers.
      schuldenChanges:{type:'array',items:{type:'object',additionalProperties:false,required:['glaeubiger','kategorie','aktenzeichen','hauptforderung','mahnkosten','ratenhoehe','ratenintervall','status','forderungsbeginn','verwendungszweck','iban','reason'],properties:{glaeubiger:str,kategorie:str,aktenzeichen:str,hauptforderung:str,mahnkosten:str,ratenhoehe:str,ratenintervall:{type:'string',enum:['täglich','wöchentlich','14-tägig','monatlich','vierteljährlich','halbjährlich','jährlich']},status:{type:'string',enum:['offen','ratenzahlung','pausiert','erledigt']},forderungsbeginn:str,verwendungszweck:str,iban:str,reason:str}}},
      // Fristen als bearbeitbare Vorschläge (NEBEN der unter „frist" erfassten Widerspruchs-/Antragsfrist):
      // Berichts-/Behörden-/Gesundheits-/Steuerfristen usw. category aus der festen Liste.
      fristChanges:{type:'array',items:{type:'object',additionalProperties:false,required:['title','category','institution','baseDate','dueDate','note'],properties:{title:str,category:{type:'string',enum:INBOX_FRIST_CATS.map(c=>c[0])},institution:str,baseDate:str,dueDate:str,note:str}}},
      // Vorsorge & persönliche Verfügungen (caseData.provisions, objekt-keyed): fehlte bisher komplett –
      // die Zeile gab es im Posteingang, die KI konnte sie nicht vorschlagen. provKind/status aus den
      // festen Listen (Spiegel von PROVISION_TYPES_V156); leerer status = kein Vorschlag.
      vorsorgeChanges:{type:'array',items:{type:'object',additionalProperties:false,required:['provKind','status','fileNumber','reason'],properties:{provKind:{type:'string',enum:INBOX_VORSORGE_TYPES.map(t=>t[0])},status:{type:'string',enum:INBOX_VORSORGE_STATUS_OPTS},fileNumber:str,reason:str}}},
      // Aktionen (Fälle/Büro): actionKey aus INBOX_ACTIONS abgeleitet. „felder" (Schlussaudit-Fund,
      // Nutzeranspruch „zuverlässig mit Inhalten füllen"): vorher lieferte die KI nur note/reason und
      // die Eingabemaske wurde bloß heuristisch aus Dateiname/Datum vorbelegt – obwohl der Brief
      // Betrag, RE-Nummer, Kennzeichen oder den Namen des neuen Betreuten klar nennt. Schlüssel und
      // Auswahlwerte werden aus INBOX_ACTION_FIELDS ABGELEITET (keine Zwillingsliste); vehicle/driver
      // sind interne IDs, die die KI nicht kennen kann → wählt der Nutzer, hier ausgeschlossen.
      // OpenAI-strict verlangt ALLE Schlüssel in required → nicht passende Felder liefert das Modell
      // als "" (der Prompt sagt das ausdrücklich); die Übernahme filtert auf die zur Aktion
      // gehörenden, gültigen Werte (inboxActionFelderMerge).
      actions:{type:'array',items:{type:'object',additionalProperties:false,required:['actionKey','note','reason','felder'],properties:{actionKey:{type:'string',enum:Object.keys(INBOX_ACTIONS)},note:str,reason:str,felder:(()=>{
        const props={},req=[];
        Object.values(INBOX_ACTION_FIELDS).forEach(list=>list.forEach(fd=>{
          if(fd.type==='vehicle'||fd.type==='driver'||props[fd.key])return;
          req.push(fd.key);
          props[fd.key]=fd.options?{type:'string',enum:['',...fd.options.map(o=>o[0])]}:str;
        }));
        return {type:'object',additionalProperties:false,required:req,properties:props};
      })()}}}
    }};
}
// Erlaubte skalare Stammdaten-Pfade für KI-Vorschläge (Whitelist; unbekannte Pfade werden bei der
// Übernahme verworfen). Deckt die genannten Themen ab (Pflege/Schwerbehinderung/Kontaktdaten/
// Versicherung/Gericht). Für NEUE Leistungen/Versicherungen dienen die Listen-Sektionen benefits/insurances.
// Vollständiger Katalog ALLER editierbaren skalaren Stammdatenfelder (Nutzerwunsch: alle Felder).
// Quelle = die aktiven Editor-Felder (fieldV156) + die Telefon-Splitfelder. BEWUSST NICHT enthalten:
// abgeleitete Felder (health.insurer/insuranceNumber/insuranceType, health.marksText) - deren Werte
// werden aus den Listen (insurances) bzw. dem Merkzeichen-Array neu berechnet; ein direkter Patch würde
// überschrieben. Versicherungen daher über section='insurances', Merkzeichen über die Chips im Editor.
// WICHTIG (Audit 2026-07): Nur ECHTE Speicherschlüssel, die valueAt()/Berichte/Exporte tatsächlich
// lesen. Anzeige-Pfade der Fall-Review (fieldV156) wie person.streetOnly/houseNumber/postalCode sind
// reine Lese-Mappings – ein direktes Setzen dieser Pfade ist WIRKUNGSLOS (valueAt liest person.street/
// house/postal). Deshalb hier die echten Schlüssel. Telefon/Mobil/Fax existieren in mehreren, nicht
// deckungsgleichen Repräsentationen (kombiniert vs. Vorwahl/Nummer) und werden bewusst NICHT skalar
// vorgeschlagen (Kontaktänderungen laufen über die Adressverzeichnis-/Kontaktvorschläge). Gericht-
// ADRESSfelder (care.court*) füllt matchCourtAddress automatisch aus dem Adressbuch – ein Posteingang-
// Setzen würde beim nächsten Import/Ableiten überschrieben, daher hier ausgeschlossen.
const INBOX_STAMM_CATALOG=[
  // Person – Stammdaten
  ['person.title','Titel'],['person.firstName','Vorname'],['person.lastName','Nachname'],['person.birthName','Geburtsname'],
  ['person.birthDate','Geburtsdatum'],['person.birthPlace','Geburtsort'],['person.birthCountry','Geburtsland'],
  ['person.gender','Geschlecht'],['person.nationality','Nationalität 1'],['person.nationality2','Nationalität 2'],
  ['person.maritalStatus','Familienstand'],['person.maritalSince','Familienstand seit'],['person.religion','Religion'],
  // Anschrift der betreuten Person (echte Schlüssel; valueAt bildet streetOnly/houseNumber/postalCode darauf ab)
  ['person.street','Straße'],['person.house','Hausnummer'],['person.houseLetter','Hausbuchstabe'],
  ['person.postal','PLZ'],['person.city','Ort'],['person.postbox','Postfach'],['person.country','Land'],
  ['person.institution','Einrichtung / Institution'],['person.email','E-Mail'],['person.address','Vollständige Anschrift'],
  // Betreuungsverfahren / Behörde (ohne Gericht-Adressfelder: die verwaltet matchCourtAddress automatisch)
  ['care.startDate','Betreuung seit'],['care.endDate','Betreuungsende'],['care.orderDate','Beschluss vom'],
  ['care.requestDate','eA vom'],['care.handoverDate','Übergabe Geschäftsstelle'],['care.reportPeriod','Berichtszeitraum'],
  ['care.fileNumber','Aktenzeichen Gericht'],['care.nextAccountingDue','Nächste Rechnungslegung fällig am'],
  ['care.authorityName','Betreuungsbehörde'],['care.authorityCity','Ort der Behörde'],['care.authorityFileNumber','Aktenzeichen Behörde'],
  // Gesundheit (skalare Felder)
  ['health.careLevel','Pflegegrad'],['health.disabilityDegree','Grad der Behinderung (GdB)'],['health.copaymentExemptionYear','Zuzahlungsbefreiung (Jahr)'],
  ['health.valueStamp','Wertmarke'],
  ['healthInfo.bloodType','Blutgruppe'],['healthInfo.allergies','Allergien / Unverträglichkeiten'],['healthInfo.diagnosesNotes','Diagnosen (Notizen)'],['healthInfo.notes','Gesundheit – Notizen'],
  // Wohnen / Unterkunft
  ['accommodation.type','Unterkunftsart'],['accommodation.monthlyCost','Miete/Unterbringung'],['accommodation.serviceCosts','Nebenkosten'],
  ['accommodation.electricityCosts','Stromkosten'],['accommodation.gasCosts','Gaskosten'],['accommodation.heating','Heizung'],['accommodation.hotWaterPreparation','Warmwasseraufbereitung']
];
/* NUR-LESEN-Felder für die Vergleichsbasis (Nutzerfrage „fehlen der KI noch Daten?" – ja, diese hier).
   Der Katalog oben schloss sie zu Recht aus, aber aus einem SCHREIB-Grund: sie werden aus anderen
   Quellen neu berechnet, ein direkter Patch würde überschrieben. Er steuerte aber zugleich das LESEN –
   dadurch war die KI für Fakten blind, die sie zur Zuordnung und Dublettenprüfung braucht (gemessen:
   in allen 4 befüllten Fällen gesetzt). Die Trennung löst genau das: hier sichtbar, aber NICHT als
   Ziel für stammdatenChanges angeboten. Änderungen laufen weiter über den richtigen Kanal
   (Versicherung → section='insurances', Merkzeichen → Chips im Editor, Gericht → Adressbuch). */
const INBOX_STAMM_READONLY=[
  // Gericht: matchCourtAddress füllt das aus dem Adressbuch. Der NAME ist ein starkes Zuordnungsmerkmal
  // für Gerichtspost – das Aktenzeichen allein reicht nicht, wenn der Brief keins nennt.
  ['care.courtName','Betreuungsgericht'],['care.courtCity','Ort des Gerichts'],
  // Krankenkasse: wird aus der insurances-Liste abgeleitet. Die Versichertennummer ist der stärkste
  // Zuordnungsschlüssel für Kassenpost und stand in KEINER gelesenen Liste (gemessen).
  ['health.insurer','Krankenversicherung'],['health.insuranceNumber','Versicherungsnummer'],['health.insuranceType','Versicherungsart'],
  // Merkzeichen: health.marksText wird aus dem Array health.marks berechnet (join', ').
  ['health.marksText','Merkzeichen'],
  ['health.copayExemption','Zuzahlungsbefreiung (Status)'],
  ['person.salutation','Anrede'],
  ['budget.type','Verfügungsbudget (Art)'],['budget.amount','Verfügungsbudget (Betrag)'],['budget.method','Verfügungsbudget (Bereitstellung)']
];
// Nur-Lesen-Felder, die ARRAYS sind – als Skalar würden sie „[object Object]" bzw. beim Schreiben eine
// Liste durch Text ersetzen. Deshalb eigener Renderer und erst recht kein Katalog-Eintrag.
const INBOX_STAMM_READONLY_ARR=[
  ['health.marks','Merkzeichen (Einzelwerte)'],['person.nationalities','Staatsangehörigkeiten']
];
// Array-Sektionen (mode='neu' = neuer Listeneintrag): erlaubte Eintrags-Felder je Sektion (kanonische
// Feldnamen, siehe Modul-Editoren) + Anzeige-Label für das Vorschlags-Badge. Der Prompt listet die
// Felder je Sektion; die Übernahme baut den Eintrag aus genau diesen Feldern.
const INBOX_SECTION_FIELDS={
  benefits:['category','basis','benefitName','applicationDate','validUntil','provider','fileNumber'],
  insurances:['type','institution','number','details'],
  handkasse:['date','type','recipient','purpose','category','amount'],
  'assets.begin':['category','details','institution','amount'],
  'assets.end':['category','details','institution','amount'],
  'assets.debtsBegin':['category','details','institution','amount'],
  'assets.debtsEnd':['category','details','institution','amount'],
  'livelihood.income':['category','description','provider','frequency','total','monthly'],
  'livelihood.expenses':['category','description','creditor','frequency','total','monthly','status'],
  'healthInfo.diagnoses':['icd','text','since'],
  'healthInfo.medications':['name','dose','schedule'],
  'healthInfo.doctors':['name','field','phone','email'],
  'healthInfo.emergency':['name','relation','phone','email'],
  'healthInfo.appointments':['doctor','reason','from','to','note','recommendation'],
  'healthInfo.hospital':['clinic','reason','from','to','note','recommendation'],
  'healthInfo.procedures':['procedure','doctor','from','to','note','recommendation'],
  // Personenbezogene Listen aus dem Stammdaten-Review (arrayDefsV156): identifiers/banks/
  // assetManagement/socialNetwork. Kanonische Schlüssel; abgeleitete Felder (bankName/accountHolder,
  // fullName/address) füllt der Finalizer (INBOX_SECTION_FINALIZE).
  identifiers:['type','number','validUntil','status'],
  banks:['type','institution','iban','bic','bankName','accountHolder'],
  assetManagement:['type','amount','method'],
  socialNetwork:['role','detail','salutation','title','firstName','lastName','institution','street','house','postal','city','phone','mobile','email','status']
};
const INBOX_SECTION_LABELS={
  // ACHTUNG: Das sind ORTE (Zielbereich-Auswahl), keine Aktionen – die Aktion steht im zweiten Select
  // daneben (Neu/Ändern/Löschen). Deshalb neutrale Substantive: „Neue Sozialleistung" + Aktion „Neu"
  // las sich doppelt, „Neue/geänderte Versicherung" + Aktion „Löschen" sogar widersprüchlich.
  benefits:'Sozialleistung',insurances:'Versicherung',handkasse:'Kassenbuch-Buchung',
  'assets.begin':'Vermögenswert (Anfangsvermögen)','assets.end':'Vermögenswert (Abschlussvermögen)',
  'assets.debtsBegin':'Schuld (Anfang)','assets.debtsEnd':'Schuld (Ende)',
  'livelihood.income':'Einnahme (Lebensunterhalt)','livelihood.expenses':'Ausgabe (Lebensunterhalt)',
  'healthInfo.diagnoses':'Diagnose','healthInfo.medications':'Medikament','healthInfo.doctors':'Arzt / Behandler','healthInfo.emergency':'Notfallkontakt',
  'healthInfo.appointments':'Arzttermin','healthInfo.hospital':'Krankenhausaufenthalt / Pflegeleistung','healthInfo.procedures':'Operation / Eingriff / Behandlung',
  identifiers:'Ausweis / Kennung',banks:'Bankverbindung',assetManagement:'Vermögensverwaltung',socialNetwork:'Person im Umfeld'
};
const INBOX_SECTION_SET=new Set(Object.keys(INBOX_SECTION_FIELDS));
const INBOX_STAMM_PATHS=new Set(INBOX_STAMM_CATALOG.map(x=>x[0]));
// Beschriftete Feld-Definitionen je Listen-Sektion für das HAND-Formular im Posteingang (Label +
// Eingabetyp). Reihenfolge/Schlüssel = die kanonischen Feldnamen aus INBOX_SECTION_FIELDS; hier
// zusätzlich Label + Typ (text|date|num|select) für eine echte Eingabemaske statt roher Pfadeingabe.
// type 'select' → options-Liste. Muss deckungsgleich zu INBOX_SECTION_FIELDS (Allow-List) sein.
const INBOX_SECTION_FIELDDEFS={
  benefits:[['category','Art (z. B. Grundsicherung)'],['benefitName','Leistung'],['provider','Träger / Stelle'],['fileNumber','Aktenzeichen'],['applicationDate','Antragsdatum','date'],['validUntil','Gültig bis','date'],['basis','Rechtsgrundlage']],
  insurances:[['type','Art (z. B. Krankenversicherung)'],['institution','Versicherer / Kasse'],['number','Versichertennummer'],['details','Details']],
  handkasse:[['date','Datum','date'],['type','Art','select',[['ausgabe','Ausgabe'],['einnahme','Einnahme']]],['recipient','Empfänger / Einzahler'],['purpose','Verwendungszweck'],['category','Kategorie'],['amount','Betrag (€)','num']],
  'assets.begin':[['category','Kategorie (z. B. Girokonto)'],['details','Bezeichnung / Details'],['institution','Institut / Bank'],['amount','Betrag (€)','num']],
  'assets.end':[['category','Kategorie (z. B. Girokonto)'],['details','Bezeichnung / Details'],['institution','Institut / Bank'],['amount','Betrag (€)','num']],
  'assets.debtsBegin':[['category','Kategorie (z. B. Kredit)'],['details','Bezeichnung / Details'],['institution','Gläubiger / Institut'],['amount','Betrag (€)','num']],
  'assets.debtsEnd':[['category','Kategorie (z. B. Kredit)'],['details','Bezeichnung / Details'],['institution','Gläubiger / Institut'],['amount','Betrag (€)','num']],
  'livelihood.income':[['category','Kategorie (z. B. Rente)'],['description','Bezeichnung'],['provider','Zahler / Träger'],['frequency','Intervall'],['total','Gesamt (€)','num'],['monthly','Monatlich (€)','num']],
  'livelihood.expenses':[['category','Kategorie (z. B. Miete)'],['description','Bezeichnung'],['creditor','Empfänger / Gläubiger'],['frequency','Intervall'],['total','Gesamt (€)','num'],['monthly','Monatlich (€)','num'],['status','Status']],
  'healthInfo.diagnoses':[['icd','ICD-Code'],['text','Diagnose'],['since','seit','date']],
  'healthInfo.medications':[['name','Medikament'],['dose','Dosis'],['schedule','Einnahmeschema']],
  'healthInfo.doctors':[['name','Name'],['field','Fachrichtung'],['phone','Telefon'],['email','E-Mail']],
  'healthInfo.emergency':[['name','Name'],['relation','Beziehung'],['phone','Telefon'],['email','E-Mail']],
  'healthInfo.appointments':[['doctor','Arzt'],['reason','Anlass'],['from','Datum','date'],['to','bis (optional)','date'],['note','Notiz'],['recommendation','Ärztliche Empfehlung']],
  'healthInfo.hospital':[['clinic','Klinik'],['reason','Grund'],['from','Aufnahme','date'],['to','Entlassung','date'],['note','Notiz'],['recommendation','Ärztliche Empfehlung']],
  'healthInfo.procedures':[['procedure','Eingriff'],['doctor','Arzt'],['from','Datum','date'],['to','bis (optional)','date'],['note','Notiz'],['recommendation','Ärztliche Empfehlung']],
  identifiers:[['type','Art (z. B. Personalausweis)','combo','sd_idart'],['number','Nummer'],['validUntil','Gültig bis','date'],['status','Status']],
  banks:[['type','Kontoart'],['institution','Institut / Bank'],['iban','IBAN'],['bic','BIC'],['bankName','Bankname'],['accountHolder','Kontoinhaber']],
  assetManagement:[['type','Verfügungsart (z. B. Taschengeld)'],['amount','Betrag (€)','num'],['method','Bereitstellung über']],
  socialNetwork:[['role','Rolle (z. B. Angehörige)'],['detail','Rollendetail'],['salutation','Anrede'],['title','Titel'],['firstName','Vorname'],['lastName','Nachname'],['institution','Institution'],['street','Straße'],['house','Hausnr.','combo','sd_hausnummer'],['postal','PLZ'],['city','Ort'],['phone','Telefon'],['mobile','Mobil'],['email','E-Mail'],['status','Status']]
};
// Modul-Registry für die „Schritt planen"-Leiste des Posteingangs. Jeder Eintrag ist ein Button;
// group ordnet ihn einer Beschriftungs-Gruppe zu. kind = Vorschlagsart; section = Vorbelegung für die
// Listen-Sektion (nur kind='stammdaten'); scalar=true → skalares Stammdatenfeld statt Liste.
// sections=[...] → die im Zeilen-Auswahlmenü zulässigen Sektionen dieses Moduls.
const INBOX_PLAN_GROUPS=[
  ['stamm','Stammdaten & Betreuung'],
  ['finanz','Finanzen & Recht'],
  ['gesundheit','Gesundheit'],
  ['wille','Bedarfe & Wille'],
  ['verlauf','Verlauf, Kontakt & Dokumente'],
  ['faelle','Fälle'],
  ['buero','Büro']
];
// Büroweite / fall-lebenszyklus-Aktionen (Nutzerwunsch). Jede Aktion öffnet das zuständige Modul –
// mit Modus-Umschalter „Direkt umsetzen" ⟷ „Vorbereiten". Standard: interne Aktionen (bleiben im
// Büro) → direkt; Aktionen, die ein Dokument erzeugen/nach außen gehen (Betreuungsübersicht, Versand)
// → vorbereiten (Dokument vorbereiten, NICHT automatisch senden). caseScoped = braucht einen Fall.
const INBOX_ACTIONS={
  'case.new':{label:'Neuen Fall anlegen',outward:false,caseScoped:false,defaultMode:'direkt',open:()=>{try{(window.__onlineCaseSync&&window.__onlineCaseSync.create)?window.__onlineCaseSync.create():(window.__onlineCaseSync&&window.__onlineCaseSync.openAdmin&&window.__onlineCaseSync.openAdmin());}catch(_e){}}},
  'case.archive':{label:'Fall archivieren',outward:false,caseScoped:true,defaultMode:'direkt',open:()=>{try{window.__onlineCaseSync&&window.__onlineCaseSync.openAdmin&&window.__onlineCaseSync.openAdmin();}catch(_e){}}},
  // Betreuungsübersicht ist BÜROWEIT (Gesamtliste aller Fälle, Halbjahresmeldung) – öffnet immer dieselbe
  // Tabelle unabhängig vom geöffneten Fall. Daher caseScoped:false (Badge „Büro-Aktion", kein
  // irreführender „richtigen Fall öffnen"-Hinweis); in der Plan-Leiste bleibt sie aber bewusst unter
  // „Fälle" gruppiert (Nutzerwunsch). directOpen: zeigt im Kasten einen Direkt-Öffnen-Button.
  'case.uebersicht':{label:'Betreuungsübersicht vorbereiten',outward:true,caseScoped:false,directOpen:true,defaultMode:'vorbereiten',open:()=>{try{window.openBetreuungsuebersichtModal&&window.openBetreuungsuebersichtModal();}catch(_e){}}},
  /* Archivliste (Nutzerwunsch): Übersicht der ARCHIVIERTEN (beendeten) Betreuungen – das Modul gibt es
     bereits (openCaseArchiveModal, exportiert als __onlineCaseSync.openArchive ~25603). Büroweit, also
     caseScoped:false; sie zeigt nur an (kein Dokument, kein Versand) → outward:false, defaultMode
     'direkt' + directOpen wie bei case.uebersicht.
     NUR ONLINE: die Liste speist sich aus serverCases.filter(archived) – im Lokal-Modus gibt es keine
     Archivierung von Fällen (caseRegistry kennt das Flag, aber keine UI dafür, s. ~22754). Deshalb hier
     ein ehrlicher Hinweis statt eines ins Leere laufenden Klicks. */
  'case.archivliste':{label:'Archivliste öffnen',outward:false,caseScoped:false,directOpen:true,defaultMode:'direkt',open:()=>{
    try{
      if(typeof window.isBueroLocalMode==='function'&&window.isBueroLocalMode()){toast('Die Archivliste gibt es nur im Online-Modus – im Lokal-Modus werden Fälle nicht archiviert.');return;}
      if(window.__onlineCaseSync&&typeof window.__onlineCaseSync.openArchive==='function')window.__onlineCaseSync.openArchive();
      else toast('Archivliste nicht verfügbar.');
    }catch(_e){}
  }},
  // 'case.versand' (Versand vorbereiten) wurde ENTFERNT (Nutzerentscheidung 2026-07-17): Der Versand-
  // Dialog nimmt kein Dokument als Parameter (er liest die globale currentReport), und einen bestimmten
  // Archiv-/Speicherstand zu versenden gibt es gar nicht – die Aktion konnte daher nur „irgendein Menü"
  // öffnen und war ohne Mehrwert. Falls sie je zurückkommt: openExportDialog müsste eine reportId
  // annehmen und das Archiv einen nicht-destruktiven Versand-Pfad bekommen (heute nur
  // applyArchiveById = überschreibt das laufende Dokument, oder Archiv als Komponente im Modus
  // „kombiniert"). Alte gespeicherte Vorschläge mit actionKey 'case.versand' fangen Render (def||{})
  // und Apply ('Unbekannte Aktion.') ab.
  'buero.finance':{label:'Finanzen',outward:false,caseScoped:false,defaultMode:'direkt',open:()=>{try{window.openFinanceModal&&window.openFinanceModal();}catch(_e){}}},
  'buero.invoice':{label:'Rechnungen',outward:false,caseScoped:false,defaultMode:'direkt',open:()=>{try{window.openInvoiceModal&&window.openInvoiceModal();}catch(_e){}}},
  'buero.mileage':{label:'Fahrtkostennachweis',outward:false,caseScoped:false,defaultMode:'direkt',open:()=>{try{window.openMileageModal&&window.openMileageModal();}catch(_e){}}},
  'buero.profile':{label:'Bürostammdaten ändern',outward:false,caseScoped:false,defaultMode:'direkt',open:()=>{try{window.openOfficeProfileModal&&window.openOfficeProfileModal();}catch(_e){}}},
  'buero.vehicle':{label:'Fahrzeug (Fahrtenbuch)',outward:false,caseScoped:false,defaultMode:'direkt',open:()=>{try{window.openMileageModal&&window.openMileageModal();}catch(_e){}}}
};
// Direkt-Schreiben (Nutzerwunsch): additive Aktionen bekommen eine echte Eingabemaske und werden bei
// „Direkt umsetzen" ohne Umweg über das Modul geschrieben. Werte liegen unter s.form (Kollision mit
// s.kind/actionKey/mode vermeiden). Fehlt hier ein Eintrag (case.uebersicht), öffnet die Aktion wie
// bisher nur das Modul. type: text|num|date|select|vehicle|driver|caseselect. wide=volle Breite.
const INBOX_OFFICE_FIELDS=[['companyName','Firmenname'],['salutation','Anrede'],['firstName','Vorname'],['lastName','Nachname'],['street','Straße'],['postalCode','PLZ'],['city','Ort'],['country','Land'],['phone','Telefon'],['mobile','Mobil'],['email','E-Mail'],['fax','Fax'],['website','Website'],['taxNumber','Steuernummer'],['vatId','USt-IdNr.']];
const INBOX_ACTION_FIELDS={
  'buero.finance':[{key:'kind',label:'Art',type:'select',options:[['ausgabe','Ausgabe'],['einnahme','Einnahme']]},{key:'posten',label:'Posten / Bezeichnung',type:'text',wide:true},{key:'partner',label:'Zahler / Empfänger',type:'text'},{key:'frequenz',label:'Intervall',type:'select',options:[['einmalig','einmalig'],['monatlich','monatlich'],['vierteljährlich','vierteljährlich'],['halbjährlich','halbjährlich'],['jährlich','jährlich']]},{key:'summeGesamt',label:'Betrag (€)',type:'num'},{key:'datum',label:'Datum',type:'date'}],
  'buero.invoice':[{key:'reNummer',label:'RE-Nummer',type:'text'},{key:'reDatum',label:'RE-Datum',type:'date'},{key:'empfaenger',label:'Empfänger',type:'text',wide:true},{key:'verwendungszweck',label:'Verwendungszweck',type:'text',wide:true},{key:'summe',label:'Summe (€)',type:'num'},{key:'caseLabel',label:'Fall (optional)',type:'caseselect'}],
  'buero.mileage':[{key:'vehicle',label:'Fahrzeug',type:'vehicle'},{key:'fahrer',label:'Fahrer',type:'driver'},{key:'datum',label:'Datum',type:'date'},{key:'kilometer',label:'Kilometer',type:'num'},{key:'caseLabel',label:'Fall (optional)',type:'caseselect'},{key:'fahranlass',label:'Fahranlass',type:'text',wide:true},{key:'startAdresse',label:'Start',type:'text',br:true,half:true},{key:'zielAdresse',label:'Ziel',type:'text',half:true}],
  'buero.profile':[{key:'field',label:'Feld',type:'select',options:INBOX_OFFICE_FIELDS},{key:'value',label:'Neuer Wert',type:'text',wide:true}],
  'buero.vehicle':[{key:'kennzeichen',label:'Kennzeichen',type:'text'},{key:'modell',label:'Hersteller / Modell',type:'text',wide:true},{key:'note',label:'Notiz',type:'text',wide:true}],
  'case.new':[{key:'lastName',label:'Nachname',type:'text'},{key:'firstName',label:'Vorname',type:'text'},{key:'birthDate',label:'Geburtsdatum (TT.MM.JJJJ)',type:'text'},{key:'fileNumber',label:'Aktenzeichen',type:'text'}],
  'case.archive':[{key:'archiveCase',label:'Zu archivierender Fall',type:'caseselect'}]
};
function inboxActionHasForm(ak){return !!INBOX_ACTION_FIELDS[ak];}
// Standardwerte einer Aktions-Eingabemaske aus dem Dokument (Datum/Zweck/Fall vorbelegen).
function inboxActionDefaults(actionKey,doc){
  const f={};
  if(actionKey==='buero.finance'){f.kind='ausgabe';f.frequenz='einmalig';f.posten=doc.shortDesc||'';f.datum=doc.receivedDate||'';}
  else if(actionKey==='buero.invoice'){f.reDatum=doc.receivedDate||'';f.verwendungszweck=doc.shortDesc||'';f.caseLabel=doc.caseLabel||'';}
  else if(actionKey==='buero.mileage'){f.datum=doc.receivedDate||'';f.fahranlass=doc.shortDesc||'';f.caseLabel=doc.caseLabel||'';}
  else if(actionKey==='case.archive'){f.archiveCase=doc.caseLabel||'';}
  return f;
}
/* KI-gelieferte Formularwerte („felder", Schlussaudit) über die Heuristik-Defaults legen. Übernommen
   wird NUR, was zur Eingabemaske GENAU DIESER Aktion gehört und gültig ist – das Schema erzwingt aus
   OpenAI-strict-Gründen alle Schlüssel für jede Aktion, hier wird also zwingend gefiltert:
   - vehicle/driver: interne IDs, wählt der Nutzer (die KI kennt sie nicht);
   - select-Felder nur mit exakt gültigem Wert (sonst stünde eine Geister-Option im Dropdown);
   - caseselect nur mit einer BEKANNTEN Fall-Bezeichnung (sonst zeigte der Wähler ins Leere).
   Leere KI-Werte lassen die Vorbelegung aus inboxActionDefaults stehen. */
function inboxActionFelderMerge(actionKey,doc,felder){
  const form=inboxActionDefaults(actionKey,doc);
  const defs=INBOX_ACTION_FIELDS[actionKey]||[];
  const roh=(felder&&typeof felder==='object'&&!Array.isArray(felder))?felder:{};
  defs.forEach(fd=>{
    if(fd.type==='vehicle'||fd.type==='driver')return;
    const v=String(roh[fd.key]==null?'':roh[fd.key]).trim();
    if(!v)return;
    if(fd.options&&!fd.options.some(o=>o[0]===v))return;
    if(fd.type==='caseselect'&&!(Array.isArray(inboxCaseLabelsCache)?inboxCaseLabelsCache:[]).includes(v))return;
    form[fd.key]=v;
  });
  return form;
}
// Fahrzeuge (für die Fahrtkosten-Maske) laden – lokal aus bueroLocal, online per Route.
async function inboxLoadVehicles(){
  try{
    if(inboxIsLocal())return (window.bueroLocal&&window.bueroLocal.mileageVehicles||[]).map(v=>({id:v.id,label:String(v.kennzeichen||v.bezeichnung||v.name||('Fahrzeug '+v.id))}));
    const r=await fetch('/api/mileage/vehicles',{credentials:'same-origin'});if(!r.ok)return [];
    return (((await r.json()).vehicles)||[]).map(v=>({id:v.id,label:String(v.kennzeichen||v.bezeichnung||v.name||('Fahrzeug '+v.id))}));
  }catch(_e){return [];}
}
// Fahrer für die Fahrtkosten-Maske – lokal aus Büromitarbeitenden (bueroLocal.officeEmployees),
// online aus /api/mileage/drivers (gleiche Quelle wie das Fahrtenbuch-Formular).
async function inboxLoadDrivers(){
  try{
    if(inboxIsLocal())return (window.bueroLocal&&window.bueroLocal.officeEmployees||[]).map(e=>({id:e.id,name:[e.firstName,e.lastName].filter(Boolean).join(' ')||e.email||'Mitarbeiter'}));
    const r=await fetch('/api/mileage/drivers',{credentials:'same-origin'});if(!r.ok)return [];
    return (((await r.json()).drivers)||[]).map(d=>({id:d.id,name:d.name||d.displayName||('Nutzer #'+d.id)}));
  }catch(_e){return [];}
}
// Direktes Schreiben einer Aktion in das jeweilige Modul (lokal bueroLocal / online REST).
async function inboxActionWrite(doc,s){
  const f=s.form||{};const local=inboxIsLocal();
  const num=v=>{const n=parseFloat(String(v==null?'':v).replace(',','.'));return isFinite(n)?n:0;};
  const ak=s.actionKey;
  if(ak==='buero.finance'){
    const posten=String(f.posten||'').trim();if(!posten)throw new Error('Finanzen: Posten/Bezeichnung erforderlich.');
    const frequenz=f.frequenz||'einmalig';
    const payload={kind:f.kind==='einnahme'?'einnahme':'ausgabe',posten,partner:String(f.partner||'').trim(),frequenz,summeGesamt:f.summeGesamt||'',summeMonatlich:frequenz==='einmalig'?null:(f.summeGesamt||''),datum:frequenz==='einmalig'?(f.datum||''):null,konto:''};
    if(local){window.bueroLocal.financeEntries=window.bueroLocal.financeEntries||[];window.bueroLocal.financeEntries.push({id:window.newBueroLocalId(),...payload,summeGesamt:num(payload.summeGesamt),summeMonatlich:payload.summeMonatlich!=null&&payload.summeMonatlich!==''?num(payload.summeMonatlich):null});window.saveBueroLocal();return;}
    const res=await fetch('/api/finance/entries',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});if(!res.ok)throw new Error('Finanzbuchung konnte nicht gespeichert werden.');return;
  }
  if(ak==='buero.invoice'){
    const reNummer=String(f.reNummer||'').trim();if(!reNummer)throw new Error('Rechnung: RE-Nummer erforderlich.');
    /* Das Posteingangsdokument traegt serverseitig bereits eine Fallkennung - sie hier
       durchzureichen kostet nichts und erspart der Rechnung den Etikettenabgleich.
       ABER (Befund 25.08.2026): das Maskenfeld „Fall (optional)“ ist vom Typ caseselect und
       kennt nur ETIKETTEN. Stellt der Nutzer dort einen anderen Fall ein oder waehlt er
       „kein Fall“, zeigte die fest durchgereichte Kennung weiterhin auf den Fall des
       Dokuments - eine unsichtbare Falschverknuepfung, die in der Oberflaeche nirgends
       auffaellt, weil die Rechnungsliste nur das Etikett zeigt. Die Kennung darf deshalb nur
       mitgehen, solange das Formular-Etikett noch das des Dokuments ist. Verglichen wird
       schreibweisentolerant ueber invoiceNrmLabel; die Funktion liegt in einem anderen Block,
       daher der Zugriff ueber window mit einfachem Rueckfall. Ohne Kennung ist nichts verloren:
       der Insert-Trigger loest ein EINDEUTIGES Etikett serverseitig selbst zum Fall auf. */
    const inboxNrmLabel=(x)=>(typeof window.__invoiceNrmLabel==='function'?window.__invoiceNrmLabel(x):String(x||'').trim().toLowerCase());
    const fallUnveraendert=inboxNrmLabel(f.caseLabel)===inboxNrmLabel(doc&&doc.caseLabel);
    const payload={reDatum:f.reDatum||'',reNummer,empfaenger:String(f.empfaenger||'').trim(),verwendungszweck:String(f.verwendungszweck||'').trim(),caseLabel:String(f.caseLabel||'').trim(),caseId:fallUnveraendert?String((doc&&doc.caseId)||''):'',rechnungszeitraum:'',summe:f.summe||'',eingangDatum:null,eingangsbetrag:null,faelligAm:(window.__invoiceStandardFaellig?window.__invoiceStandardFaellig(f.reDatum||''):''),status:'gestellt'};
    if(local){window.bueroLocal.invoiceEntries=window.bueroLocal.invoiceEntries||[];window.bueroLocal.invoiceEntries.push({id:window.newBueroLocalId(),...payload,summe:num(payload.summe)});window.saveBueroLocal();return;}
    const res=await fetch('/api/invoices',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});if(!res.ok)throw new Error('Rechnung konnte nicht gespeichert werden.');return;
  }
  if(ak==='buero.mileage'){
    const vehicleId=String(f.vehicle||'').trim();const km=num(f.kilometer);
    if(!vehicleId)throw new Error('Fahrtkosten: bitte ein Fahrzeug wählen (im Fahrtenbuch anlegen).');
    if(!f.datum||km<=0)throw new Error('Fahrtkosten: Datum und Kilometer erforderlich.');
    const payload={vehicleId,datum:f.datum,fahrerUserId:String(f.fahrer||'').trim()||null,fahranlass:String(f.fahranlass||'').trim(),caseLabel:String(f.caseLabel||'').trim(),startAdresse:String(f.startAdresse||'').trim(),zielAdresse:String(f.zielAdresse||'').trim(),kilometer:String(km)};
    if(local){const rate=(window.bueroLocal.mileageRates&&window.bueroLocal.mileageRates[0]&&Number(window.bueroLocal.mileageRates[0].betragProKm))||0.30;window.bueroLocal.mileageTrips=window.bueroLocal.mileageTrips||[];window.bueroLocal.mileageTrips.push({id:window.newBueroLocalId(),...payload,kilometer:km,erstattungsbetrag:Math.round(km*rate*100)/100,status:'entwurf',fahrerUnterschrift:'',fahrerUnterschriftAm:'',prueferUnterschrift:'',prueferUnterschriftAm:''});window.saveBueroLocal();return;}
    const res=await fetch('/api/mileage/trips',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});if(!res.ok){const d=await res.json().catch(()=>({}));throw new Error(d.error||'Fahrt konnte nicht gespeichert werden.');}return;
  }
  if(ak==='buero.profile'){
    const field=String(f.field||'').trim();if(!field)throw new Error('Bürostammdaten: bitte ein Feld wählen.');
    if(!window.__officeProfile||typeof window.__officeProfile.saveProfile!=='function')throw new Error('Bürostammdaten-Modul nicht verfügbar.');
    let prof={};try{const cur=await window.__officeProfile.fetchProfile();prof=(cur&&(cur.profile||cur))||{};}catch(_e){}
    const merged={};INBOX_OFFICE_FIELDS.forEach(([k])=>{merged[k]=prof[k]!=null?prof[k]:'';});merged.academicDegree=prof.academicDegree||'';
    merged[field]=String(f.value||'').trim();
    const r=await window.__officeProfile.saveProfile(merged);if(!r||!r.ok)throw new Error('Bürostammdaten konnten nicht gespeichert werden.');return;
  }
  if(ak==='buero.vehicle'){
    const kennzeichen=String(f.kennzeichen||'').trim();if(!kennzeichen)throw new Error('Fahrzeug: Kennzeichen erforderlich.');
    const modell=String(f.modell||'').trim(),note=String(f.note||'').trim();
    if(local){window.bueroLocal.mileageVehicles=window.bueroLocal.mileageVehicles||[];window.bueroLocal.mileageVehicles.push({id:window.newBueroLocalId(),kennzeichen,herstellerModell:modell,status:'aktiv',note});window.saveBueroLocal();return;}
    const res=await fetch('/api/mileage/vehicles',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({kennzeichen,herstellerModell:modell,note})});
    if(!res.ok)throw new Error('Fahrzeug konnte nicht angelegt werden.');return;
  }
  if(ak==='case.new'){
    if(local)throw new Error('Neuen Fall anlegen ist nur im Online-Modus möglich.');
    const lastName=String(f.lastName||'').trim(),firstName=String(f.firstName||'').trim();
    if(!lastName||!firstName)throw new Error('Neuer Fall: Vor- und Nachname erforderlich.');
    const label=`${lastName}, ${firstName}`;
    const res=await fetch('/api/cases',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({label,fileNumber:String(f.fileNumber||'').trim()})});
    const data=await res.json().catch(()=>({}));if(!res.ok)throw new Error(data.error||'Fall konnte nicht angelegt werden.');
    const caseId=data.case&&data.case.id;
    if(caseId){const patches=[{path:'person.lastName',value:lastName},{path:'person.firstName',value:firstName}];if(f.birthDate)patches.push({path:'person.birthDate',value:String(f.birthDate).trim()});try{await fetch(`/api/cases/${caseId}/stammdaten`,{method:'PATCH',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({patches})});}catch(_e){}}
    return;
  }
  if(ak==='case.archive'){
    if(local)throw new Error('Fall archivieren ist nur im Online-Modus möglich.');
    const label=String(f.archiveCase||'').trim();if(!label)throw new Error('Bitte den zu archivierenden Fall wählen.');
    const cs=await (await fetch('/api/cases',{credentials:'same-origin'})).json();
    const c=(((cs&&cs.cases)||[]).find(x=>x.label===label&&!x.archived));
    if(!c)throw new Error(`Fall „${label}“ nicht gefunden (oder bereits archiviert).`);
    const res=await fetch(`/api/cases/${encodeURIComponent(c.id)}`,{method:'PATCH',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({archived:true})});
    if(!res.ok)throw new Error('Fall konnte nicht archiviert werden.');return;
  }
  throw new Error('Aktion nicht unterstützt.');
}
const INBOX_PLAN_MODULES=[
  {key:'stammdaten_scalar',group:'stamm',label:'Stammdatenfeld',kind:'stammdaten',scalar:true,title:'Stammdaten'},
  {key:'taskareas',group:'stamm',label:'Aufgabenkreise',kind:'taskareas'},
  {key:'identifiers',group:'stamm',label:'Ausweise & Kennungen',kind:'stammdaten',section:'identifiers',sections:['identifiers'],topic:'Ausweis / Kennung'},
  {key:'banks',group:'stamm',label:'Bankverbindung',kind:'stammdaten',section:'banks',sections:['banks'],topic:'Bankverbindung'},
  {key:'assetManagement',group:'stamm',label:'Vermögensverwaltung',kind:'stammdaten',section:'assetManagement',sections:['assetManagement'],topic:'Vermögensverwaltung'},
  {key:'socialNetwork',group:'stamm',label:'Soziales Umfeld',kind:'stammdaten',section:'socialNetwork',sections:['socialNetwork'],topic:'Person im Umfeld'},
  {key:'vorsorge',group:'stamm',label:'Vorsorge & Verfügungen',kind:'vorsorge'},
  {key:'vermoegen',group:'finanz',label:'Vermögen',kind:'stammdaten',section:'assets.begin',sections:['assets.begin','assets.end','assets.debtsBegin','assets.debtsEnd'],topic:'Vermögenswert'},
  {key:'lebensunterhalt',group:'finanz',label:'Lebensunterhalt',kind:'stammdaten',section:'livelihood.income',sections:['livelihood.income','livelihood.expenses'],topic:'Lebensunterhalt'},
  {key:'schuld',group:'finanz',label:'Schuldenregulierung',kind:'schuld'},
  {key:'kassenbuch',group:'finanz',label:'Kassenbuch',kind:'stammdaten',section:'handkasse',sections:['handkasse'],topic:'Kassenbuch-Buchung'},
  {key:'sozialleistungen',group:'finanz',label:'Sozialleistung',kind:'stammdaten',section:'benefits',sections:['benefits'],topic:'Sozialleistung'},
  {key:'versicherungen',group:'finanz',label:'Versicherung',kind:'stammdaten',section:'insurances',sections:['insurances'],topic:'Versicherung'},
  {key:'frist',group:'finanz',label:'Frist',kind:'frist'},
  {key:'vergFristen',group:'finanz',label:'Vergütungsfristen (Standard)',kind:'frist',rem:true},
  {key:'startFristen',group:'finanz',label:'Berichtsfristen (Anfangsbericht/Vermögensverz.)',kind:'frist',startrem:true},
  {key:'genehmigung',group:'finanz',label:'Genehmigung',kind:'genehmigung'},
  {key:'gesundheit',group:'gesundheit',label:'Gesundheit',kind:'stammdaten',section:'healthInfo.diagnoses',sections:['healthInfo.diagnoses','healthInfo.medications','healthInfo.doctors','healthInfo.emergency','healthInfo.appointments','healthInfo.hospital','healthInfo.procedures'],topic:'Gesundheit'},
  {key:'gdp_wish',group:'wille',label:'Wunsch',kind:'gdp',entryType:'wish'},
  {key:'gdp_goal',group:'wille',label:'Ziel',kind:'gdp',entryType:'goal'},
  {key:'gdp_need',group:'wille',label:'Bedarf',kind:'gdp',entryType:'need'},
  {key:'gdp_decision',group:'wille',label:'Entscheidung',kind:'gdp',entryType:'decision'},
  {key:'gdp_review',group:'wille',label:'Prüfung',kind:'gdp',entryType:'review'},
  {key:'contact',group:'verlauf',label:'Kontakt',kind:'contact'},
  {key:'event',group:'verlauf',label:'Termin',kind:'event'},
  {key:'todo',group:'verlauf',label:'Aufgabe',kind:'todo'},
  {key:'followup',group:'verlauf',label:'Wiedervorlage',kind:'followup'},
  {key:'doku',group:'verlauf',label:'Dokumentation',kind:'doku'},
  {key:'kontakt',group:'verlauf',label:'Persönlicher Kontakt (§ 1863)',kind:'kontakt'},
  {key:'doc',group:'verlauf',label:'Dokument erstellen',kind:'doc'},
  {key:'case_new',group:'faelle',label:'Neuen Fall anlegen',kind:'action',actionKey:'case.new'},
  {key:'case_archive',group:'faelle',label:'Fall archivieren',kind:'action',actionKey:'case.archive'},
  {key:'case_uebersicht',group:'faelle',label:'Betreuungsübersicht',kind:'action',actionKey:'case.uebersicht'},
  {key:'case_archivliste',group:'faelle',label:'Archivliste',kind:'action',actionKey:'case.archivliste'},
  {key:'buero_finance',group:'buero',label:'Finanzen',kind:'action',actionKey:'buero.finance'},
  {key:'buero_invoice',group:'buero',label:'Rechnungen',kind:'action',actionKey:'buero.invoice'},
  {key:'buero_mileage',group:'buero',label:'Fahrtkostennachweis',kind:'action',actionKey:'buero.mileage'},
  {key:'buero_profile',group:'buero',label:'Bürostammdaten',kind:'action',actionKey:'buero.profile'},
  {key:'buero_vehicle',group:'buero',label:'Fahrzeug anlegen',kind:'action',actionKey:'buero.vehicle'}
];
// Sektion → Anzeige-Gruppen (für das optgroup-Auswahlmenü in der Stammdaten-Zeile).
const INBOX_SECTION_GROUPS=[
  ['Vermögen',['assets.begin','assets.end','assets.debtsBegin','assets.debtsEnd']],
  ['Lebensunterhalt',['livelihood.income','livelihood.expenses']],
  ['Gesundheit',['healthInfo.diagnoses','healthInfo.medications','healthInfo.doctors','healthInfo.emergency','healthInfo.appointments','healthInfo.hospital','healthInfo.procedures']],
  ['Person & Umfeld',['identifiers','banks','assetManagement','socialNetwork']],
  ['Weitere',['handkasse','benefits','insurances']]
];
// Fristen-Kategorien (Spiegel von FR_CATS aus dem Fristen-Modul – dort ein IIFE-internes const,
// hier für die Posteingang-Eingabemaske). Werte müssen zu FR_CATS passen (Übernahme prüft erneut).
const INBOX_FRIST_CATS=[['widerspruch','Widerspruch / Rechtsmittel'],['antrag','Antrag / Klage'],['anfangsbericht','Anfangs-/Erstbericht'],['vermoegensverzeichnis','Vermögensverzeichnis'],['jahresbericht','Jahresbericht'],['rechnungslegung','Rechnungslegung'],['verguetung','Vergütung / Abrechnung'],['ueberpruefung','Überprüfung / Verlängerung'],['genehmigung','Betreuungsgerichtliche Genehmigung'],['behoerde','Behörde / Sozialleistung'],['gesundheit','Gesundheit / Reha / Pflege'],['steuer','Steuer / Finanzamt'],['wiedervorlage','Wiedervorlage / interne Prüfung'],['sonstige','Sonstige Frist']];
/* Für die Mail-Modul-Formulare sichtbar machen (dieser Block ist eine IIFE). */
try{window.__inboxFristCats=INBOX_FRIST_CATS;window.__inboxSectionFieldDefs=INBOX_SECTION_FIELDDEFS;}catch(_e){}
// Vorsorge & persönliche Verfügungen (caseData.provisions – ein OBJEKT je Verfügungsart, kein Array):
// Spiegel von PROVISION_TYPES_V156 (dort IIFE-intern). provisions[key]={label,status,fileNumber}.
const INBOX_VORSORGE_TYPES=[['patientenverfuegung','Patientenverfügung'],['betreuungsverfuegung','Betreuungsverfügung'],['vorsorgevollmacht','Vorsorgevollmacht'],['testament','Testament'],['vorsorgeregister','Zentrales Vorsorgeregister'],['bestattungsinstitut','Bestattungsinstitut'],['organspende','Organspende'],['totenfuersorge','Totenfürsorge'],['sorgerechtsverfuegung','Sorgerechtsverfügung'],['kontovollmacht','Kontovollmacht (Bank)'],['generalvollmacht','Generalvollmacht'],['bestattungsvorsorge','Bestattungsvorsorgevertrag'],['sterbegeldversicherung','Sterbegeldversicherung'],['erbvertrag','Erbvertrag'],['digitaler_nachlass','Digitaler Nachlass'],['sonstiges_vorsorge','Sonstiges Vorsorgedokument']];
const INBOX_VORSORGE_STATUS_OPTS=['vorhanden','nicht vorhanden','in Vorbereitung','Original beim Betreuer','Original beim Betreuten','beim Notar hinterlegt','beim Amtsgericht hinterlegt','im Zentralen Vorsorgeregister registriert','widerrufen','unbekannt'];
// Feld je Listeneintrag, das ihn in der Auswahl (Ändern/Löschen) am besten identifiziert.
const INBOX_SECTION_KEYFIELD={
  benefits:'benefitName',insurances:'institution',handkasse:'purpose',
  'assets.begin':'details','assets.end':'details','assets.debtsBegin':'details','assets.debtsEnd':'details',
  'livelihood.income':'description','livelihood.expenses':'description',
  'healthInfo.diagnoses':'text','healthInfo.medications':'name','healthInfo.doctors':'name','healthInfo.emergency':'name',
  'healthInfo.appointments':'doctor','healthInfo.hospital':'clinic','healthInfo.procedures':'procedure',
  identifiers:'type',banks:'institution',assetManagement:'type',socialNetwork:'fullName'
};
// Nachbearbeitung eines Listeneintrags vor dem Speichern: abgeleitete Felder setzen, die die Ziel-
// Module lesen (banks.bankName/accountHolder, socialNetwork.fullName/address/status). fullName ist global.
const INBOX_SECTION_FINALIZE={
  banks:e=>{if(!e.bankName)e.bankName=e.institution||'';if(!e.accountHolder){try{e.accountHolder=(typeof fullName==='function'?fullName():'')||''}catch(_x){e.accountHolder=''}}},
  socialNetwork:e=>{e.fullName=[e.title,e.firstName,e.lastName].filter(Boolean).join(' ')||e.institution||'';e.address=[[e.street,e.house].filter(Boolean).join(' '),[e.postal,e.city].filter(Boolean).join(' ')].filter(Boolean).join(', ');if(!e.status)e.status='Aktiv';}
};
// ===== Sortierte Comboboxen (Datalists) aus den Originalfeldern (Nutzerwunsch). Quelle der kuratierten
// Kategorien: window.__finComboData (vaAssetCats/vaDebtCats/luIncomeCats/luExpenseCats/luStatus). =====
function inboxFlattenCombo(key){
  try{
    const groups=(window.__finComboData&&window.__finComboData[key])||[];
    const vals=[];groups.forEach(g=>{(Array.isArray(g)&&Array.isArray(g[1])?g[1]:[]).forEach(v=>{if(v)vals.push(String(v))});});
    return [...new Set(vals)].sort((a,b)=>a.localeCompare(b,'de',{sensitivity:'base'}));
  }catch(_e){return [];}
}
const INBOX_FREQ_OPTS=['einmalig','täglich','wöchentlich','14-tägig','monatlich','vierteljährlich','halbjährlich','jährlich'];
const INBOX_GENDER_OPTS=['divers','keine Angabe','männlich','weiblich'];
const INBOX_MARITAL_OPTS=['aufgehobene Lebenspartnerschaft','dauernd getrennt lebend','eingetragene Lebenspartnerschaft','geschieden','ledig','verheiratet','verwitwet'];
// Vorschlagslisten für skalare Stammdatenfelder: WERTE stammen aus dem „Daten"-Blatt der geladenen
// Stammdatenblatt-Arbeitsmappe (window.__stammdatenSuggestions, gefüllt aus den Excel-Datenvorgaben –
// PLZ, Ort, Nationalität, Land, Religion, Titel, Geschlecht, Familienstand …). Nur wo das Datenblatt
// keine eigene Liste hat (z. B. Blutgruppe), gibt es eine schlanke feste Liste. Freitext bleibt möglich.
function inboxDatenSheetOpts(key){
  /* v166: eine vom Buero BEWUSST geleerte Liste ist eine Aussage und gilt auch hier. Ohne diese
     Zeile faellt die Funktion drei Zeilen weiter auf INBOX_DATEN_FALLBACK zurueck und boete weiter
     alle 27.614 Postleitzahlen an, obwohl das Stammdaten-Feld nichts mehr anbietet - genau die
     Ungleichheit zwischen den beiden Veroeffentlichungswegen. Die Marke setzt ausschliesslich
     suggestion-registry-v1 und nur dann, wenn es fuer das Feld einen Buero-Override gibt; ein
     Aussetzer beim Laden kann ein Feld also nicht stumm schalten. */
  try{const l=window.__stammdatenSuggestLeer;if(l&&l[key])return [];}catch(_e){}
  try{const s=window.__stammdatenSuggestions;if(s&&Array.isArray(s[key])&&s[key].length)return s[key].map(v=>String(v)).filter(Boolean);}catch(_e){}
  const f=inboxFlattenCombo('sd_'+key);if(f&&f.length)return f;
  // Rückfall: eingebettete Daten-Blatt-Listen (verfügbar auch ohne geladenen Fall).
  return (typeof INBOX_DATEN_FALLBACK!=='undefined'&&Array.isArray(INBOX_DATEN_FALLBACK[key]))?INBOX_DATEN_FALLBACK[key]:[];
}
// Datalist-Referenz für ein Feld: große Listen (PLZ/Ort, >800 Einträge) als EINMAL im <body> erzeugte,
// geteilte <datalist> (nur Referenz per id – wird nicht bei jedem Render neu eingebettet → Performance);
// kleinere Listen als feldeigene <datalist>. Rückgabe {la:list-Attribut, dl:datalist-HTML|''}.
function inboxSharedDLId(opts){const a=String(opts[0]||''),b=String(opts[opts.length-1]||'');return 'ibdl-sh-'+opts.length+'-'+(a+b).replace(/[^A-Za-z0-9]/g,'').slice(0,24);}
function inboxEnsureSharedDL(id,opts){
  let dl=document.getElementById(id);
  if(dl&&dl.dataset.n===String(opts.length))return;
  if(!dl){dl=document.createElement('datalist');dl.id=id;document.body.appendChild(dl);}
  dl.innerHTML=opts.map(o=>`<option value="${escAttr(o)}"></option>`).join('');
  dl.dataset.n=String(opts.length);
}
function inboxListRef(doc,i,fieldKey,opts){
  if(!Array.isArray(opts)||!opts.length)return {la:'',dl:''};
  if(opts.length>800){const id=inboxSharedDLId(opts);try{inboxEnsureSharedDL(id,opts);}catch(_e){}return {la:` list="${id}"`,dl:''};}
  const id=`ibdl-${doc.id}-${i}-${fieldKey}`;
  return {la:` list="${id}"`,dl:`<datalist id="${id}">${opts.map(o=>`<option value="${escAttr(o)}"></option>`).join('')}</datalist>`};
}
const INBOX_BLOODTYPE_OPTS=['A Rh+','A Rh−','B Rh+','B Rh−','AB Rh+','AB Rh−','0 Rh+','0 Rh−','A','B','AB','0'];
// Statische Rückfall-Listen aus dem „Daten"-Blatt der Stammdaten-Vorlage (Stammdaten_blank.xlsx),
// eingebettet, damit PLZ/Ort/Nationalität/Land/… auch OHNE geladenen Fall verfügbar sind (Nutzerwunsch).
// Wird nur genutzt, wenn window.__stammdatenSuggestions[key] (aus dem aktuell geladenen Fall) leer ist.
/* v165 - ORTSLISTE BEREINIGT (Nutzerentscheidung). Die Liste stammt aus dem amtlichen Gemeinde-
   verzeichnis und trug dessen Verwaltungs- und Ehrenzusätze: „Berlin, Stadt“, „Hamburg, Freie und
   Hansestadt“, „München, Landeshauptstadt“, „Essenbach, M“. Wer den Vorschlag anklickte, bekam
   „Essen, Stadt“ in eine Gerichtsanschrift. 2.553 der 10.602 Einträge waren betroffen (104 ver-
   schiedene Zusätze). Abgeschnitten wird nur, was als Zusatz ERKANNT ist - eine weiße Liste aus
   den Kurzcodes M/St/GKSt und den Wortbestandteilen stadt|gemeinde|flecken|bad|seebad|heilbad|
   kurort|dorf|gebiet|bezirk|geb.|kirchspiel|kommune|woda, dazu namentlich geprüft „Roetgen, Tor
   zur Eifel“. Geprüft: kein Ergebnis ist leer, keines trägt noch ein Komma, Klammer- und
   Schrägstrichnamen bleiben ganz („Halle (Saale)“, „Bad Muskau / Mužakow“, „Adorf/Vogtl.“).
   Danach entstandene gleichnamige Gemeinden sind zusammengefasst (140 Stück, z. B. Erbach 3x,
   Lichtenau 3x): 10.602 -> 10.462. Die Reihenfolge der Quelle bleibt erhalten (stabile
   Entdopplung, es wird nur entfernt, nie umsortiert). Der Posteingang liest dieselbe Konstante,
   steht also automatisch auf derselben Fassung - genau darum sitzt der Eingriff hier und nicht
   in einer zweiten Kopie. */
const INBOX_DATEN_FALLBACK={"plz":["01001","01002","01003","01004","01005","01006","01007","01008","01009","01010","01013","01014","01031","01032","01041","01042","01043","01044","01045","01046","01047","01048","01049","01050","01051","01052","01053","01054","01055","01056","01057","01058","01059","01060","01061","01062","01063","01064","01065","01066","01067","01069","01070","01071","01072","01073","01074","01075","01076","01077","01078","01079","01080","01081","01082","01090","01091","01092","01095","01097","01099","01100","01101","01102","01108","01109","01111","01112","01127","01129","01139","01141","01142","01143","01147","01156","01157","01159","01160","01169","01171","01172","01187","01189","01191","01192","01193","01194","01200","01201","01213","01217","01219","01237","01239","01241","01242","01244","01245","01246","01247","01255","01257","01259","01261","01262","01263","01264","01265","01266","01277","01279","01281","01282","01283","01287","01288","01290","01291","01292","01303","01304","01305","01307","01309","01311","01314","01315","01324","01326","01328","01330","01332","01333","01435","01436","01439","01445","01446","01451","01454","01458","01465","01468","01471","01477","01552","01553","01558","01561","01571","01572","01577","01578","01579","01583","01585","01587","01589","01591","01594","01609","01612","01614","01616","01618","01619","01620","01621","01623","01631","01632","01633","01640","01651","01652","01653","01654","01657","01662","01665","01681","01683","01686","01689","01691","01705","01723","01728","01730","01731","01734","01737","01738","01741","01744","01762","01766","01768","01773","01774","01776","01778","01781","01782","01783","01788","01793","01796","01801","01809","01814","01816","01819","01824","01825","01829","01833","01844","01847","01848","01851","01855","01871","01872","01873","01874","01877","01881","01896","01900","01902","01904","01906","01909","01911","01912","01915","01917","01920","01936","01941","01945","01956","01957","01958","01964","01968","01969","01971","01979","01980","01981","01983","01984","01986","01987","01990","01991","01993","01994","01996","01998","02600","02601","02602","02603","02604","02605","02606","02607","02608","02609","02610","02619","02620","02621","02625","02627","02633","02634","02635","02640","02643","02679","02681","02684","02686","02689","02692","02693","02694","02697","02699","02701","02702","02703","02704","02708","02724","02725","02727","02730","02733","02736","02739","02742","02745","02747","02748","02751","02752","02753","02754","02755","02760","02763","02779","02782","02785","02788","02791","02794","02796","02797","02799","02806","02807","02808","02809","02810","02811","02812","02813","02814","02815","02816","02818","02822","02823","02826","02827","02828","02829","02892","02894","02899","02901","02902","02903","02906","02923","02927","02929","02931","02932","02933","02943","02953","02956","02957","02959","02961","02962","02965","02972","02977","02979","02991","02994","02997","02999","03001","03002","03003","03004","03005","03006","03007","03008","03009","03010","03011","03012","03013","03014","03022","03024","03025","03029","03039","03042","03044","03046","03048","03050","03051","03052","03053","03054","03055","03058","03060","03062","03063","03064","03065","03066","03067","03068","03069","03070","03071","03072","03073","03074","03075","03080","03094","03096","03099","03100","03103","03116","03117","03119","03130","03139","03149","03159","03161","03162","03172","03181","03182","03185","03197","03201","03205","03215","03216","03217","03218","03222","03223","03226","03227","03229","03231","03232","03238","03246","03249","03253","04001","04002","04003","04004","04005","04006","04007","04008","04009","04010","04011","04012","04013","04014","04015","04016","04022","04023","04024","04029","04031","04032","04033","04034","04035","04036","04037","04038","04039","04040","04041","04042","04043","04044","04045","04046","04047","04048","04049","04050","04051","04052","04053","04054","04055","04056","04057","04058","04059","04060","04061","04062","04063","04064","04065","04066","04067","04068","04069","04070","04071","04072","04073","04074","04075","04076","04077","04078","04079","04080","04081","04082","04083","04084","04086","04087","04088","04089","04091","04092","04093","04094","04095","04097","04098","04099","04100","04101","04103","04105","04107","04109","04111","04112","04129","04131","04132","04133","04134","04135","04139","04140","04150","04151","04155","04157","04158","04159","04160","04161","04162","04163","04165","04167","04174","04175","04177","04178","04179","04181","04182","04183","04184","04205","04207","04209","04211","04227","04229","04233","04249","04251","04252","04253","04254","04255","04256","04257","04259","04275","04277","04279","04281","04288","04289","04299","04301","04302","04303","04304","04305","04307","04310","04311","04312","04314","04315","04316","04317","04318","04319","04321","04323","04328","04329","04331","04332","04333","04347","04349","04350","04351","04356","04357","04358","04360","04365","04370","04372","04373","04374","04375","04376","04377","04378","04379","04380","04381","04382","04383","04384","04385","04386","04387","04388","04409","04410","04416","04417","04420","04421","04425","04431","04435","04442","04451","04463","04501","04502","04509","04519","04521","04523","04537","04539","04541","04550","04552","04561","04564","04565","04567","04571","04575","04577","04581","04582","04583","04584","04588","04590","04600","04603","04607","04610","04611","04613","04614","04617","04618","04621","04622","04626","04639","04641","04643","04651","04654","04661","04662","04663","04668","04678","04680","04681","04683","04687","04701","04703","04711","04712","04713","04718","04720","04736","04741","04746","04749","04751","04752","04754","04756","04758","04767","04769","04774","04779","04801","04802","04808","04819","04821","04824","04825","04827","04828","04831","04832","04833","04836","04838","04847","04849","04851","04852","04853","04855","04860","04861","04862","04872","04874","04878","04880","04886","04889","04891","04892","04895","04906","04907","04910","04911","04912","04916","04920","04921","04924","04928","04931","04932","04934","04936","04937","04938","06002","06003","06004","06005","06006","06007","06008","06009","06010","06011","06012","06013","06015","06016","06017","06018","06019","06020","06021","06025","06026","06027","06033","06034","06035","06036","06037","06038","06039","06040","06041","06042","06044","06045","06046","06047","06048","06052","06053","06054","06055","06056","06057","06058","06065","06067","06069","06070","06071","06073","06075","06076","06077","06089","06090","06091","06092","06093","06094","06095","06096","06097","06098","06099","06100","06103","06104","06105","06106","06108","06110","06112","06114","06116","06118","06120","06122","06124","06126","06128","06130","06132","06140","06141","06143","06145","06146","06147","06177","06179","06184","06186","06188","06193","06196","06198","06200","06201","06202","06203","06204","06205","06206","06207","06217","06227","06231","06233","06237","06242","06246","06249","06252","06255","06258","06259","06261","06262","06268","06279","06281","06282","06283","06284","06291","06295","06305","06308","06311","06313","06317","06321","06322","06323","06333","06343","06347","06351","06352","06353","06354","06355","06356","06359","06360","06366","06369","06385","06386","06388","06391","06392","06393","06394","06395","06396","06397","06398","06400","06406","06408","06416","06420","06421","06425","06426","06429","06449","06456","06458","06463","06464","06466","06467","06469","06471","06472","06473","06474","06475","06484","06485","06489","06493","06494","06495","06496","06502","06511","06512","06513","06514","06517","06526","06528","06533","06536","06537","06538","06542","06543","06545","06551","06553","06556","06562","06567","06571","06574","06577","06601","06602","06603","06604","06605","06606","06607","06608","06609","06618","06628","06630","06632","06634","06636","06638","06640","06642","06647","06648","06651","06652","06653","06654","06655","06656","06667","06676","06679","06682","06684","06686","06688","06691","06692","06693","06694","06711","06712","06721","06722","06729","06731","06732","06733","06734","06735","06736","06749","06754","06755","06756","06757","06758","06759","06763","06766","06767","06772","06773","06774","06776","06779","06780","06781","06785","06792","06793","06794","06796","06800","06803","06808","06809","06811","06812","06813","06814","06815","06816","06818","06821","06822","06836","06837","06838","06839","06840","06842","06844","06846","06847","06849","06854","06855","06861","06862","06863","06868","06869","06871","06872","06873","06874","06877","06886","06888","06889","06892","06895","06898","06901","06902","06905","06914","06917","06923","06925","07306","07307","07308","07309","07310","07311","07318","07330","07333","07338","07341","07343","07349","07351","07352","07353","07356","07366","07368","07371","07372","07373","07374","07381","07387","07389","07391","07392","07393","07394","07407","07422","07426","07427","07429","07490","07491","07492","07497","07498","07499","07500","07501","07502","07503","07504","07505","07506","07507","07508","07509","07510","07511","07512","07525","07526","07527","07528","07529","07541","07543","07545","07546","07548","07549","07551","07552","07554","07557","07565","07570","07576","07580","07584","07586","07589","07601","07602","07607","07613","07616","07619","07629","07639","07641","07642","07646","07701","07702","07703","07704","07705","07706","07707","07708","07709","07710","07713","07714","07715","07717","07718","07722","07724","07725","07732","07733","07736","07737","07738","07739","07740","07743","07745","07747","07749","07751","07764","07765","07768","07771","07774","07778","07806","07819","07901","07902","07903","07904","07907","07919","07922","07924","07926","07927","07929","07931","07932","07933","07937","07950","07952","07955","07957","07958","07961","07962","07963","07973","07980","07982","07985","07987","08001","08002","08003","08004","08005","08006","08007","08008","08009","08010","08012","08013","08014","08015","08026","08028","08037","08046","08048","08056","08058","08060","08062","08064","08066","08067","08068","08069","08070","08080","08081","08100","08102","08105","08107","08110","08112","08115","08116","08118","08132","08134","08141","08144","08147","08201","08202","08209","08217","08218","08223","08226","08228","08229","08233","08234","08236","08237","08239","08248","08254","08255","08258","08259","08261","08262","08267","08271","08272","08273","08274","08275","08276","08277","08280","08284","08289","08290","08294","08297","08304","08309","08313","08315","08319","08321","08324","08328","08331","08332","08340","08344","08349","08350","08352","08359","08361","08362","08363","08364","08365","08371","08373","08383","08384","08385","08386","08393","08396","08412","08427","08428","08441","08442","08451","08459","08461","08462","08468","08485","08491","08492","08496","08499","08505","08506","08507","08508","08515","08520","08523","08525","08527","08529","08538","08539","08541","08543","08547","08548","08601","08604","08606","08621","08626","08645","08646","08648","09001","09002","09003","09004","09005","09006","09007","09009","09010","09011","09012","09013","09022","09023","09024","09025","09026","09027","09028","09029","09030","09031","09032","09033","09034","09037","09041","09042","09052","09054","09055","09056","09060","09070","09071","09072","09073","09074","09075","09090","09091","09092","09093","09094","09095","09096","09097","09099","09100","09101","09103","09105","09106","09107","09108","09109","09111","09112","09113","09114","09116","09117","09119","09120","09122","09123","09125","09126","09127","09128","09130","09131","09200","09203","09204","09205","09212","09213","09214","09215","09217","09218","09221","09222","09224","09228","09230","09231","09232","09233","09235","09236","09241","09243","09244","09247","09249","09253","09306","09322","09326","09328","09329","09331","09332","09337","09347","09348","09350","09351","09353","09354","09355","09356","09361","09362","09366","09372","09376","09377","09378","09380","09382","09385","09387","09390","09392","09394","09399","09400","09401","09402","09405","09416","09417","09419","09423","09424","09425","09427","09429","09430","09432","09434","09437","09439","09441","09442","09443","09444","09445","09446","09448","09449","09450","09453","09454","09456","09465","09466","09468","09469","09471","09474","09477","09481","09484","09485","09487","09488","09491","09492","09496","09509","09514","09515","09518","09526","09544","09548","09557","09567","09569","09573","09575","09577","09579","09581","09582","09583","09584","09585","09586","09587","09589","09595","09596","09599","09600","09603","09614","09618","09619","09623","09627","09629","09633","09634","09638","09641","09642","09643","09644","09648","09657","09660","09661","09665","09669","10001","10002","10003","10004","10005","10006","10007","10026","10047","10048","10051","10052","10061","10062","10063","10064","10082","10083","10086","10096","10098","10099","10100","10102","10103","10104","10105","10106","10107","10108","10109","10111","10112","10115","10117","10119","10121","10122","10123","10124","10125","10126","10127","10128","10129","10130","10131","10132","10150","10169","10173","10178","10179","10205","10207","10210","10211","10212","10213","10214","10215","10216","10217","10218","10243","10245","10247","10249","10306","10313","10315","10317","10318","10319","10356","10358","10360","10361","10362","10365","10367","10369","10382","10400","10405","10407","10409","10411","10412","10413","10414","10415","10431","10435","10437","10439","10440","10441","10442","10443","10444","10445","10446","10447","10448","10449","10450","10451","10452","10453","10454","10455","10456","10457","10458","10459","10460","10461","10462","10463","10464","10465","10466","10467","10468","10469","10470","10471","10472","10473","10474","10475","10476","10477","10478","10479","10480","10481","10482","10483","10484","10485","10486","10487","10488","10489","10490","10491","10492","10493","10494","10495","10496","10497","10498","10499","10500","10501","10502","10503","10504","10505","10506","10507","10546","10547","10548","10551","10553","10555","10557","10559","10585","10587","10589","10591","10592","10593","10594","10595","10596","10597","10598","10599","10617","10623","10625","10627","10629","10631","10632","10633","10634","10635","10636","10637","10638","10639","10640","10641","10642","10643","10644","10645","10653","10654","10655","10663","10664","10665","10666","10667","10668","10669","10670","10671","10672","10673","10674","10675","10676","10700","10701","10702","10703","10704","10705","10707","10709","10711","10713","10715","10717","10719","10721","10722","10723","10724","10725","10726","10727","10728","10729","10730","10746","10747","10748","10749","10756","10757","10768","10772","10773","10774","10777","10779","10781","10783","10785","10787","10789","10819","10820","10823","10825","10827","10829","10831","10832","10833","10834","10835","10836","10837","10838","10840","10841","10842","10844","10846","10850","10855","10857","10858","10859","10860","10861","10862","10863","10864","10865","10866","10867","10868","10869","10870","10871","10872","10873","10874","10875","10876","10877","10878","10880","10881","10882","10883","10884","10885","10886","10887","10888","10889","10890","10891","10892","10893","10894","10895","10898","10899","10900","10901","10902","10903","10905","10906","10907","10908","10909","10910","10911","10912","10913","10914","10916","10917","10918","10919","10921","10922","10923","10924","10925","10926","10927","10928","10934","10935","10941","10942","10956","10957","10958","10959","10961","10963","10965","10967","10969","10997","10999","11009","11010","11011","11012","11013","11014","11015","11016","11017","11018","11020","11022","11030","11044","11052","11053","11054","11055","11056","11057","11501","11502","11503","11504","11505","11506","11507","11508","11509","11510","11511","11512","11513","11514","11515","11516","11517","12001","12002","12003","12004","12005","12006","12007","12028","12032","12037","12038","12039","12040","12043","12045","12047","12049","12051","12053","12055","12057","12059","12061","12062","12063","12064","12065","12066","12067","12068","12069","12070","12082","12083","12095","12096","12097","12099","12101","12103","12105","12107","12109","12111","12112","12113","12114","12115","12116","12117","12118","12119","12120","12121","12122","12123","12154","12155","12157","12159","12161","12163","12165","12167","12169","12171","12172","12173","12174","12175","12200","12203","12205","12207","12209","12211","12212","12213","12214","12215","12247","12249","12251","12252","12253","12254","12274","12277","12279","12281","12282","12283","12305","12307","12309","12311","12312","12313","12314","12315","12316","12345","12347","12349","12351","12353","12355","12357","12359","12401","12402","12413","12414","12415","12435","12437","12439","12441","12442","12443","12459","12461","12462","12473","12474","12485","12487","12489","12503","12504","12520","12521","12524","12526","12527","12529","12530","12531","12532","12533","12534","12552","12555","12557","12559","12587","12589","12591","12592","12593","12594","12595","12596","12616","12619","12621","12623","12627","12629","12631","12632","12660","12670","12671","12677","12678","12679","12681","12683","12685","12687","12689","12700","12701","12702","12703","12704","12708","12709","12710","12711","12712","12721","12722","12723","13001","13002","13003","13015","13019","13020","13021","13022","13023","13047","13048","13051","13053","13055","13057","13059","13061","13062","13086","13088","13089","13091","13092","13093","13094","13095","13097","13098","13099","13107","13122","13125","13127","13129","13131","13132","13156","13158","13159","13187","13189","13315","13316","13330","13340","13341","13342","13343","13344","13347","13349","13351","13353","13355","13357","13359","13361","13362","13363","13364","13365","13366","13371","13372","13400","13403","13405","13407","13409","13411","13412","13413","13435","13437","13439","13441","13442","13443","13444","13445","13465","13467","13469","13471","13472","13473","13474","13475","13476","13477","13488","13496","13497","13498","13499","13500","13503","13505","13507","13509","13511","13512","13513","13514","13515","13516","13517","13518","13565","13578","13581","13583","13585","13587","13589","13591","13593","13595","13597","13599","13601","13619","13621","13622","13623","13624","13625","13627","13629","13631","13640","13641","13642","13643","13660","13661","13662","13700","14001","14002","14003","14004","14005","14006","14007","14008","14009","14030","14031","14032","14033","14045","14046","14047","14050","14052","14053","14055","14057","14059","14061","14089","14091","14092","14107","14109","14111","14112","14129","14131","14132","14133","14134","14135","14136","14160","14163","14165","14167","14169","14171","14172","14173","14174","14175","14176","14177","14180","14191","14193","14195","14197","14199","14300","14301","14302","14303","14304","14310","14311","14312","14313","14322","14328","14329","14331","14401","14402","14403","14404","14405","14406","14407","14408","14409","14410","14411","14412","14413","14414","14415","14416","14422","14423","14424","14425","14426","14427","14428","14429","14437","14438","14439","14440","14442","14446","14456","14457","14458","14459","14460","14461","14462","14463","14464","14465","14467","14469","14471","14473","14476","14478","14480","14482","14504","14505","14510","14513","14532","14533","14536","14542","14543","14547","14548","14550","14552","14554","14558","14606","14612","14621","14624","14631","14632","14633","14634","14641","14655","14656","14662","14669","14710","14712","14715","14727","14728","14747","14750","14760","14765","14767","14770","14772","14774","14776","14778","14789","14790","14793","14797","14798","14801","14802","14806","14822","14823","14827","14828","14901","14902","14903","14904","14913","14929","14931","14932","14933","14934","14937","14943","14947","14959","14961","14962","14963","14965","14974","14979","14980","15201","15202","15203","15204","15205","15206","15207","15208","15209","15210","15220","15224","15227","15228","15229","15230","15232","15234","15236","15295","15299","15301","15306","15320","15322","15324","15326","15328","15331","15332","15344","15345","15362","15363","15364","15366","15368","15370","15372","15374","15377","15378","15501","15502","15503","15504","15505","15510","15511","15515","15517","15518","15526","15528","15531","15537","15558","15559","15562","15566","15569","15711","15712","15713","15732","15738","15739","15741","15745","15746","15748","15749","15754","15755","15757","15801","15806","15824","15827","15828","15831","15834","15837","15838","15841","15848","15859","15864","15868","15871","15872","15873","15874","15881","15887","15888","15890","15898","15901","15902","15903","15904","15905","15907","15910","15913","15921","15922","15926","15934","15936","15938","16201","16202","16203","16204","16205","16206","16207","16208","16212","16222","16225","16227","16230","16244","16247","16248","16259","16269","16278","16284","16285","16286","16294","16295","16303","16306","16307","16311","16321","16341","16342","16348","16349","16353","16356","16359","16515","16535","16540","16541","16542","16547","16548","16552","16556","16559","16562","16567","16721","16727","16748","16750","16759","16761","16763","16766","16767","16771","16775","16786","16792","16794","16798","16801","16802","16803","16814","16816","16818","16827","16830","16831","16833","16835","16837","16841","16845","16856","16861","16866","16868","16901","16905","16909","16928","16945","16949","17013","17015","17019","17020","17022","17030","17033","17034","17036","17039","17041","17042","17044","17045","17049","17050","17087","17089","17091","17094","17095","17098","17099","17100","17101","17102","17103","17109","17111","17121","17126","17129","17131","17132","17139","17149","17153","17154","17156","17159","17166","17168","17179","17192","17194","17203","17207","17209","17213","17214","17217","17219","17235","17237","17240","17248","17250","17252","17253","17255","17258","17268","17279","17281","17282","17291","17301","17302","17304","17305","17306","17307","17308","17309","17319","17321","17322","17326","17328","17329","17335","17337","17348","17349","17358","17363","17364","17367","17368","17373","17375","17379","17381","17382","17383","17385","17389","17390","17391","17392","17398","17406","17419","17424","17425","17426","17429","17431","17438","17440","17445","17449","17450","17451","17454","17459","17461","17462","17463","17464","17465","17466","17474","17475","17484","17487","17489","17491","17493","17495","17498","17506","17509","18001","18002","18003","18004","18005","18006","18007","18008","18010","18011","18012","18013","18023","18024","18025","18046","18048","18049","18050","18051","18052","18053","18055","18057","18059","18060","18061","18062","18063","18064","18069","18083","18100","18101","18102","18103","18106","18107","18109","18111","18112","18113","18114","18115","18119","18120","18132","18133","18134","18146","18147","18155","18181","18182","18184","18190","18195","18196","18198","18209","18211","18225","18226","18230","18233","18236","18239","18241","18242","18246","18249","18255","18258","18271","18273","18276","18279","18292","18299","18311","18314","18317","18320","18334","18337","18347","18351","18352","18356","18368","18369","18374","18375","18401","18402","18403","18404","18408","18409","18410","18411","18412","18413","18431","18432","18435","18437","18439","18442","18445","18461","18465","18469","18501","18502","18507","18510","18513","18516","18519","18521","18522","18523","18524","18525","18528","18540","18541","18546","18547","18551","18556","18565","18569","18573","18574","18581","18586","18591","18592","18609","19001","19002","19003","19004","19005","19006","19007","19008","19009","19010","19011","19018","19020","19043","19045","19046","19048","19049","19050","19053","19055","19057","19059","19061","19063","19065","19067","19069","19071","19073","19075","19077","19079","19085","19086","19089","19091","19092","19100","19101","19102","19205","19209","19217","19230","19240","19241","19243","19244","19246","19249","19251","19252","19258","19260","19273","19281","19282","19288","19294","19300","19303","19304","19306","19309","19311","19312","19313","19322","19334","19336","19337","19339","19348","19357","19361","19362","19363","19365","19367","19368","19370","19372","19374","19376","19381","19382","19386","19395","19399","19406","19412","19415","19417","20001","20002","20003","20004","20005","20006","20007","20008","20009","20010","20011","20012","20013","20014","20015","20016","20017","20018","20019","20020","20021","20022","20023","20024","20025","20026","20027","20028","20029","20030","20031","20032","20033","20034","20035","20036","20037","20038","20039","20040","20041","20042","20043","20044","20045","20065","20066","20067","20068","20069","20070","20071","20072","20073","20074","20076","20077","20078","20079","20080","20081","20082","20083","20084","20085","20086","20087","20088","20089","20090","20091","20092","20095","20097","20099","20101","20102","20103","20104","20105","20106","20107","20108","20109","20110","20116","20117","20118","20119","20139","20140","20141","20144","20146","20148","20149","20201","20202","20203","20204","20205","20206","20207","20208","20209","20214","20215","20216","20217","20218","20219","20221","20222","20223","20224","20242","20243","20244","20245","20246","20247","20249","20251","20253","20255","20257","20259","20301","20302","20303","20304","20305","20306","20307","20308","20309","20310","20311","20312","20313","20314","20315","20316","20317","20318","20324","20325","20327","20328","20329","20346","20347","20348","20349","20350","20351","20352","20354","20355","20357","20359","20401","20402","20403","20404","20405","20406","20407","20408","20409","20410","20411","20412","20413","20414","20415","20416","20417","20418","20419","20420","20421","20422","20423","20431","20432","20433","20434","20435","20444","20445","20446","20449","20450","20451","20452","20453","20454","20457","20459","20501","20502","20503","20504","20505","20506","20507","20508","20509","20514","20515","20516","20531","20533","20535","20537","20539","20540","20541","20542","20543","20544","20545","20546","20547","20548","20549","20550","20551","20552","20553","20554","20555","20556","20557","20558","20559","20560","20561","20562","20563","20564","20565","20566","20567","20568","20569","20570","20571","20572","20573","20574","20575","20576","20577","20578","20579","20580","20581","20582","20583","20584","20585","20586","20587","20588","20589","20590","20591","20592","20593","20594","20595","20596","20597","20598","20599","20600","20601","20602","20603","20604","20605","20606","20607","20608","20609","20610","20611","20612","20613","20614","20615","20616","20617","20618","20619","20620","20621","20622","20623","20624","20625","20626","20627","20628","20629","20630","20631","20632","20633","20634","20635","20636","20637","20638","20639","20640","20641","20642","20643","20644","20645","20646","20647","20648","20649","20650","20651","20652","20653","20654","20655","20656","20657","20658","20659","20660","20661","20662","20663","20664","20665","20666","20667","20668","20669","20670","20671","20672","20673","20674","20675","20676","20677","20678","20679","20680","20681","20682","20683","20684","20685","20686","20687","20688","20689","20690","20691","20692","20693","20694","20695","20696","20697","20698","20699","20700","20701","20702","20703","20704","20705","20706","20707","20708","20709","20710","20711","20712","20713","20714","20715","20716","20717","20718","20719","20720","20721","20722","20723","20724","20725","20726","20727","20728","20729","20730","20731","20732","20733","20734","20735","20736","20737","20738","20739","20740","20741","20742","20743","20744","20745","20746","20747","20748","20749","20750","20751","20752","20753","20754","20755","20756","20757","20758","20759","20760","20761","20762","20763","20764","20765","20766","20767","20768","20769","20770","20771","20772","20773","20774","20775","20776","20777","20778","20779","20780","20781","20782","20783","20784","20785","20786","20787","20788","20789","20790","20791","20792","20793","20794","20795","20796","20797","20798","20799","20800","20801","20802","20803","20804","20805","20806","20807","20808","20809","20810","20811","20812","20813","20814","20815","20816","20817","20818","20819","20820","20821","20822","20823","20824","20900","20901","20902","20903","20904","20905","20906","20907","20908","20909","20910","20911","20912","20913","20914","20915","21001","21002","21003","21004","21005","21006","21007","21008","21009","21010","21015","21022","21027","21029","21031","21033","21035","21037","21039","21041","21042","21043","21044","21045","21046","21047","21048","21049","21050","21051","21055","21056","21057","21066","21071","21073","21075","21077","21079","21081","21082","21083","21084","21085","21086","21087","21088","21094","21098","21105","21107","21109","21111","21112","21113","21115","21129","21131","21132","21133","21134","21135","21136","21137","21147","21149","21150","21151","21152","21153","21154","21155","21156","21157","21158","21159","21160","21161","21162","21163","21164","21165","21166","21167","21168","21170","21171","21172","21175","21176","21177","21178","21179","21180","21181","21182","21183","21184","21185","21202","21203","21204","21206","21207","21209","21210","21217","21218","21220","21224","21227","21228","21231","21232","21233","21234","21235","21236","21239","21241","21242","21244","21248","21249","21250","21251","21255","21256","21258","21259","21261","21262","21263","21264","21266","21267","21268","21271","21272","21274","21275","21276","21279","21300","21301","21302","21303","21304","21305","21306","21307","21308","21309","21310","21311","21312","21313","21314","21315","21316","21317","21318","21319","21320","21330","21331","21332","21333","21335","21337","21339","21351","21352","21354","21355","21357","21358","21360","21365","21366","21368","21369","21371","21372","21373","21376","21377","21379","21380","21382","21383","21385","21386","21388","21389","21391","21392","21394","21395","21397","21398","21400","21401","21403","21406","21407","21409","21411","21412","21413","21414","21415","21416","21420","21421","21423","21429","21430","21431","21432","21435","21436","21438","21439","21441","21442","21444","21445","21447","21449","21451","21452","21453","21454","21455","21460","21462","21465","21470","21471","21472","21473","21474","21481","21483","21484","21485","21486","21487","21490","21493","21494","21495","21496","21497","21498","21500","21502","21503","21504","21505","21509","21510","21511","21514","21516","21517","21518","21521","21522","21524","21526","21527","21529","21601","21602","21603","21604","21605","21606","21611","21614","21624","21625","21629","21630","21631","21635","21636","21637","21640","21641","21643","21644","21646","21647","21649","21651","21652","21653","21654","21655","21656","21657","21658","21659","21660","21661","21662","21670","21676","21677","21678","21680","21682","21683","21684","21694","21695","21698","21699","21702","21703","21706","21707","21708","21709","21710","21712","21714","21717","21718","21720","21721","21723","21724","21726","21727","21728","21729","21730","21732","21734","21737","21739","21741","21742","21745","21755","21756","21758","21759","21762","21763","21765","21766","21767","21769","21770","21772","21773","21775","21776","21778","21779","21781","21782","21785","21787","21789","22001","22002","22003","22004","22005","22006","22007","22008","22009","22010","22011","22012","22013","22014","22015","22016","22017","22021","22022","22023","22032","22033","22034","22035","22036","22037","22039","22041","22043","22045","22047","22049","22051","22052","22053","22054","22055","22056","22057","22058","22059","22060","22061","22062","22069","22070","22071","22078","22079","22081","22083","22085","22087","22089","22091","22092","22093","22094","22095","22096","22097","22098","22099","22102","22109","22111","22113","22115","22117","22119","22120","22121","22122","22123","22124","22125","22126","22127","22128","22129","22130","22139","22140","22143","22145","22147","22149","22151","22152","22159","22161","22162","22163","22164","22172","22175","22177","22179","22201","22202","22203","22204","22205","22206","22207","22208","22209","22210","22211","22212","22213","22214","22215","22216","22217","22218","22219","22220","22222","22231","22232","22233","22234","22235","22236","22237","22238","22239","22240","22246","22247","22248","22249","22250","22253","22254","22255","22256","22275","22276","22277","22278","22279","22280","22281","22282","22283","22284","22285","22287","22288","22289","22290","22291","22292","22293","22294","22297","22299","22301","22303","22305","22307","22309","22311","22312","22313","22314","22315","22316","22317","22323","22331","22332","22335","22337","22339","22341","22342","22343","22344","22345","22357","22359","22361","22362","22363","22364","22365","22366","22367","22368","22369","22371","22372","22373","22374","22376","22389","22391","22393","22395","22397","22399","22401","22402","22403","22404","22413","22415","22417","22419","22421","22422","22423","22424","22425","22428","22429","22430","22431","22432","22433","22449","22450","22451","22453","22455","22457","22459","22501","22502","22503","22504","22505","22506","22507","22508","22509","22510","22515","22520","22521","22523","22525","22527","22529","22531","22532","22533","22534","22540","22545","22547","22549","22551","22552","22557","22559","22561","22562","22563","22564","22565","22566","22567","22568","22569","22570","22571","22572","22573","22585","22587","22589","22591","22592","22593","22594","22595","22596","22600","22603","22605","22607","22609","22701","22702","22703","22704","22705","22706","22707","22708","22709","22710","22711","22712","22713","22714","22715","22716","22717","22718","22730","22742","22743","22744","22745","22746","22747","22748","22750","22754","22755","22756","22757","22758","22761","22763","22765","22767","22769","22770","22771","22772","22773","22774","22775","22776","22777","22778","22779","22780","22781","22782","22783","22784","22785","22787","22788","22789","22790","22791","22792","22793","22794","22795","22796","22797","22798","22799","22801","22802","22803","22804","22805","22806","22807","22808","22809","22810","22811","22812","22813","22824","22825","22826","22827","22828","22831","22832","22833","22834","22839","22840","22841","22842","22844","22846","22848","22850","22851","22858","22859","22860","22861","22864","22865","22866","22867","22869","22870","22871","22872","22873","22874","22876","22880","22881","22882","22883","22885","22889","22901","22902","22903","22904","22905","22906","22907","22908","22916","22921","22923","22926","22927","22929","22933","22934","22935","22936","22937","22939","22941","22942","22943","22946","22949","22952","22955","22956","22958","22959","22961","22962","22964","22965","22967","22969","23400","23501","23502","23503","23504","23505","23506","23507","23508","23509","23510","23516","23517","23533","23538","23539","23540","23541","23542","23543","23544","23546","23547","23552","23554","23556","23558","23560","23562","23564","23566","23568","23569","23570","23581","23582","23584","23585","23586","23587","23588","23589","23590","23600","23601","23602","23603","23606","23608","23611","23615","23616","23617","23619","23623","23626","23627","23628","23629","23661","23662","23663","23665","23669","23683","23684","23685","23686","23689","23691","23692","23693","23694","23697","23701","23714","23715","23717","23719","23721","23722","23723","23724","23730","23738","23743","23744","23746","23747","23749","23751","23752","23753","23758","23763","23764","23769","23771","23772","23773","23774","23775","23777","23779","23781","23782","23783","23784","23785","23791","23792","23795","23812","23813","23815","23816","23818","23820","23821","23823","23824","23826","23827","23829","23831","23832","23833","23834","23835","23836","23837","23840","23841","23843","23845","23847","23857","23858","23860","23863","23864","23866","23867","23869","23871","23872","23873","23877","23879","23881","23883","23896","23898","23899","23901","23902","23903","23904","23909","23911","23919","23923","23935","23936","23942","23946","23948","23951","23952","23953","23957","23958","23966","23968","23970","23972","23974","23992","23996","23999","24011","24012","24013","24014","24015","24016","24017","24018","24019","24020","24021","24022","24023","24024","24025","24026","24027","24028","24029","24030","24031","24032","24033","24034","24035","24036","24037","24038","24039","24040","24041","24042","24043","24044","24046","24047","24048","24049","24062","24063","24065","24083","24085","24086","24088","24090","24091","24094","24095","24096","24097","24098","24099","24100","24103","24105","24106","24107","24109","24111","24113","24114","24116","24118","24119","24130","24131","24138","24139","24140","24141","24143","24145","24146","24147","24148","24149","24159","24161","24170","24171","24180","24181","24182","24183","24200","24211","24212","24214","24217","24220","24221","24222","24223","24226","24229","24232","24235","24238","24239","24241","24242","24244","24245","24247","24248","24250","24251","24253","24254","24256","24257","24259","24300","24306","24318","24319","24321","24326","24327","24329","24331","24332","24333","24334","24340","24349","24351","24354","24355","24357","24358","24360","24361","24363","24364","24366","24367","24369","24376","24389","24390","24392","24395","24398","24399","24401","24402","24404","24405","24407","24409","24420","24421","24422","24423","24424","24425","24426","24427","24428","24429","24501","24502","24503","24504","24505","24506","24507","24508","24509","24510","24511","24512","24513","24514","24515","24516","24517","24518","24524","24525","24530","24531","24534","24536","24537","24539","24552","24558","24559","24560","24561","24562","24563","24568","24569","24570","24571","24572","24576","24582","24583","24584","24585","24589","24590","24591","24594","24598","24599","24601","24602","24603","24604","24605","24606","24610","24613","24616","24619","24620","24622","24623","24625","24626","24628","24629","24631","24632","24634","24635","24637","24638","24640","24641","24643","24644","24646","24647","24649","24757","24768","24781","24782","24783","24784","24785","24787","24790","24791","24793","24794","24796","24797","24799","24800","24802","24803","24805","24806","24808","24809","24811","24813","24814","24816","24817","24819","24821","24822","24823","24824","24825","24826","24830","24837","24845","24846","24848","24849","24850","24851","24852","24853","24855","24857","24860","24861","24863","24864","24866","24867","24869","24870","24872","24873","24876","24878","24879","24881","24882","24884","24885","24887","24888","24890","24891","24893","24894","24896","24897","24899","24901","24902","24903","24904","24905","24906","24907","24908","24909","24910","24911","24912","24913","24914","24915","24916","24917","24918","24919","24920","24927","24928","24929","24930","24931","24932","24933","24937","24939","24941","24943","24944","24945","24955","24960","24963","24966","24967","24969","24972","24975","24976","24977","24980","24981","24983","24984","24986","24988","24989","24991","24992","24994","24996","24997","24999","25300","25320","25325","25331","25332","25333","25335","25336","25337","25342","25343","25344","25348","25355","25356","25358","25359","25361","25362","25364","25365","25368","25370","25371","25373","25376","25377","25379","25381","25382","25383","25386","25387","25389","25392","25401","25402","25403","25404","25405","25406","25407","25408","25409","25410","25411","25412","25421","25429","25430","25431","25436","25437","25438","25439","25442","25443","25444","25445","25446","25447","25449","25450","25451","25452","25453","25454","25455","25462","25469","25474","25479","25482","25485","25486","25487","25488","25489","25491","25492","25494","25495","25497","25499","25501","25502","25503","25504","25505","25506","25507","25508","25509","25510","25518","25520","25521","25522","25524","25541","25542","25543","25544","25548","25549","25551","25554","25557","25560","25563","25566","25567","25569","25572","25573","25575","25576","25578","25579","25581","25582","25584","25585","25587","25588","25590","25591","25593","25594","25596","25597","25599","25693","25697","25698","25699","25700","25704","25705","25706","25709","25712","25715","25718","25719","25721","25724","25725","25727","25729","25731","25732","25733","25734","25735","25736","25737","25738","25740","25742","25743","25744","25746","25761","25764","25765","25767","25770","25771","25772","25774","25776","25779","25782","25785","25786","25788","25791","25792","25794","25795","25797","25799","25801","25802","25803","25804","25805","25806","25807","25813","25821","25826","25827","25828","25829","25832","25836","25837","25838","25840","25842","25845","25849","25850","25852","25853","25855","25856","25858","25859","25860","25862","25863","25864","25866","25867","25869","25870","25872","25873","25876","25878","25879","25881","25882","25884","25885","25887","25889","25891","25892","25893","25894","25899","25911","25912","25913","25917","25920","25923","25924","25926","25927","25938","25946","25947","25948","25949","25961","25962","25963","25964","25965","25966","25967","25968","25969","25970","25980","25985","25986","25992","25996","25997","25999","26007","26009","26014","26015","26016","26030","26039","26043","26044","26045","26046","26051","26052","26053","26054","26060","26061","26062","26063","26064","26065","26066","26067","26068","26069","26070","26071","26072","26073","26074","26075","26076","26077","26078","26079","26080","26081","26082","26083","26084","26085","26086","26087","26088","26090","26091","26092","26100","26101","26102","26105","26106","26107","26108","26109","26110","26111","26112","26113","26114","26115","26116","26117","26118","26119","26121","26122","26123","26125","26127","26129","26131","26133","26135","26138","26139","26140","26141","26146","26147","26148","26149","26150","26151","26158","26160","26161","26162","26163","26164","26169","26170","26171","26172","26173","26177","26178","26180","26181","26182","26183","26188","26197","26198","26199","26203","26209","26210","26211","26215","26216","26217","26219","26301","26302","26303","26304","26305","26306","26307","26316","26329","26330","26331","26340","26341","26342","26345","26346","26349","26351","26352","26354","26355","26356","26357","26358","26359","26360","26361","26362","26363","26365","26368","26369","26370","26376","26377","26379","26380","26382","26384","26386","26388","26389","26390","26391","26392","26394","26398","26399","26400","26401","26409","26410","26411","26412","26414","26415","26416","26417","26419","26420","26421","26422","26423","26425","26427","26428","26434","26435","26436","26437","26441","26442","26443","26446","26447","26448","26449","26452","26453","26454","26455","26456","26457","26458","26465","26466","26467","26468","26469","26474","26476","26477","26478","26479","26480","26481","26486","26487","26489","26491","26492","26493","26494","26495","26496","26501","26506","26519","26520","26524","26525","26526","26529","26532","26533","26534","26535","26536","26537","26538","26548","26549","26550","26553","26556","26557","26558","26559","26560","26561","26562","26563","26564","26565","26571","26572","26573","26574","26579","26581","26582","26583","26584","26585","26586","26587","26588","26589","26590","26603","26605","26607","26619","26620","26623","26624","26629","26632","26633","26634","26635","26639","26641","26642","26643","26644","26645","26653","26655","26664","26665","26670","26671","26672","26676","26677","26678","26683","26684","26685","26689","26691","26692","26693","26694","26695","26696","26697","26698","26699","26700","26701","26702","26703","26704","26721","26723","26725","26730","26731","26733","26736","26737","26738","26739","26740","26741","26742","26743","26744","26745","26746","26747","26748","26749","26757","26759","26761","26762","26763","26764","26765","26766","26767","26768","26769","26770","26771","26772","26786","26787","26789","26793","26794","26802","26806","26808","26810","26817","26818","26819","26820","26821","26826","26827","26828","26831","26832","26833","26835","26842","26843","26844","26845","26847","26849","26851","26852","26853","26854","26855","26856","26857","26858","26862","26863","26869","26871","26882","26883","26884","26888","26889","26892","26893","26894","26897","26898","26899","26900","26901","26903","26904","26905","26906","26907","26909","26911","26912","26913","26914","26919","26925","26926","26930","26931","26935","26936","26937","26939","26954","26963","26969","27201","27202","27203","27204","27209","27211","27222","27223","27224","27225","27226","27232","27233","27234","27235","27239","27240","27241","27243","27244","27245","27246","27248","27249","27251","27252","27254","27257","27259","27261","27262","27263","27264","27265","27266","27267","27268","27270","27271","27279","27280","27281","27283","27295","27296","27298","27299","27300","27301","27302","27303","27304","27305","27308","27309","27310","27313","27314","27315","27316","27317","27318","27319","27321","27322","27324","27326","27327","27330","27333","27334","27335","27336","27337","27339","27341","27342","27343","27344","27345","27346","27347","27348","27349","27356","27357","27363","27364","27365","27367","27368","27369","27370","27374","27375","27376","27377","27378","27383","27386","27387","27389","27391","27392","27393","27394","27395","27400","27404","27409","27410","27412","27413","27414","27415","27416","27419","27421","27422","27423","27424","27425","27432","27433","27438","27439","27440","27442","27443","27444","27446","27447","27449","27451","27452","27453","27454","27455","27456","27457","27458","27459","27464","27466","27470","27472","27474","27476","27478","27483","27484","27485","27486","27487","27488","27489","27490","27491","27492","27493","27494","27498","27499","27501","27502","27503","27504","27505","27506","27507","27508","27509","27510","27511","27512","27515","27516","27517","27518","27519","27522","27523","27524","27525","27526","27528","27531","27532","27533","27534","27537","27538","27539","27540","27541","27554","27568","27570","27572","27574","27576","27578","27580","27607","27608","27609","27612","27613","27614","27616","27619","27620","27621","27624","27628","27633","27639","27701","27702","27703","27704","27706","27709","27711","27717","27718","27721","27722","27723","27726","27729","27731","27732","27733","27734","27735","27736","27737","27738","27747","27749","27751","27753","27755","27766","27767","27768","27770","27771","27777","27778","27779","27780","27781","27782","27783","27784","27793","27794","27795","27798","27799","27801","27802","27804","27809","28001","28002","28003","28004","28006","28007","28008","28009","28010","28011","28012","28013","28014","28015","28016","28017","28018","28019","28020","28021","28022","28023","28024","28025","28026","28027","28028","28029","28030","28031","28032","28033","28034","28035","28036","28037","28038","28039","28040","28041","28042","28043","28044","28045","28046","28047","28048","28049","28050","28051","28052","28053","28054","28055","28056","28057","28058","28059","28060","28061","28062","28063","28064","28065","28066","28067","28068","28069","28070","28071","28072","28073","28074","28075","28076","28077","28078","28079","28080","28088","28089","28091","28092","28093","28094","28095","28096","28100","28101","28102","28103","28104","28105","28106","28107","28108","28111","28154","28155","28156","28157","28158","28159","28160","28161","28162","28163","28164","28165","28166","28167","28168","28169","28170","28171","28172","28173","28174","28177","28178","28179","28180","28181","28182","28183","28184","28185","28186","28187","28188","28189","28190","28192","28195","28197","28199","28200","28201","28203","28205","28207","28209","28211","28213","28215","28217","28219","28221","28222","28223","28224","28227","28237","28239","28241","28242","28243","28244","28259","28261","28262","28263","28264","28275","28277","28279","28281","28282","28283","28284","28285","28286","28287","28288","28289","28295","28296","28297","28305","28307","28309","28311","28312","28313","28314","28315","28323","28325","28327","28329","28331","28332","28333","28334","28335","28336","28339","28353","28355","28357","28359","28361","28362","28363","28365","28366","28368","28369","28370","28371","28372","28373","28374","28375","28376","28377","28378","28379","28380","28381","28382","28383","28384","28385","28386","28387","28388","28389","28390","28391","28392","28393","28394","28395","28400","28700","28701","28702","28703","28717","28719","28721","28722","28723","28724","28725","28726","28727","28728","28729","28730","28733","28734","28735","28740","28741","28742","28747","28748","28750","28751","28755","28757","28759","28761","28762","28763","28764","28765","28777","28779","28784","28785","28788","28790","28816","28817","28818","28819","28820","28821","28822","28823","28824","28832","28833","28834","28835","28837","28838","28839","28840","28844","28845","28846","28847","28848","28849","28852","28853","28855","28857","28858","28859","28860","28861","28865","28866","28867","28869","28870","28871","28872","28873","28876","28877","28879","29200","29201","29202","29203","29204","29205","29206","29207","29216","29218","29219","29220","29221","29223","29225","29227","29229","29231","29232","29233","29234","29235","29236","29255","29256","29258","29259","29260","29261","29262","29270","29296","29297","29303","29304","29305","29306","29308","29309","29310","29313","29314","29315","29320","29321","29323","29326","29328","29329","29330","29331","29332","29333","29336","29339","29340","29342","29345","29346","29348","29351","29352","29353","29355","29356","29358","29359","29361","29362","29364","29365","29367","29369","29371","29372","29374","29377","29378","29379","29384","29386","29389","29390","29392","29393","29394","29396","29399","29401","29402","29403","29410","29413","29416","29431","29432","29433","29434","29435","29439","29445","29446","29447","29451","29452","29453","29456","29459","29460","29462","29465","29468","29471","29472","29473","29475","29476","29478","29479","29481","29482","29484","29485","29487","29488","29490","29491","29493","29494","29496","29497","29499","29523","29525","29543","29544","29545","29546","29549","29550","29553","29554","29556","29559","29562","29565","29571","29572","29574","29575","29576","29578","29579","29581","29582","29584","29585","29587","29588","29590","29591","29593","29594","29597","29599","29601","29602","29603","29604","29605","29606","29611","29612","29614","29623","29624","29625","29626","29627","29633","29634","29635","29636","29637","29640","29641","29643","29644","29646","29649","29651","29652","29653","29654","29655","29656","29657","29664","29675","29676","29677","29681","29683","29684","29685","29686","29690","29691","29693","29699","30001","30002","30003","30004","30005","30006","30007","30008","30009","30010","30011","30012","30013","30014","30015","30016","30017","30018","30019","30020","30021","30022","30023","30024","30025","30026","30027","30028","30029","30030","30031","30032","30033","30034","30035","30036","30037","30038","30039","30040","30041","30042","30043","30044","30045","30046","30047","30048","30049","30050","30051","30052","30053","30054","30055","30056","30057","30058","30059","30060","30061","30062","30063","30064","30065","30066","30099","30100","30101","30102","30103","30104","30113","30114","30115","30116","30117","30118","30119","30120","30121","30122","30123","30124","30125","30126","30127","30128","30129","30130","30131","30132","30133","30134","30135","30136","30137","30138","30139","30140","30141","30142","30144","30145","30146","30147","30148","30149","30150","30151","30152","30153","30154","30155","30156","30157","30159","30161","30163","30165","30167","30169","30171","30173","30175","30177","30179","30181","30200","30201","30401","30402","30403","30404","30405","30417","30419","30421","30422","30423","30424","30425","30426","30427","30428","30429","30430","30431","30432","30433","30440","30441","30449","30451","30453","30455","30457","30459","30501","30502","30503","30504","30505","30506","30512","30513","30514","30515","30517","30519","30521","30531","30532","30533","30539","30541","30542","30543","30544","30545","30550","30551","30552","30553","30559","30594","30595","30596","30597","30598","30599","30600","30601","30602","30603","30604","30605","30606","30611","30612","30613","30615","30616","30619","30620","30621","30622","30623","30625","30627","30629","30631","30632","30633","30634","30635","30636","30637","30645","30646","30647","30648","30649","30650","30655","30657","30659","30661","30662","30664","30669","30671","30682","30683","30684","30685","30686","30688","30689","30690","30691","30692","30693","30700","30801","30802","30803","30804","30805","30808","30809","30811","30812","30813","30816","30817","30818","30820","30821","30823","30826","30827","30832","30833","30834","30835","30836","30837","30838","30839","30840","30842","30843","30846","30847","30851","30853","30855","30856","30857","30858","30859","30860","30864","30865","30866","30867","30868","30872","30873","30875","30876","30880","30888","30890","30891","30892","30893","30896","30900","30901","30902","30903","30904","30907","30908","30916","30917","30918","30920","30921","30926","30927","30928","30929","30930","30938","30939","30940","30941","30942","30944","30945","30952","30953","30954","30955","30956","30957","30959","30960","30966","30967","30968","30970","30974","30975","30976","30982","30983","30984","30988","30989","31001","31002","31003","31007","31008","31013","31014","31015","31020","31021","31022","31023","31028","31036","31041","31042","31043","31044","31045","31046","31047","31051","31052","31056","31059","31061","31069","31070","31071","31073","31074","31079","31084","31089","31101","31102","31103","31104","31105","31106","31107","31108","31109","31110","31111","31112","31113","31114","31120","31121","31126","31127","31128","31129","31130","31131","31132","31134","31135","31137","31139","31141","31151","31152","31153","31154","31157","31158","31159","31162","31163","31164","31167","31171","31174","31175","31177","31180","31185","31186","31188","31189","31191","31195","31199","31201","31202","31203","31204","31205","31206","31207","31208","31209","31210","31211","31213","31218","31221","31224","31226","31228","31232","31234","31235","31236","31238","31241","31246","31247","31249","31251","31252","31253","31254","31255","31256","31257","31262","31263","31270","31272","31273","31275","31286","31287","31288","31289","31290","31291","31295","31300","31303","31304","31305","31311","31312","31313","31319","31501","31502","31504","31505","31506","31507","31509","31510","31511","31512","31513","31515","31519","31520","31521","31522","31533","31535","31542","31543","31547","31552","31553","31554","31555","31556","31557","31558","31559","31561","31562","31563","31564","31565","31566","31567","31568","31569","31577","31580","31582","31586","31587","31588","31592","31593","31595","31596","31597","31598","31600","31603","31604","31606","31607","31608","31609","31613","31618","31619","31621","31622","31623","31626","31627","31628","31629","31632","31633","31634","31636","31637","31638","31641","31642","31643","31644","31645","31646","31647","31650","31653","31655","31664","31669","31673","31675","31676","31677","31678","31679","31681","31682","31683","31688","31691","31693","31694","31695","31698","31699","31700","31702","31703","31704","31707","31708","31710","31711","31712","31714","31715","31717","31718","31719","31721","31722","31723","31724","31725","31726","31727","31729","31730","31735","31737","31749","31751","31752","31753","31754","31755","31756","31757","31758","31759","31760","31761","31762","31763","31770","31774","31775","31776","31777","31778","31779","31780","31781","31783","31784","31785","31787","31789","31793","31794","31795","31796","31797","31798","31810","31812","31825","31826","31827","31828","31829","31830","31832","31833","31834","31836","31840","31841","31842","31848","31849","31850","31851","31855","31856","31857","31860","31863","31864","31865","31867","31868","32001","32002","32003","32004","32005","32006","32007","32008","32009","32010","32011","32012","32013","32014","32015","32016","32017","32018","32019","32020","32021","32027","32028","32033","32038","32039","32042","32044","32045","32046","32049","32051","32052","32054","32055","32058","32060","32061","32063","32064","32065","32066","32067","32068","32069","32070","32071","32075","32076","32077","32078","32079","32080","32099","32100","32102","32105","32107","32108","32109","32110","32111","32112","32113","32120","32121","32122","32123","32124","32130","32131","32132","32133","32134","32139","32211","32212","32213","32214","32215","32216","32217","32218","32219","32220","32221","32222","32223","32224","32225","32226","32227","32228","32229","32230","32231","32232","32255","32257","32268","32269","32270","32271","32274","32278","32279","32280","32281","32283","32285","32289","32291","32292","32293","32294","32295","32300","32310","32312","32325","32326","32327","32328","32329","32332","32337","32339","32340","32342","32346","32351","32352","32353","32361","32362","32363","32364","32369","32371","32372","32373","32374","32375","32376","32377","32378","32379","32380","32381","32382","32383","32384","32385","32386","32387","32388","32389","32390","32391","32392","32393","32399","32400","32402","32404","32405","32417","32418","32419","32420","32421","32423","32425","32427","32429","32437","32438","32439","32440","32443","32447","32449","32451","32455","32457","32458","32459","32467","32469","32470","32471","32473","32479","32501","32502","32503","32504","32505","32506","32507","32508","32509","32510","32511","32512","32513","32521","32522","32524","32525","32529","32540","32543","32545","32547","32549","32554","32555","32556","32557","32558","32564","32565","32566","32567","32568","32582","32584","32585","32586","32587","32588","32589","32590","32591","32602","32603","32604","32606","32609","32631","32632","32633","32634","32635","32636","32637","32638","32641","32642","32646","32647","32655","32657","32676","32677","32678","32679","32683","32689","32690","32691","32694","32695","32696","32699","32701","32702","32703","32704","32705","32706","32707","32708","32709","32710","32711","32712","32713","32714","32715","32716","32717","32718","32719","32720","32721","32729","32730","32732","32734","32738","32739","32745","32746","32747","32748","32749","32750","32751","32752","32753","32754","32756","32758","32760","32791","32792","32793","32794","32805","32806","32807","32808","32816","32817","32818","32819","32820","32823","32825","32826","32827","32828","32832","32833","32834","32835","32839","33001","33002","33003","33004","33005","33006","33014","33026","33027","33028","33029","33030","33034","33035","33036","33039","33041","33042","33043","33044","33045","33046","33047","33048","33049","33050","33051","33052","33053","33054","33055","33056","33057","33058","33065","33066","33071","33072","33073","33075","33076","33078","33087","33089","33090","33091","33093","33094","33095","33096","33098","33100","33102","33104","33106","33119","33120","33121","33122","33125","33129","33130","33131","33132","33133","33142","33143","33144","33145","33146","33154","33155","33156","33157","33161","33165","33166","33167","33168","33169","33170","33175","33176","33178","33179","33181","33182","33184","33185","33186","33189","33241","33242","33243","33244","33245","33246","33247","33248","33249","33250","33251","33252","33253","33254","33255","33256","33257","33258","33259","33260","33261","33262","33263","33275","33276","33278","33279","33281","33282","33294","33295","33296","33297","33298","33299","33306","33307","33310","33311","33312","33314","33315","33316","33317","33318","33319","33321","33324","33325","33326","33330","33332","33333","33334","33335","33339","33340","33341","33342","33343","33344","33345","33346","33347","33348","33349","33350","33351","33352","33353","33354","33355","33356","33357","33363","33364","33365","33366","33367","33368","33369","33372","33373","33374","33375","33378","33379","33380","33381","33383","33384","33386","33390","33393","33394","33395","33397","33398","33399","33400","33401","33402","33403","33404","33405","33406","33407","33408","33409","33411","33412","33413","33414","33415","33416","33417","33418","33419","33420","33422","33424","33425","33426","33428","33429","33430","33433","33434","33435","33436","33441","33442","33443","33444","33449","33451","33501","33502","33503","33504","33505","33506","33507","33508","33509","33510","33511","33512","33513","33514","33515","33516","33517","33518","33519","33520","33521","33522","33523","33524","33525","33526","33527","33528","33529","33530","33531","33532","33541","33542","33543","33544","33545","33546","33547","33548","33549","33573","33574","33575","33576","33577","33578","33579","33580","33581","33582","33583","33584","33590","33591","33594","33595","33596","33597","33598","33600","33602","33604","33605","33607","33609","33611","33613","33615","33617","33619","33621","33622","33623","33624","33625","33626","33627","33628","33629","33630","33634","33640","33644","33645","33647","33649","33651","33652","33653","33659","33687","33689","33696","33697","33699","33703","33719","33729","33731","33732","33733","33739","33748","33749","33750","33751","33756","33758","33759","33760","33761","33762","33763","33767","33768","33769","33775","33776","33777","33778","33779","33780","33781","33783","33784","33785","33786","33788","33790","33791","33792","33793","33794","33798","33801","33803","33804","33805","33806","33807","33813","33814","33815","33816","33818","33819","33820","33824","33825","33826","33829","34001","34002","34003","34004","34005","34006","34007","34008","34009","34010","34011","34012","34013","34014","34015","34016","34017","34018","34019","34020","34021","34022","34023","34024","34025","34026","34027","34028","34029","34030","34031","34032","34033","34034","34035","34036","34037","34038","34039","34040","34041","34057","34058","34059","34060","34063","34064","34065","34066","34067","34070","34071","34080","34081","34082","34098","34099","34100","34101","34102","34103","34104","34105","34106","34107","34108","34109","34110","34111","34112","34113","34114","34115","34117","34119","34121","34123","34125","34127","34128","34130","34131","34132","34134","34194","34195","34196","34197","34198","34199","34200","34201","34202","34203","34204","34207","34208","34209","34212","34216","34217","34218","34219","34225","34226","34227","34228","34229","34233","34234","34235","34236","34237","34238","34242","34246","34247","34248","34249","34250","34252","34253","34254","34255","34257","34258","34260","34261","34262","34264","34265","34266","34270","34271","34272","34273","34277","34278","34279","34281","34282","34283","34286","34287","34289","34291","34292","34293","34295","34296","34298","34299","34300","34302","34303","34305","34306","34308","34309","34311","34312","34314","34315","34317","34318","34320","34321","34323","34326","34327","34329","34331","34332","34333","34334","34335","34346","34353","34355","34356","34357","34359","34361","34362","34363","34369","34373","34374","34376","34379","34380","34381","34385","34386","34388","34389","34390","34391","34393","34396","34399","34401","34402","34403","34404","34405","34408","34414","34418","34419","34420","34421","34423","34431","34432","34434","34435","34437","34439","34440","34441","34442","34443","34444","34445","34454","34458","34459","34460","34461","34466","34467","34468","34471","34472","34474","34477","34479","34481","34482","34483","34484","34485","34486","34487","34494","34495","34497","34502","34508","34509","34513","34516","34519","34521","34522","34523","34524","34525","34526","34535","34537","34547","34549","34551","34552","34553","34554","34558","34560","34567","34568","34569","34570","34574","34576","34577","34578","34582","34583","34584","34585","34587","34588","34590","34593","34596","34599","34601","34602","34603","34606","34607","34613","34619","34621","34622","34623","34626","34628","34629","34630","34632","34633","34637","34639","35001","35002","35003","35004","35005","35006","35007","35008","35009","35010","35011","35017","35018","35020","35021","35031","35032","35033","35034","35035","35036","35037","35039","35041","35043","35066","35067","35068","35069","35075","35076","35078","35080","35083","35085","35086","35088","35091","35094","35095","35096","35097","35098","35099","35100","35102","35104","35105","35106","35107","35108","35110","35111","35112","35114","35116","35117","35119","35201","35202","35203","35204","35205","35216","35228","35230","35232","35236","35237","35239","35251","35252","35253","35254","35260","35267","35268","35269","35274","35275","35276","35279","35282","35283","35285","35287","35288","35301","35302","35305","35311","35312","35315","35316","35317","35318","35321","35325","35327","35329","35331","35332","35333","35334","35335","35336","35337","35338","35339","35340","35346","35347","35348","35349","35350","35351","35352","35353","35354","35355","35356","35357","35358","35359","35360","35380","35381","35383","35384","35385","35386","35387","35388","35390","35392","35394","35396","35398","35399","35400","35402","35406","35407","35410","35411","35412","35415","35416","35417","35418","35419","35420","35423","35424","35425","35428","35429","35432","35435","35436","35437","35440","35441","35442","35444","35445","35447","35448","35449","35452","35453","35454","35457","35460","35461","35463","35466","35469","35501","35502","35503","35504","35506","35507","35508","35509","35510","35516","35517","35519","35521","35522","35523","35524","35525","35526","35527","35528","35529","35530","35531","35532","35533","35534","35535","35536","35537","35538","35539","35545","35546","35547","35548","35549","35571","35573","35574","35576","35578","35579","35580","35581","35582","35583","35584","35585","35586","35599","35600","35605","35606","35607","35608","35613","35614","35615","35616","35619","35620","35621","35622","35624","35625","35626","35627","35630","35631","35633","35638","35641","35642","35644","35645","35647","35649","35661","35662","35663","35664","35665","35666","35667","35668","35673","35683","35684","35685","35686","35687","35688","35689","35690","35701","35702","35703","35708","35709","35710","35713","35714","35716","35719","35721","35722","35723","35724","35725","35726","35727","35728","35729","35745","35753","35754","35756","35757","35759","35760","35761","35764","35765","35767","35768","35771","35772","35773","35774","35779","35781","35785","35786","35789","35790","35792","35793","35794","35796","35797","35799","36001","36002","36003","36004","36005","36006","36007","36008","36009","36010","36011","36012","36013","36014","36015","36028","36029","36030","36032","36033","36034","36035","36036","36037","36039","36041","36043","36044","36046","36047","36076","36077","36078","36079","36080","36081","36082","36083","36084","36085","36086","36088","36089","36090","36093","36094","36095","36096","36100","36101","36103","36104","36105","36106","36110","36111","36112","36115","36116","36117","36119","36120","36121","36124","36125","36126","36129","36132","36133","36134","36137","36142","36143","36145","36146","36148","36149","36151","36154","36157","36158","36160","36161","36163","36166","36167","36169","36171","36172","36173","36174","36179","36187","36188","36189","36190","36199","36200","36201","36202","36205","36206","36208","36209","36211","36212","36214","36217","36219","36221","36222","36223","36224","36225","36226","36227","36228","36229","36230","36231","36237","36238","36242","36243","36244","36246","36247","36248","36249","36251","36262","36263","36266","36267","36269","36270","36271","36272","36273","36275","36277","36278","36280","36282","36284","36286","36287","36289","36291","36292","36293","36294","36295","36296","36302","36304","36305","36307","36308","36309","36310","36318","36320","36323","36324","36325","36326","36329","36331","36332","36333","36338","36339","36341","36352","36353","36355","36356","36358","36359","36360","36361","36364","36367","36369","36371","36372","36373","36374","36375","36380","36381","36389","36391","36392","36393","36396","36399","36400","36404","36414","36419","36421","36422","36423","36424","36427","36433","36448","36452","36456","36457","36460","36466","36467","36469","37001","37002","37003","37004","37005","37006","37007","37008","37009","37010","37011","37012","37013","37014","37015","37016","37017","37018","37019","37020","37021","37022","37023","37024","37025","37026","37027","37028","37029","37030","37031","37068","37069","37070","37073","37075","37077","37079","37081","37083","37085","37086","37087","37089","37093","37094","37095","37096","37097","37099","37100","37104","37105","37106","37107","37108","37115","37116","37117","37120","37121","37122","37124","37125","37127","37130","37133","37136","37137","37139","37141","37142","37143","37144","37145","37146","37152","37154","37162","37163","37164","37165","37170","37171","37172","37173","37175","37176","37177","37178","37181","37182","37183","37186","37191","37192","37194","37197","37199","37200","37201","37202","37203","37204","37205","37206","37213","37214","37215","37216","37217","37218","37230","37231","37235","37236","37237","37238","37242","37247","37249","37251","37252","37253","37254","37255","37256","37257","37258","37267","37269","37276","37277","37278","37281","37282","37284","37285","37287","37290","37291","37293","37294","37296","37297","37299","37301","37302","37308","37318","37321","37327","37339","37345","37351","37352","37355","37359","37401","37402","37403","37404","37405","37406","37412","37421","37422","37423","37424","37431","37434","37435","37438","37439","37441","37442","37444","37445","37501","37502","37503","37504","37505","37506","37507","37508","37509","37520","37535","37539","37541","37542","37552","37553","37554","37555","37556","37557","37558","37559","37563","37564","37565","37566","37568","37569","37571","37572","37574","37575","37576","37577","37581","37584","37586","37589","37591","37592","37593","37594","37595","37596","37597","37600","37601","37603","37615","37616","37617","37619","37620","37622","37623","37624","37627","37628","37629","37632","37633","37635","37639","37640","37642","37643","37647","37649","37651","37652","37653","37654","37655","37656","37669","37671","37675","37676","37677","37678","37688","37689","37690","37691","37692","37696","37697","37698","37699","38001","38002","38003","38004","38005","38006","38007","38008","38009","38010","38011","38012","38013","38014","38015","38016","38017","38018","38019","38020","38021","38022","38023","38024","38025","38026","38027","38028","38029","38030","38031","38032","38033","38034","38035","38036","38037","38038","38039","38049","38058","38082","38083","38084","38089","38090","38091","38092","38093","38094","38095","38096","38097","38098","38100","38102","38104","38106","38108","38110","38112","38114","38116","38118","38120","38122","38124","38126","38130","38131","38132","38133","38140","38142","38143","38144","38150","38151","38152","38154","38159","38162","38165","38166","38167","38168","38170","38173","38174","38176","38177","38179","38201","38202","38203","38204","38205","38206","38207","38208","38209","38210","38213","38214","38223","38226","38228","38229","38231","38236","38237","38239","38241","38242","38243","38244","38245","38246","38247","38259","38266","38268","38269","38271","38272","38274","38275","38277","38279","38281","38282","38283","38284","38285","38286","38287","38288","38289","38296","38299","38300","38302","38304","38312","38315","38316","38319","38321","38322","38324","38325","38327","38329","38331","38332","38333","38334","38335","38336","38337","38338","38344","38345","38346","38350","38364","38367","38368","38372","38373","38375","38376","38378","38379","38381","38382","38384","38387","38401","38402","38403","38404","38405","38406","38407","38408","38409","38410","38415","38416","38417","38431","38432","38433","38434","38435","38436","38438","38439","38440","38442","38444","38446","38448","38458","38459","38461","38462","38464","38465","38467","38468","38470","38471","38473","38474","38476","38477","38479","38481","38486","38489","38501","38502","38503","38504","38505","38506","38507","38508","38509","38516","38518","38524","38525","38526","38527","38528","38530","38531","38533","38534","38536","38539","38540","38542","38543","38547","38550","38551","38553","38554","38556","38557","38559","38621","38622","38628","38629","38630","38631","38632","38633","38634","38637","38640","38642","38644","38659","38661","38665","38667","38668","38669","38670","38671","38672","38674","38678","38679","38680","38685","38686","38687","38688","38690","38691","38692","38693","38694","38700","38704","38707","38709","38711","38712","38713","38714","38715","38717","38723","38729","38801","38802","38803","38804","38805","38806","38807","38808","38809","38817","38820","38822","38828","38829","38831","38832","38835","38836","38838","38841","38842","38843","38845","38855","38871","38875","38876","38877","38879","38881","38882","38883","38889","38895","38899","38900","38990","38991","38992","38993","38994","38995","38996","38997","38998","38999","39001","39002","39003","39004","39005","39006","39007","39008","39009","39010","39011","39012","39013","39014","39015","39016","39028","39029","39030","39034","39036","39040","39041","39043","39045","39047","39048","39069","39077","39078","39079","39080","39081","39082","39083","39084","39085","39087","39088","39090","39091","39092","39093","39094","39097","39098","39099","39100","39101","39104","39106","39108","39110","39112","39114","39116","39118","39120","39122","39124","39126","39128","39130","39132","39133","39134","39135","39136","39137","39138","39139","39140","39141","39142","39143","39144","39145","39146","39147","39148","39149","39150","39151","39157","39158","39164","39167","39171","39172","39175","39176","39178","39179","39200","39201","39202","39203","39204","39205","39212","39217","39218","39221","39240","39241","39245","39249","39258","39261","39264","39279","39281","39282","39283","39284","39286","39288","39291","39301","39302","39307","39308","39309","39310","39311","39317","39319","39321","39322","39326","39331","39332","39333","39337","39338","39340","39343","39345","39356","39359","39365","39381","39382","39383","39387","39393","39397","39400","39401","39402","39404","39410","39418","39429","39430","39435","39439","39443","39444","39446","39448","39517","39524","39532","39533","39539","39551","39552","39553","39554","39555","39568","39576","39579","39585","39590","39596","39601","39602","39606","39611","39615","39616","39619","39621","39624","39626","39628","39629","39631","39632","39633","39638","39642","39646","39649","40001","40002","40003","40004","40005","40006","40007","40008","40009","40010","40011","40012","40013","40014","40015","40016","40017","40018","40019","40020","40021","40022","40023","40024","40025","40026","40027","40028","40029","40030","40031","40032","40033","40034","40035","40036","40037","40038","40039","40040","40041","40042","40043","40044","40045","40046","40047","40071","40072","40073","40074","40075","40078","40079","40080","40081","40082","40083","40084","40087","40088","40089","40090","40091","40092","40093","40094","40095","40096","40097","40099","40100","40101","40102","40103","40104","40105","40110","40111","40112","40150","40151","40153","40154","40155","40156","40157","40158","40159","40160","40161","40162","40163","40164","40165","40166","40167","40168","40169","40170","40171","40172","40173","40174","40175","40176","40177","40178","40179","40180","40181","40182","40183","40184","40185","40186","40187","40188","40189","40190","40191","40192","40193","40194","40195","40196","40197","40198","40199","40200","40201","40202","40203","40204","40205","40207","40208","40210","40211","40212","40213","40215","40217","40219","40221","40223","40225","40227","40229","40231","40233","40235","40237","40239","40242","40244","40247","40248","40250","40251","40252","40255","40256","40260","40300","40302","40340","40400","40401","40402","40403","40404","40405","40406","40407","40408","40409","40410","40416","40417","40418","40419","40420","40421","40422","40423","40424","40425","40426","40427","40428","40434","40435","40436","40437","40438","40440","40441","40443","40444","40463","40464","40466","40467","40468","40470","40472","40474","40476","40477","40479","40481","40482","40489","40501","40502","40503","40504","40505","40506","40507","40508","40509","40510","40511","40512","40513","40520","40521","40524","40525","40526","40528","40529","40530","40540","40541","40542","40543","40545","40547","40549","40551","40552","40553","40554","40555","40556","40557","40558","40559","40560","40561","40564","40565","40566","40568","40569","40570","40571","40576","40589","40591","40593","40595","40597","40599","40601","40602","40603","40604","40605","40608","40610","40625","40627","40629","40636","40637","40638","40639","40640","40641","40642","40644","40645","40646","40647","40650","40651","40652","40654","40655","40667","40668","40670","40671","40672","40673","40675","40677","40678","40679","40681","40682","40683","40684","40687","40688","40699","40701","40702","40703","40704","40705","40706","40707","40708","40709","40710","40711","40718","40721","40723","40724","40736","40737","40738","40739","40740","40741","40742","40745","40746","40748","40750","40764","40765","40766","40767","40768","40769","40770","40771","40772","40775","40776","40777","40784","40786","40789","40801","40802","40803","40804","40805","40806","40807","40808","40810","40811","40815","40816","40822","40831","40832","40833","40834","40835","40836","40837","40838","40839","40842","40843","40844","40845","40847","40848","40849","40851","40852","40853","40854","40855","40859","40860","40862","40863","40870","40871","40874","40875","40878","40880","40882","40883","40885","41001","41002","41003","41004","41005","41006","41007","41008","41009","41010","41011","41012","41013","41014","41015","41016","41017","41018","41019","41020","41021","41046","41047","41048","41049","41050","41052","41054","41061","41063","41065","41066","41068","41069","41100","41161","41162","41169","41171","41172","41179","41181","41182","41183","41189","41191","41192","41193","41194","41199","41200","41201","41202","41203","41204","41205","41206","41207","41208","41209","41210","41211","41212","41213","41214","41215","41220","41222","41236","41238","41239","41241","41259","41260","41261","41301","41302","41303","41304","41307","41308","41309","41310","41311","41312","41316","41317","41334","41335","41336","41337","41339","41340","41342","41343","41344","41352","41353","41354","41356","41357","41358","41363","41364","41366","41367","41368","41372","41373","41374","41376","41379","41401","41402","41403","41404","41405","41406","41407","41408","41409","41410","41411","41412","41413","41414","41415","41416","41424","41425","41426","41427","41428","41429","41430","41431","41432","41434","41435","41436","41450","41452","41453","41454","41455","41456","41457","41460","41462","41464","41466","41468","41469","41470","41472","41485","41486","41487","41488","41489","41490","41494","41495","41496","41499","41500","41501","41502","41512","41513","41515","41516","41517","41518","41519","41520","41521","41522","41523","41524","41527","41528","41529","41530","41531","41536","41538","41539","41540","41541","41542","41543","41544","41545","41546","41547","41548","41552","41553","41554","41561","41564","41565","41566","41569","41701","41702","41703","41704","41705","41706","41707","41708","41709","41710","41711","41712","41713","41719","41720","41721","41722","41725","41726","41727","41728","41729","41730","41731","41747","41748","41749","41751","41801","41802","41803","41804","41805","41806","41812","41823","41824","41825","41828","41829","41833","41836","41837","41838","41839","41840","41844","41849","42001","42002","42003","42004","42005","42006","42007","42008","42009","42010","42011","42012","42013","42014","42015","42016","42017","42018","42028","42029","42030","42031","42032","42033","42034","42035","42036","42037","42038","42039","42040","42041","42042","42043","42044","42045","42046","42047","42048","42049","42050","42051","42052","42060","42093","42094","42095","42096","42097","42098","42099","42100","42101","42103","42105","42107","42109","42111","42113","42115","42117","42119","42120","42121","42122","42123","42124","42125","42126","42127","42128","42129","42130","42131","42132","42133","42134","42135","42136","42137","42138","42139","42140","42201","42202","42203","42204","42205","42206","42207","42208","42209","42210","42211","42212","42213","42214","42215","42216","42217","42218","42219","42220","42230","42231","42232","42233","42234","42237","42238","42239","42240","42243","42245","42260","42265","42266","42267","42268","42269","42270","42271","42272","42273","42275","42277","42279","42281","42283","42285","42287","42289","42300","42301","42302","42303","42304","42305","42306","42310","42311","42327","42329","42331","42332","42333","42334","42335","42337","42339","42340","42342","42343","42347","42349","42351","42352","42353","42354","42355","42356","42357","42369","42371","42372","42373","42374","42387","42389","42399","42400","42401","42402","42404","42409","42410","42460","42461","42462","42463","42464","42465","42471","42477","42478","42479","42480","42481","42482","42489","42490","42491","42492","42493","42499","42501","42502","42503","42504","42505","42506","42507","42508","42509","42510","42511","42512","42513","42514","42515","42520","42521","42522","42523","42526","42527","42529","42530","42531","42540","42547","42549","42551","42553","42555","42566","42567","42568","42569","42570","42571","42572","42573","42574","42577","42579","42601","42602","42603","42604","42605","42606","42607","42608","42609","42610","42611","42612","42613","42621","42623","42624","42626","42627","42629","42630","42631","42640","42645","42646","42648","42649","42651","42653","42655","42657","42659","42661","42662","42663","42664","42665","42666","42667","42668","42669","42670","42676","42677","42697","42699","42701","42702","42703","42704","42705","42708","42715","42716","42717","42719","42755","42756","42757","42758","42759","42760","42761","42765","42766","42767","42769","42770","42781","42782","42783","42784","42785","42786","42787","42791","42799","42801","42802","42803","42804","42805","42806","42807","42808","42809","42810","42822","42823","42824","42825","42826","42828","42830","42831","42835","42840","42849","42850","42853","42855","42857","42859","42861","42862","42863","42864","42865","42866","42867","42871","42872","42873","42874","42875","42876","42895","42897","42899","42904","42905","42906","42907","42908","42909","42913","42914","42918","42926","42929","44001","44002","44003","44004","44005","44006","44007","44008","44009","44010","44011","44012","44013","44014","44015","44016","44017","44018","44019","44020","44021","44022","44023","44024","44025","44026","44027","44028","44029","44030","44031","44032","44033","44034","44035","44036","44037","44038","44039","44040","44041","44042","44043","44044","44045","44046","44047","44057","44058","44060","44061","44062","44063","44064","44082","44097","44098","44099","44100","44101","44102","44103","44104","44105","44106","44109","44110","44111","44112","44113","44115","44116","44117","44118","44119","44120","44121","44122","44123","44124","44125","44126","44127","44128","44129","44130","44131","44132","44133","44135","44137","44139","44141","44143","44145","44147","44149","44200","44201","44202","44203","44204","44205","44209","44210","44221","44222","44225","44227","44229","44231","44232","44233","44234","44235","44236","44241","44242","44243","44261","44263","44265","44267","44269","44271","44272","44273","44274","44275","44280","44281","44285","44287","44289","44291","44292","44293","44294","44309","44311","44312","44313","44316","44319","44328","44329","44331","44332","44333","44339","44341","44342","44343","44344","44357","44359","44361","44362","44369","44371","44372","44374","44379","44381","44382","44383","44388","44390","44391","44392","44401","44402","44403","44404","44405","44406","44501","44502","44503","44504","44505","44506","44507","44508","44509","44510","44511","44517","44518","44519","44520","44530","44532","44534","44536","44541","44542","44543","44544","44545","44546","44547","44548","44549","44550","44551","44560","44561","44563","44569","44573","44575","44577","44579","44581","44601","44602","44603","44604","44605","44606","44607","44608","44613","44621","44623","44625","44627","44628","44629","44638","44639","44641","44647","44649","44651","44652","44653","44701","44702","44703","44704","44705","44706","44707","44708","44709","44710","44711","44712","44713","44714","44715","44716","44717","44718","44719","44720","44721","44722","44723","44724","44725","44726","44727","44728","44735","44736","44737","44746","44747","44750","44769","44770","44771","44772","44773","44774","44775","44776","44777","44778","44779","44780","44781","44782","44784","44785","44787","44789","44791","44793","44795","44797","44799","44801","44803","44805","44807","44809","44841","44842","44843","44844","44845","44846","44847","44848","44849","44850","44863","44864","44866","44867","44869","44871","44872","44873","44874","44875","44879","44892","44894","45001","45002","45003","45004","45005","45006","45007","45008","45009","45010","45011","45012","45013","45014","45015","45016","45017","45018","45019","45020","45021","45022","45023","45024","45025","45026","45027","45028","45029","45030","45031","45032","45033","45034","45035","45036","45037","45038","45039","45040","45041","45042","45043","45055","45056","45057","45058","45060","45061","45062","45063","45064","45069","45070","45071","45073","45074","45076","45085","45086","45087","45088","45089","45091","45092","45093","45095","45096","45097","45098","45099","45100","45101","45102","45103","45104","45105","45106","45107","45108","45109","45110","45111","45112","45113","45114","45115","45116","45117","45119","45120","45121","45122","45123","45124","45125","45126","45127","45128","45130","45131","45133","45134","45136","45138","45139","45141","45143","45144","45145","45147","45149","45195","45196","45197","45201","45202","45203","45204","45205","45206","45219","45221","45222","45223","45224","45225","45239","45241","45242","45243","45245","45246","45257","45259","45261","45262","45263","45264","45265","45266","45276","45277","45279","45281","45282","45289","45291","45292","45293","45294","45297","45307","45309","45311","45312","45313","45314","45315","45318","45326","45327","45329","45331","45332","45333","45334","45335","45336","45341","45342","45343","45355","45356","45357","45359","45361","45362","45363","45364","45365","45401","45402","45403","45404","45405","45406","45407","45408","45409","45410","45411","45412","45413","45414","45415","45416","45417","45418","45419","45420","45421","45422","45434","45435","45437","45438","45439","45441","45442","45443","45445","45446","45464","45465","45466","45468","45470","45472","45473","45475","45476","45478","45479","45481","45501","45502","45503","45504","45505","45506","45507","45513","45523","45525","45527","45529","45536","45537","45538","45541","45542","45543","45549","45601","45602","45603","45604","45605","45606","45607","45608","45609","45610","45611","45612","45613","45614","45615","45616","45617","45618","45619","45620","45628","45630","45631","45632","45633","45634","45635","45636","45640","45655","45657","45659","45661","45663","45665","45669","45670","45671","45672","45673","45674","45675","45676","45677","45678","45679","45697","45699","45701","45702","45703","45704","45705","45711","45712","45713","45714","45715","45717","45718","45721","45722","45723","45724","45725","45729","45731","45732","45733","45734","45739","45741","45742","45743","45744","45745","45746","45747","45748","45749","45750","45751","45752","45753","45757","45760","45764","45765","45768","45770","45772","45801","45802","45803","45804","45805","45806","45807","45808","45809","45810","45811","45812","45813","45814","45815","45816","45817","45818","45819","45820","45821","45822","45823","45824","45825","45826","45827","45828","45829","45830","45833","45835","45836","45837","45838","45839","45840","45841","45842","45843","45844","45845","45852","45853","45854","45862","45863","45873","45875","45876","45877","45879","45881","45883","45884","45886","45888","45889","45891","45892","45894","45896","45897","45899","45900","45951","45952","45953","45954","45955","45956","45957","45964","45966","45968","46020","46030","46037","46039","46040","46042","46045","46047","46049","46101","46102","46103","46104","46117","46119","46121","46122","46123","46124","46125","46126","46131","46132","46133","46142","46145","46147","46149","46201","46202","46203","46204","46205","46206","46207","46208","46209","46210","46211","46212","46213","46214","46215","46216","46217","46223","46224","46225","46230","46236","46238","46240","46242","46244","46251","46252","46253","46254","46255","46256","46257","46266","46268","46269","46270","46282","46284","46286","46302","46308","46320","46322","46325","46334","46337","46338","46342","46343","46344","46348","46350","46354","46355","46356","46359","46362","46366","46367","46368","46369","46370","46371","46372","46373","46374","46375","46388","46389","46393","46395","46397","46399","46406","46407","46414","46419","46421","46422","46423","46424","46425","46426","46427","46428","46429","46430","46440","46444","46446","46450","46451","46452","46459","46461","46462","46463","46464","46465","46466","46467","46468","46469","46470","46471","46472","46479","46480","46482","46483","46485","46487","46492","46493","46495","46497","46499","46500","46501","46502","46509","46510","46511","46514","46515","46516","46519","46521","46522","46523","46524","46525","46526","46527","46535","46537","46539","46549","46550","46551","46552","46553","46554","46555","46558","46562","46563","46564","46569","47001","47002","47003","47004","47005","47006","47007","47008","47009","47010","47011","47012","47013","47014","47015","47023","47024","47025","47026","47027","47028","47029","47032","47040","47041","47042","47043","47044","47046","47047","47048","47049","47050","47051","47053","47055","47057","47058","47059","47100","47101","47102","47103","47104","47105","47106","47107","47108","47118","47119","47121","47122","47123","47124","47125","47126","47127","47130","47131","47137","47138","47139","47141","47142","47143","47144","47145","47146","47148","47151","47152","47161","47163","47166","47167","47169","47171","47172","47173","47178","47179","47181","47182","47183","47184","47187","47188","47198","47199","47226","47228","47229","47231","47232","47233","47239","47241","47249","47251","47252","47254","47259","47261","47262","47269","47279","47298","47299","47300","47301","47302","47303","47304","47305","47308","47310","47401","47402","47403","47404","47405","47406","47407","47408","47409","47410","47411","47412","47413","47414","47422","47423","47426","47427","47433","47439","47441","47443","47445","47447","47456","47457","47458","47459","47460","47461","47462","47463","47464","47475","47476","47477","47478","47479","47493","47495","47496","47497","47498","47500","47501","47502","47504","47506","47507","47509","47511","47512","47513","47514","47515","47516","47517","47518","47519","47525","47526","47533","47546","47547","47548","47551","47559","47568","47574","47587","47589","47591","47592","47593","47594","47595","47598","47599","47601","47604","47606","47608","47612","47613","47614","47623","47624","47625","47626","47627","47628","47629","47630","47632","47638","47642","47643","47647","47648","47649","47652","47653","47654","47661","47662","47663","47665","47666","47667","47669","47701","47702","47703","47704","47705","47706","47707","47708","47709","47710","47711","47712","47713","47714","47715","47716","47717","47718","47719","47720","47721","47722","47723","47724","47747","47748","47749","47750","47753","47754","47755","47756","47757","47758","47759","47761","47762","47766","47767","47770","47772","47774","47776","47777","47780","47788","47789","47790","47791","47792","47795","47796","47798","47799","47800","47802","47803","47804","47805","47807","47809","47811","47812","47813","47814","47815","47821","47829","47831","47832","47833","47839","47859","47860","47861","47862","47863","47865","47866","47867","47870","47871","47872","47875","47877","47878","47879","47880","47881","47882","47883","47884","47885","47886","47887","47893","47894","47896","47899","47900","47901","47902","47903","47904","47906","47907","47908","47909","47910","47913","47918","47919","47920","47929","48001","48002","48003","48004","48005","48006","48007","48008","48009","48010","48011","48012","48013","48014","48015","48016","48017","48018","48019","48020","48021","48022","48023","48024","48025","48026","48027","48028","48029","48030","48031","48032","48033","48034","48035","48036","48037","48038","48039","48040","48041","48042","48043","48044","48045","48046","48047","48068","48072","48073","48078","48079","48080","48081","48082","48084","48087","48092","48093","48094","48095","48096","48097","48098","48099","48100","48101","48102","48103","48105","48106","48107","48108","48112","48113","48114","48115","48117","48118","48119","48121","48122","48123","48124","48125","48126","48127","48128","48129","48130","48131","48132","48133","48134","48135","48136","48137","48138","48139","48140","48141","48143","48145","48147","48149","48151","48153","48155","48157","48159","48161","48163","48165","48167","48171","48172","48200","48203","48204","48205","48206","48207","48208","48209","48210","48211","48212","48213","48226","48227","48229","48231","48232","48233","48234","48235","48236","48237","48249","48250","48251","48252","48253","48254","48255","48256","48257","48263","48266","48268","48269","48270","48271","48272","48273","48282","48291","48292","48293","48294","48295","48296","48301","48302","48303","48308","48317","48318","48319","48324","48325","48326","48329","48330","48331","48336","48341","48342","48343","48346","48347","48348","48349","48351","48356","48361","48362","48363","48366","48369","48401","48403","48407","48410","48411","48416","48419","48424","48425","48427","48429","48431","48432","48442","48443","48444","48445","48448","48449","48455","48456","48457","48458","48459","48465","48466","48467","48469","48477","48478","48480","48481","48482","48483","48485","48486","48488","48489","48490","48491","48493","48494","48496","48497","48499","48501","48502","48503","48504","48505","48506","48507","48508","48509","48510","48511","48512","48513","48514","48522","48523","48524","48525","48527","48529","48531","48541","48542","48543","48544","48545","48546","48550","48551","48552","48553","48554","48563","48565","48572","48573","48574","48575","48576","48577","48578","48579","48580","48581","48585","48586","48587","48596","48599","48600","48601","48602","48605","48606","48607","48612","48613","48614","48619","48624","48625","48626","48629","48631","48632","48633","48634","48635","48636","48637","48638","48639","48644","48645","48648","48649","48651","48653","48661","48662","48663","48664","48665","48666","48669","48670","48674","48676","48681","48683","48684","48685","48686","48691","48692","48693","48694","48695","48696","48699","48702","48703","48704","48705","48706","48707","48712","48713","48714","48716","48720","48721","48722","48723","48727","48732","48734","48735","48736","48739","49001","49002","49003","49004","49005","49006","49007","49008","49009","49010","49011","49012","49013","49014","49015","49016","49017","49018","49019","49020","49021","49022","49023","49024","49025","49026","49027","49028","49029","49030","49031","49032","49033","49034","49055","49056","49057","49058","49059","49060","49061","49062","49063","49064","49065","49066","49068","49069","49070","49072","49074","49076","49078","49080","49082","49084","49086","49088","49090","49093","49094","49095","49096","49099","49100","49101","49124","49125","49126","49127","49128","49129","49134","49135","49136","49143","49148","49152","49153","49154","49155","49159","49163","49170","49171","49172","49176","49179","49180","49181","49182","49186","49187","49188","49191","49192","49193","49195","49196","49197","49198","49201","49202","49203","49205","49206","49207","49208","49209","49211","49213","49214","49219","49310","49311","49313","49315","49316","49324","49326","49328","49341","49342","49343","49344","49345","49346","49347","49356","49357","49358","49360","49361","49362","49363","49364","49365","49374","49375","49377","49378","49379","49380","49381","49382","49383","49384","49393","49394","49395","49396","49401","49402","49403","49406","49407","49408","49409","49410","49413","49414","49415","49419","49420","49421","49424","49425","49426","49429","49434","49435","49436","49439","49440","49441","49442","49443","49447","49448","49449","49451","49452","49453","49454","49456","49457","49458","49459","49461","49462","49463","49464","49465","49466","49470","49475","49477","49479","49486","49487","49492","49497","49498","49499","49501","49504","49509","49523","49525","49536","49541","49545","49546","49547","49549","49551","49552","49553","49554","49557","49561","49562","49563","49565","49572","49573","49574","49577","49578","49579","49580","49584","49585","49586","49587","49588","49589","49593","49594","49596","49597","49599","49601","49602","49603","49604","49605","49609","49610","49618","49619","49620","49624","49626","49627","49628","49629","49632","49633","49635","49637","49638","49639","49641","49642","49643","49644","49645","49646","49647","49648","49649","49651","49659","49661","49674","49675","49676","49680","49681","49682","49683","49685","49688","49691","49692","49693","49695","49696","49697","49699","49701","49702","49703","49704","49705","49706","49707","49711","49714","49716","49723","49724","49725","49730","49733","49734","49735","49736","49739","49740","49741","49744","49745","49746","49747","49751","49753","49754","49755","49757","49758","49759","49762","49763","49764","49767","49770","49772","49774","49777","49779","49781","49782","49783","49784","49785","49786","49787","49788","49789","49790","49791","49794","49801","49803","49804","49805","49806","49808","49809","49811","49812","49820","49821","49824","49825","49826","49828","49829","49830","49832","49833","49835","49836","49838","49839","49840","49843","49844","49846","49847","49849","50101","50102","50103","50104","50105","50106","50107","50110","50111","50112","50113","50116","50123","50124","50125","50126","50127","50129","50140","50141","50142","50143","50146","50147","50148","50149","50155","50156","50157","50166","50167","50169","50170","50171","50172","50173","50174","50175","50176","50181","50182","50183","50184","50185","50189","50201","50202","50203","50204","50205","50206","50207","50208","50209","50210","50216","50217","50226","50239","50240","50241","50242","50250","50259","50301","50302","50303","50304","50305","50306","50307","50308","50309","50318","50319","50321","50328","50329","50330","50331","50332","50333","50337","50338","50342","50344","50345","50350","50351","50354","50355","50356","50357","50358","50359","50360","50362","50363","50364","50374","50375","50376","50377","50378","50379","50380","50387","50389","50399","50400","50401","50402","50403","50404","50405","50406","50407","50408","50409","50410","50411","50412","50413","50414","50415","50416","50417","50418","50419","50420","50421","50422","50423","50424","50425","50426","50427","50428","50438","50439","50441","50442","50443","50444","50445","50446","50447","50448","50449","50450","50451","50452","50453","50454","50455","50456","50457","50458","50459","50460","50461","50462","50463","50464","50465","50466","50467","50468","50469","50470","50471","50472","50473","50474","50475","50476","50477","50478","50479","50480","50481","50495","50496","50497","50498","50499","50500","50501","50508","50509","50510","50511","50512","50513","50514","50515","50517","50518","50519","50520","50527","50528","50529","50530","50531","50532","50533","50534","50535","50569","50570","50574","50575","50576","50577","50579","50580","50581","50582","50583","50585","50586","50587","50588","50589","50590","50591","50592","50593","50594","50595","50596","50598","50600","50601","50602","50603","50604","50605","50606","50607","50608","50609","50610","50611","50612","50613","50614","50615","50616","50617","50618","50619","50620","50621","50622","50623","50624","50625","50626","50627","50628","50629","50630","50631","50632","50633","50634","50635","50636","50637","50638","50639","50640","50641","50642","50643","50644","50645","50646","50647","50648","50649","50650","50651","50652","50653","50654","50655","50656","50658","50660","50661","50662","50663","50664","50667","50668","50670","50672","50674","50676","50677","50678","50679","50681","50682","50683","50684","50685","50686","50687","50688","50689","50694","50695","50696","50704","50705","50706","50724","50725","50726","50727","50728","50729","50730","50733","50735","50737","50739","50753","50754","50756","50757","50760","50765","50767","50769","50771","50772","50773","50774","50775","50776","50777","50778","50779","50780","50781","50782","50783","50784","50792","50793","50795","50796","50797","50798","50818","50819","50820","50823","50825","50827","50829","50831","50832","50833","50834","50835","50836","50840","50841","50854","50855","50858","50859","50861","50862","50863","50864","50865","50866","50867","50868","50869","50870","50875","50876","50877","50878","50879","50880","50881","50882","50883","50884","50885","50886","50887","50888","50895","50896","50897","50898","50899","50900","50919","50922","50923","50924","50925","50926","50927","50928","50931","50933","50935","50937","50939","50941","50942","50943","50944","50945","50946","50947","50950","50951","50960","50961","50962","50963","50964","50965","50966","50968","50969","50971","50972","50973","50974","50975","50976","50977","50978","50979","50980","50981","50982","50986","50987","50995","50996","50997","50999","51001","51002","51003","51004","51005","51006","51007","51008","51009","51010","51011","51022","51023","51024","51026","51027","51028","51029","51030","51033","51055","51056","51057","51058","51059","51061","51063","51065","51067","51069","51071","51072","51073","51074","51075","51076","51077","51078","51082","51086","51087","51089","51090","51100","51101","51103","51105","51107","51109","51111","51112","51113","51114","51115","51116","51117","51118","51122","51123","51124","51126","51127","51129","51130","51139","51140","51141","51143","51145","51147","51149","51150","51151","51152","51153","51154","51155","51159","51160","51161","51162","51163","51164","51165","51166","51168","51169","51170","51171","51172","51173","51174","51175","51177","51178","51180","51181","51190","51191","51192","51193","51194","51200","51221","51222","51301","51302","51303","51304","51305","51306","51307","51308","51309","51310","51311","51312","51313","51314","51320","51321","51322","51323","51324","51326","51327","51330","51331","51332","51333","51334","51335","51336","51337","51338","51343","51344","51346","51347","51349","51355","51365","51366","51367","51368","51369","51370","51371","51373","51375","51376","51377","51379","51381","51387","51388","51389","51390","51393","51394","51399","51400","51401","51402","51403","51404","51405","51406","51407","51411","51412","51413","51414","51415","51424","51425","51427","51429","51431","51432","51433","51434","51435","51436","51437","51438","51439","51440","51441","51442","51448","51449","51454","51455","51456","51457","51458","51459","51460","51462","51463","51465","51467","51469","51481","51482","51483","51484","51489","51491","51492","51493","51494","51495","51496","51497","51498","51499","51503","51504","51505","51506","51507","51508","51509","51515","51516","51517","51519","51531","51532","51533","51534","51535","51536","51537","51538","51545","51556","51557","51561","51570","51573","51574","51578","51580","51581","51582","51583","51588","51589","51590","51591","51592","51597","51598","51601","51602","51603","51604","51605","51606","51607","51608","51609","51616","51617","51618","51619","51623","51627","51628","51629","51641","51643","51645","51647","51655","51656","51657","51658","51662","51663","51665","51666","51674","51675","51676","51677","51678","51679","51688","51689","51690","51691","51692","51693","51694","51700","51702","51709","51751","51752","51753","51754","51758","51759","51766","51777","51779","51780","51781","51784","51789","52001","52002","52003","52004","52005","52006","52007","52008","52009","52010","52011","52012","52013","52014","52015","52016","52017","52018","52019","52020","52021","52022","52023","52024","52025","52026","52028","52030","52031","52032","52033","52034","52035","52036","52037","52045","52046","52047","52048","52049","52050","52053","52054","52055","52056","52057","52058","52059","52060","52062","52064","52066","52068","52070","52072","52074","52076","52078","52080","52081","52084","52085","52086","52087","52088","52089","52090","52092","52093","52094","52095","52096","52097","52098","52099","52100","52101","52111","52112","52113","52114","52115","52118","52119","52120","52121","52125","52126","52134","52135","52136","52137","52138","52139","52146","52147","52148","52152","52156","52157","52159","52210","52211","52215","52216","52217","52218","52219","52220","52222","52223","52224","52231","52232","52233","52234","52235","52238","52239","52240","52241","52249","52301","52302","52303","52304","52305","52306","52307","52308","52309","52310","52311","52312","52313","52314","52315","52316","52317","52318","52319","52320","52321","52322","52323","52324","52325","52329","52330","52332","52348","52349","52351","52353","52355","52368","52369","52370","52372","52373","52374","52375","52379","52382","52385","52386","52388","52391","52393","52396","52397","52399","52401","52402","52403","52404","52405","52406","52407","52408","52409","52410","52411","52412","52413","52425","52426","52428","52437","52438","52441","52445","52446","52447","52448","52449","52457","52458","52459","52461","52462","52463","52464","52468","52469","52475","52477","52490","52491","52492","52493","52499","52501","52502","52503","52504","52509","52511","52515","52516","52517","52518","52519","52520","52523","52525","52526","52527","52531","52532","52533","52535","52537","52538","52539","53001","53002","53003","53004","53005","53006","53007","53008","53009","53010","53011","53012","53013","53014","53015","53016","53017","53018","53019","53020","53021","53022","53027","53028","53029","53037","53040","53041","53043","53044","53045","53046","53047","53048","53056","53057","53058","53060","53061","53063","53064","53070","53071","53072","53073","53074","53075","53076","53080","53081","53082","53083","53084","53085","53087","53088","53089","53094","53095","53096","53099","53100","53102","53103","53104","53105","53106","53107","53108","53109","53110","53111","53113","53115","53117","53119","53121","53123","53125","53127","53129","53131","53132","53133","53134","53135","53136","53137","53138","53139","53140","53141","53142","53143","53144","53145","53151","53152","53153","53154","53156","53157","53160","53168","53169","53170","53171","53173","53175","53177","53179","53181","53182","53183","53184","53185","53186","53187","53188","53189","53190","53191","53192","53193","53194","53195","53196","53200","53201","53203","53204","53205","53206","53221","53222","53223","53225","53227","53229","53240","53241","53243","53244","53245","53246","53247","53248","53249","53250","53251","53252","53253","53254","53255","53260","53262","53270","53271","53272","53273","53274","53275","53276","53277","53278","53279","53280","53281","53282","53283","53284","53287","53289","53300","53308","53309","53310","53314","53315","53316","53319","53320","53322","53323","53330","53332","53333","53334","53335","53338","53340","53343","53344","53347","53348","53349","53350","53351","53357","53359","53401","53402","53403","53404","53405","53406","53407","53423","53424","53426","53438","53439","53440","53441","53442","53443","53444","53445","53446","53447","53448","53449","53455","53456","53457","53458","53459","53460","53464","53470","53474","53475","53476","53477","53478","53489","53490","53491","53492","53493","53494","53498","53501","53505","53506","53507","53508","53511","53512","53513","53518","53520","53533","53534","53539","53541","53542","53545","53547","53551","53552","53553","53557","53560","53561","53562","53567","53568","53572","53573","53574","53577","53578","53579","53581","53582","53583","53584","53585","53586","53587","53588","53593","53594","53595","53602","53604","53614","53615","53619","53621","53622","53626","53627","53628","53630","53631","53637","53639","53640","53701","53702","53703","53704","53705","53706","53707","53708","53709","53710","53716","53717","53718","53719","53721","53729","53730","53731","53732","53733","53734","53735","53739","53740","53741","53743","53744","53754","53757","53758","53759","53760","53761","53762","53763","53767","53773","53774","53775","53776","53777","53783","53784","53785","53786","53787","53797","53798","53799","53800","53804","53805","53806","53809","53810","53811","53813","53814","53819","53821","53822","53823","53824","53825","53826","53827","53828","53829","53831","53832","53838","53839","53840","53842","53844","53852","53853","53859","53861","53862","53863","53864","53865","53866","53871","53874","53875","53877","53878","53879","53881","53884","53885","53886","53887","53888","53889","53894","53895","53896","53897","53902","53903","53904","53905","53909","53910","53911","53913","53914","53915","53916","53919","53925","53932","53933","53937","53938","53940","53941","53942","53945","53946","53947","53949","54181","54182","54183","54187","54190","54191","54192","54193","54194","54195","54196","54197","54198","54199","54201","54202","54203","54204","54205","54206","54207","54208","54209","54210","54211","54212","54213","54214","54215","54216","54217","54218","54219","54220","54221","54222","54223","54224","54225","54226","54227","54228","54229","54230","54231","54232","54233","54234","54235","54236","54237","54286","54287","54290","54292","54293","54294","54295","54296","54298","54300","54306","54308","54309","54310","54311","54313","54314","54316","54317","54318","54320","54321","54322","54323","54324","54329","54331","54332","54333","54334","54335","54338","54340","54341","54343","54344","54346","54347","54349","54401","54402","54403","54404","54405","54411","54413","54421","54422","54424","54426","54427","54429","54431","54432","54433","54434","54435","54439","54441","54450","54451","54453","54455","54456","54457","54459","54461","54462","54463","54464","54469","54470","54472","54483","54484","54486","54487","54489","54492","54493","54494","54497","54498","54501","54502","54503","54504","54505","54506","54507","54516","54518","54523","54524","54526","54528","54529","54531","54533","54534","54536","54538","54539","54541","54542","54543","54544","54550","54552","54558","54561","54562","54563","54566","54567","54568","54570","54574","54576","54578","54579","54584","54585","54586","54587","54589","54591","54592","54595","54597","54608","54610","54611","54612","54614","54616","54617","54619","54621","54622","54623","54624","54625","54626","54627","54628","54634","54636","54646","54647","54649","54655","54657","54658","54659","54662","54664","54665","54666","54668","54669","54671","54673","54675","54687","54689","55001","55002","55003","55004","55005","55006","55007","55008","55009","55010","55011","55012","55013","55014","55015","55016","55017","55018","55019","55020","55021","55022","55023","55024","55025","55026","55027","55028","55029","55030","55031","55032","55033","55045","55050","55051","55052","55054","55055","55057","55058","55059","55060","55065","55069","55070","55071","55072","55075","55076","55097","55098","55099","55100","55101","55102","55103","55104","55105","55106","55107","55108","55109","55110","55111","55112","55113","55114","55115","55116","55118","55120","55122","55124","55126","55127","55128","55129","55130","55131","55132","55133","55134","55135","55136","55145","55146","55147","55148","55149","55150","55155","55200","55204","55205","55206","55207","55208","55209","55216","55218","55219","55220","55221","55222","55223","55224","55232","55234","55237","55239","55240","55241","55242","55246","55247","55248","55252","55253","55254","55257","55258","55259","55262","55263","55264","55265","55266","55267","55268","55269","55270","55271","55272","55273","55274","55276","55278","55279","55280","55283","55284","55285","55286","55288","55289","55291","55294","55296","55297","55299","55301","55381","55382","55383","55384","55385","55386","55387","55388","55395","55396","55397","55405","55406","55408","55409","55411","55413","55419","55420","55422","55424","55425","55426","55427","55430","55432","55433","55434","55435","55437","55442","55444","55445","55446","55447","55450","55452","55453","55454","55457","55459","55461","55462","55463","55464","55469","55471","55477","55478","55481","55483","55484","55485","55487","55490","55491","55492","55494","55496","55497","55499","55501","55502","55503","55504","55505","55506","55507","55508","55509","55510","55511","55512","55513","55514","55515","55516","55517","55518","55528","55529","55538","55540","55541","55543","55545","55546","55559","55560","55561","55562","55566","55568","55569","55571","55572","55573","55576","55578","55579","55580","55583","55585","55586","55587","55590","55592","55593","55595","55596","55597","55599","55601","55602","55606","55608","55618","55619","55621","55622","55624","55626","55627","55629","55713","55714","55715","55716","55717","55718","55719","55723","55724","55725","55743","55756","55758","55759","55760","55761","55762","55765","55767","55768","55770","55771","55772","55774","55776","55777","55779","56001","56002","56003","56004","56005","56006","56007","56008","56009","56010","56011","56012","56013","56014","56015","56016","56017","56026","56027","56028","56029","56031","56032","56033","56034","56037","56040","56045","56048","56049","56050","56051","56052","56053","56054","56055","56056","56057","56058","56059","56060","56062","56063","56064","56065","56066","56068","56070","56072","56073","56075","56076","56077","56078","56079","56080","56100","56101","56102","56103","56104","56107","56108","56112","56118","56119","56120","56121","56122","56123","56126","56128","56129","56130","56132","56133","56135","56136","56137","56138","56139","56140","56141","56148","56154","56155","56156","56157","56158","56159","56160","56161","56165","56170","56171","56172","56173","56174","56179","56182","56191","56192","56193","56194","56195","56196","56200","56203","56204","56206","56207","56208","56209","56210","56211","56218","56220","56221","56222","56223","56224","56225","56226","56235","56237","56242","56244","56245","56246","56249","56253","56254","56263","56264","56265","56269","56271","56276","56277","56278","56281","56283","56284","56285","56288","56290","56291","56292","56294","56295","56296","56299","56301","56302","56305","56307","56316","56317","56321","56322","56323","56329","56330","56332","56333","56335","56337","56338","56340","56341","56342","56343","56346","56348","56349","56351","56352","56353","56355","56357","56366","56368","56370","56371","56372","56373","56377","56379","56401","56402","56403","56404","56407","56408","56409","56410","56412","56414","56418","56419","56422","56424","56427","56428","56450","56451","56452","56453","56456","56457","56459","56460","56462","56463","56464","56465","56469","56470","56472","56473","56474","56475","56476","56477","56479","56501","56502","56503","56504","56505","56506","56507","56508","56509","56510","56511","56512","56513","56514","56515","56516","56517","56518","56519","56529","56530","56532","56533","56534","56536","56538","56539","56540","56541","56544","56545","56546","56548","56559","56560","56562","56564","56566","56567","56571","56572","56575","56576","56577","56578","56579","56581","56584","56585","56587","56588","56589","56590","56593","56594","56598","56599","56601","56602","56603","56604","56605","56606","56607","56608","56609","56610","56620","56624","56626","56630","56631","56632","56633","56637","56638","56639","56642","56643","56644","56645","56647","56648","56651","56653","56654","56656","56657","56659","56701","56702","56703","56704","56705","56706","56707","56708","56709","56710","56723","56724","56725","56727","56729","56736","56737","56738","56739","56740","56743","56745","56746","56747","56748","56749","56750","56751","56753","56754","56755","56756","56759","56761","56766","56767","56769","56801","56802","56803","56804","56805","56809","56812","56814","56818","56820","56821","56823","56825","56826","56828","56829","56831","56832","56833","56834","56835","56841","56843","56850","56851","56852","56853","56856","56858","56859","56861","56862","56864","56865","56867","56869","57001","57002","57003","57004","57005","57006","57007","57008","57009","57010","57011","57012","57013","57014","57015","57016","57022","57023","57025","57026","57027","57028","57029","57030","57031","57032","57037","57038","57039","57040","57041","57044","57045","57046","57067","57068","57069","57070","57072","57074","57076","57078","57080","57081","57082","57100","57110","57202","57203","57204","57205","57206","57207","57211","57215","57221","57222","57223","57225","57226","57228","57229","57234","57235","57236","57237","57238","57241","57242","57244","57250","57251","57252","57253","57258","57271","57272","57273","57274","57275","57276","57277","57278","57279","57289","57290","57291","57292","57293","57299","57301","57302","57303","57304","57305","57306","57307","57319","57323","57324","57325","57326","57334","57339","57347","57348","57349","57350","57353","57356","57358","57368","57376","57377","57378","57379","57382","57383","57392","57393","57394","57396","57399","57401","57402","57403","57413","57425","57426","57427","57428","57437","57439","57441","57442","57443","57444","57445","57446","57447","57448","57449","57450","57462","57473","57474","57477","57482","57483","57484","57485","57489","57501","57502","57503","57504","57505","57506","57507","57508","57517","57518","57520","57529","57530","57531","57532","57537","57539","57548","57549","57550","57555","57556","57557","57558","57562","57563","57564","57567","57568","57569","57572","57573","57574","57577","57578","57580","57581","57583","57584","57586","57587","57589","57601","57602","57603","57604","57609","57610","57612","57614","57620","57621","57622","57626","57627","57629","57630","57632","57633","57635","57636","57638","57639","57641","57642","57644","57645","57647","57648","58001","58002","58003","58004","58005","58006","58007","58008","58009","58010","58011","58012","58013","58014","58015","58016","58017","58018","58019","58020","58021","58022","58023","58024","58025","58026","58027","58028","58029","58030","58031","58032","58033","58034","58035","58036","58037","58038","58039","58040","58041","58042","58060","58061","58062","58063","58064","58065","58066","58075","58076","58077","58078","58079","58080","58081","58082","58083","58084","58085","58086","58089","58091","58093","58095","58097","58099","58100","58101","58102","58103","58104","58105","58113","58117","58119","58121","58122","58123","58124","58125","58126","58133","58135","58137","58138","58139","58140","58144","58147","58206","58207","58208","58209","58210","58211","58212","58213","58218","58219","58220","58222","58223","58224","58232","58237","58239","58240","58241","58242","58243","58244","58247","58248","58251","58252","58256","58257","58258","58259","58260","58261","58262","58263","58264","58265","58266","58267","58272","58273","58280","58283","58285","58286","58287","58292","58293","58294","58295","58297","58298","58300","58301","58302","58303","58304","58305","58309","58311","58313","58314","58315","58316","58317","58318","58319","58320","58321","58328","58330","58332","58333","58334","58335","58337","58339","58401","58402","58403","58404","58405","58406","58407","58408","58409","58410","58411","58412","58413","58414","58415","58422","58423","58424","58426","58430","58431","58432","58442","58448","58449","58452","58453","58454","58455","58456","58461","58462","58463","58464","58465","58466","58467","58468","58469","58470","58471","58472","58473","58474","58475","58476","58477","58478","58479","58480","58486","58487","58489","58500","58505","58507","58509","58511","58513","58515","58527","58528","58529","58530","58531","58540","58541","58542","58543","58544","58545","58553","58554","58555","58556","58557","58564","58566","58567","58568","58569","58570","58571","58579","58581","58582","58583","58584","58585","58586","58587","58588","58589","58590","58591","58592","58593","58594","58595","58596","58603","58609","58610","58611","58612","58613","58614","58618","58619","58630","58631","58634","58636","58638","58640","58642","58644","58651","58652","58653","58654","58655","58656","58657","58662","58663","58664","58665","58675","58681","58682","58683","58684","58685","58686","58687","58688","58689","58690","58691","58692","58694","58695","58696","58706","58708","58710","58717","58718","58719","58720","58721","58730","58731","58732","58733","58734","58737","58739","58741","58742","58743","58744","58745","58746","58753","58754","58759","58762","58766","58769","58771","58772","58773","58774","58775","58776","58777","58778","58791","58795","58796","58797","58798","58800","58802","58803","58804","58805","58807","58809","58811","58812","58813","58814","58815","58816","58820","58821","58822","58823","58826","58828","58829","58831","58840","58845","58846","58848","58849","59001","59002","59003","59004","59005","59006","59007","59008","59009","59010","59011","59012","59013","59014","59015","59016","59017","59018","59026","59028","59029","59030","59031","59032","59033","59034","59037","59038","59039","59041","59042","59043","59054","59055","59056","59057","59059","59060","59061","59062","59063","59065","59067","59069","59071","59073","59075","59077","59079","59089","59090","59100","59154","59155","59156","59157","59158","59159","59160","59163","59164","59172","59174","59175","59176","59177","59178","59179","59180","59186","59192","59193","59194","59195","59199","59201","59202","59203","59204","59205","59206","59207","59208","59209","59210","59211","59212","59213","59215","59218","59225","59227","59229","59241","59242","59243","59244","59245","59246","59247","59248","59249","59254","59255","59256","59257","59258","59267","59269","59280","59281","59282","59283","59284","59285","59286","59299","59300","59302","59303","59304","59305","59306","59307","59320","59321","59322","59329","59331","59332","59333","59334","59335","59336","59348","59354","59355","59356","59357","59358","59359","59360","59366","59368","59373","59379","59380","59381","59385","59387","59394","59395","59396","59399","59401","59402","59403","59404","59405","59406","59407","59408","59409","59410","59411","59412","59414","59423","59425","59427","59434","59435","59436","59438","59439","59455","59457","59463","59464","59465","59469","59485","59490","59491","59492","59494","59495","59505","59506","59510","59514","59515","59516","59517","59519","59521","59522","59523","59524","59525","59526","59527","59528","59529","59530","59531","59532","59533","59534","59535","59536","59537","59538","59539","59543","59552","59553","59555","59556","59557","59558","59562","59563","59564","59575","59578","59581","59582","59583","59584","59585","59590","59591","59592","59594","59597","59598","59599","59600","59602","59603","59604","59605","59609","59701","59702","59703","59704","59705","59706","59707","59708","59709","59710","59711","59712","59713","59714","59715","59716","59717","59718","59735","59736","59737","59738","59753","59755","59757","59759","59801","59802","59803","59804","59805","59806","59817","59818","59821","59823","59831","59832","59833","59834","59835","59836","59844","59846","59860","59861","59870","59872","59883","59884","59889","59901","59902","59903","59909","59914","59915","59916","59917","59918","59919","59920","59929","59930","59931","59932","59933","59939","59941","59942","59943","59944","59955","59959","59960","59961","59964","59965","59966","59969","60001","60002","60003","60004","60005","60006","60007","60008","60009","60010","60011","60012","60013","60014","60015","60016","60017","60018","60019","60020","60021","60022","60023","60024","60036","60037","60038","60039","60040","60041","60042","60043","60044","60045","60046","60047","60048","60049","60050","60051","60052","60053","60054","60055","60060","60061","60062","60063","60064","60065","60066","60067","60068","60069","60070","60071","60074","60075","60076","60077","60078","60079","60082","60083","60084","60085","60088","60089","60090","60091","60101","60102","60103","60114","60115","60131","60132","60133","60134","60135","60136","60137","60138","60139","60140","60141","60142","60143","60144","60145","60146","60147","60148","60149","60150","60151","60152","60153","60154","60155","60156","60157","60158","60159","60160","60161","60162","60163","60164","60165","60166","60167","60168","60169","60170","60171","60172","60173","60174","60175","60176","60177","60178","60179","60180","60181","60182","60183","60184","60185","60186","60187","60188","60189","60190","60191","60192","60193","60194","60195","60196","60197","60198","60199","60200","60201","60202","60203","60204","60205","60206","60207","60208","60209","60210","60211","60212","60213","60214","60215","60216","60217","60218","60219","60220","60221","60222","60223","60224","60225","60226","60227","60228","60229","60230","60231","60232","60233","60234","60235","60236","60237","60238","60239","60240","60241","60242","60243","60244","60245","60246","60247","60248","60249","60250","60252","60254","60255","60256","60257","60259","60261","60262","60263","60264","60265","60266","60267","60270","60274","60275","60276","60277","60278","60279","60280","60281","60282","60284","60285","60286","60287","60288","60289","60290","60291","60295","60296","60297","60298","60299","60300","60301","60302","60304","60305","60306","60307","60308","60309","60310","60311","60312","60313","60314","60315","60316","60318","60320","60322","60323","60325","60326","60327","60329","60331","60332","60333","60334","60335","60336","60337","60338","60343","60344","60345","60346","60347","60348","60350","60351","60352","60353","60377","60379","60380","60382","60385","60386","60388","60389","60391","60392","60393","60394","60395","60396","60397","60400","60401","60402","60403","60404","60406","60407","60422","60423","60424","60426","60428","60429","60431","60433","60435","60437","60438","60439","60441","60442","60443","60444","60445","60446","60447","60456","60457","60459","60460","60461","60477","60478","60479","60481","60482","60484","60485","60486","60487","60488","60489","60490","60491","60492","60493","60494","60495","60496","60497","60498","60503","60504","60505","60507","60508","60519","60521","60523","60524","60525","60528","60529","60531","60532","60533","60534","60544","60545","60546","60547","60549","60551","60552","60553","60554","60555","60556","60557","60558","60559","60560","60561","60562","60567","60568","60570","60573","60574","60575","60576","60577","60578","60579","60580","60581","60582","60583","60584","60585","60589","60590","60591","60594","60596","60598","60599","60600","60604","60605","60606","60607","60608","60609","60610","60611","60612","60613","60614","60615","60617","60618","60620","60621","60622","60623","60624","60625","60626","60627","60628","60629","60630","60631","60632","60633","60634","60637","60638","60639","60640","60643","60644","60645","60647","60648","60650","60651","60652","60654","60656","60657","60658","60659","60660","60661","60662","60663","60664","60665","60666","60668","60669","60670","60671","60672","60673","60674","60675","60676","60677","60678","60679","60680","60681","60682","60683","60684","60685","60699","60700","61101","61102","61103","61104","61105","61109","61110","61116","61118","61123","61124","61125","61127","61128","61130","61131","61132","61133","61137","61138","61141","61142","61143","61144","61145","61146","61147","61148","61149","61150","61151","61152","61164","61165","61167","61169","61174","61175","61182","61184","61185","61186","61187","61190","61191","61194","61195","61196","61197","61198","61200","61201","61203","61204","61206","61207","61209","61211","61212","61213","61214","61215","61216","61217","61229","61231","61236","61237","61239","61241","61242","61243","61250","61267","61268","61269","61273","61274","61276","61277","61279","61281","61282","61283","61284","61285","61286","61287","61288","61289","61290","61291","61292","61293","61294","61295","61300","61311","61312","61313","61314","61315","61316","61317","61318","61319","61320","61321","61322","61323","61324","61325","61326","61327","61328","61329","61330","61331","61332","61333","61334","61335","61336","61337","61338","61339","61340","61341","61342","61343","61344","61345","61346","61348","61350","61352","61362","61363","61364","61365","61366","61371","61377","61378","61381","61385","61389","61401","61402","61403","61404","61405","61406","61407","61408","61409","61410","61411","61420","61422","61430","61431","61434","61435","61437","61440","61444","61445","61449","61451","61452","61453","61454","61455","61456","61462","61466","61467","61468","61474","61476","61477","61479","63001","63002","63003","63004","63005","63006","63007","63008","63009","63010","63011","63012","63013","63014","63015","63016","63017","63018","63019","63020","63021","63032","63033","63034","63049","63050","63051","63052","63053","63057","63058","63059","63060","63061","63063","63064","63065","63067","63069","63071","63073","63075","63076","63077","63078","63079","63083","63084","63085","63087","63088","63089","63090","63091","63095","63096","63105","63106","63110","63111","63112","63113","63114","63115","63116","63117","63120","63125","63126","63128","63129","63130","63131","63132","63133","63136","63141","63142","63143","63144","63145","63147","63150","63151","63152","63153","63154","63155","63158","63163","63165","63166","63167","63168","63170","63171","63176","63177","63179","63201","63202","63203","63204","63205","63206","63207","63208","63209","63219","63222","63223","63225","63231","63232","63233","63234","63235","63236","63237","63238","63243","63244","63253","63254","63255","63256","63257","63258","63259","63263","63264","63265","63266","63267","63268","63271","63272","63273","63276","63277","63278","63280","63290","63291","63292","63293","63299","63303","63307","63308","63309","63314","63315","63316","63317","63318","63322","63323","63324","63328","63329","63401","63402","63403","63404","63405","63406","63407","63408","63409","63410","63411","63412","63413","63420","63421","63422","63423","63426","63427","63428","63433","63437","63438","63439","63440","63441","63442","63443","63446","63447","63450","63452","63454","63456","63457","63461","63462","63463","63464","63465","63468","63469","63475","63477","63478","63479","63480","63481","63486","63487","63488","63489","63490","63493","63494","63498","63499","63500","63501","63502","63503","63505","63506","63507","63512","63513","63514","63517","63518","63519","63520","63521","63522","63526","63527","63528","63530","63532","63533","63534","63535","63538","63539","63543","63544","63546","63549","63551","63552","63553","63554","63555","63556","63557","63558","63569","63571","63579","63580","63582","63584","63589","63594","63595","63599","63601","63602","63603","63607","63611","63612","63613","63614","63619","63620","63621","63623","63624","63628","63629","63630","63633","63636","63637","63639","63641","63642","63643","63644","63652","63654","63658","63659","63660","63667","63668","63669","63671","63674","63675","63676","63679","63680","63681","63683","63684","63685","63688","63689","63691","63694","63695","63697","63699","63701","63702","63703","63704","63705","63706","63707","63708","63709","63715","63717","63718","63719","63720","63732","63734","63735","63736","63739","63741","63743","63747","63748","63749","63751","63754","63755","63756","63757","63758","63762","63763","63764","63768","63769","63770","63773","63774","63776","63777","63778","63779","63781","63784","63785","63789","63791","63792","63793","63796","63797","63798","63801","63802","63803","63804","63806","63808","63809","63811","63814","63815","63816","63820","63821","63822","63825","63826","63828","63829","63831","63834","63835","63836","63839","63840","63842","63843","63844","63846","63849","63850","63851","63853","63854","63856","63857","63860","63863","63864","63865","63867","63868","63869","63871","63872","63874","63875","63877","63879","63881","63882","63883","63884","63885","63886","63887","63888","63897","63900","63901","63902","63906","63911","63912","63913","63916","63920","63921","63922","63924","63925","63927","63928","63930","63931","63933","63934","63936","63937","63939","64100","64201","64202","64203","64204","64205","64206","64207","64208","64209","64210","64211","64212","64213","64214","64215","64216","64217","64218","64219","64220","64221","64222","64223","64224","64225","64226","64227","64228","64229","64230","64238","64239","64241","64242","64243","64245","64266","64267","64268","64269","64270","64271","64272","64273","64275","64276","64277","64278","64279","64280","64281","64283","64285","64287","64289","64291","64293","64295","64297","64298","64300","64301","64304","64305","64306","64307","64308","64310","64311","64312","64313","64317","64318","64319","64320","64321","64322","64324","64329","64330","64331","64332","64333","64334","64336","64337","64342","64343","64344","64345","64346","64347","64348","64349","64354","64355","64356","64357","64359","64360","64367","64368","64369","64372","64373","64374","64380","64381","64382","64385","64386","64387","64390","64391","64393","64395","64397","64398","64401","64402","64404","64405","64407","64409","64501","64502","64503","64504","64505","64506","64507","64515","64517","64518","64519","64520","64521","64526","64527","64528","64529","64532","64533","64534","64535","64536","64537","64540","64542","64543","64544","64545","64546","64548","64549","64550","64553","64560","64561","64562","64563","64564","64569","64570","64571","64572","64573","64574","64575","64576","64579","64580","64581","64584","64585","64586","64589","64601","64602","64603","64604","64605","64606","64607","64608","64609","64614","64615","64623","64624","64625","64629","64630","64631","64632","64636","64646","64647","64648","64649","64653","64654","64655","64658","64659","64660","64661","64662","64665","64666","64668","64669","64670","64671","64673","64674","64675","64678","64683","64684","64686","64687","64689","64711","64712","64713","64714","64715","64720","64724","64725","64726","64727","64732","64733","64734","64738","64739","64740","64741","64743","64747","64748","64750","64751","64753","64754","64756","64757","64760","64801","64802","64803","64807","64818","64819","64820","64821","64823","64824","64825","64826","64827","64832","64833","64834","64835","64836","64839","64840","64841","64842","64846","64847","64848","64849","64850","64853","64854","64855","64856","64859","65001","65002","65003","65004","65005","65006","65007","65008","65009","65010","65011","65012","65013","65014","65015","65016","65017","65018","65019","65020","65021","65022","65023","65024","65025","65026","65027","65028","65029","65030","65031","65032","65033","65034","65035","65036","65037","65038","65039","65040","65041","65042","65043","65044","65045","65046","65047","65048","65049","65050","65051","65052","65079","65080","65081","65082","65083","65084","65085","65089","65090","65091","65100","65102","65103","65140","65141","65142","65143","65144","65145","65146","65147","65148","65149","65150","65151","65152","65153","65154","65164","65165","65166","65169","65170","65171","65172","65173","65174","65175","65176","65177","65178","65179","65180","65181","65182","65183","65185","65187","65189","65191","65193","65195","65197","65199","65201","65203","65205","65207","65208","65209","65212","65214","65215","65216","65218","65219","65220","65221","65222","65223","65224","65232","65233","65234","65235","65239","65301","65302","65303","65307","65321","65322","65326","65329","65331","65332","65333","65334","65335","65337","65341","65342","65343","65344","65345","65346","65347","65358","65359","65360","65366","65367","65368","65370","65371","65375","65376","65377","65378","65379","65385","65386","65388","65389","65391","65392","65393","65396","65397","65399","65401","65402","65403","65404","65405","65406","65407","65408","65409","65410","65414","65415","65416","65423","65424","65428","65432","65433","65434","65438","65439","65440","65441","65442","65443","65444","65450","65451","65456","65457","65462","65463","65464","65468","65469","65470","65471","65473","65474","65479","65501","65502","65503","65509","65510","65516","65517","65520","65527","65529","65531","65532","65533","65534","65535","65536","65542","65543","65546","65547","65549","65550","65551","65552","65553","65554","65555","65556","65558","65570","65571","65572","65573","65574","65580","65582","65583","65584","65585","65589","65594","65595","65597","65598","65599","65600","65601","65604","65606","65607","65608","65611","65612","65614","65617","65618","65620","65621","65623","65624","65626","65627","65629","65701","65702","65703","65704","65705","65708","65709","65717","65719","65726","65727","65728","65729","65730","65731","65732","65733","65734","65735","65740","65741","65742","65743","65745","65746","65754","65755","65756","65757","65758","65760","65761","65762","65763","65764","65765","65766","65770","65771","65779","65780","65781","65782","65783","65784","65789","65795","65796","65797","65798","65799","65800","65810","65812","65817","65818","65819","65820","65823","65824","65830","65835","65840","65842","65843","65844","65901","65902","65903","65904","65905","65906","65907","65908","65913","65914","65915","65916","65917","65920","65921","65922","65924","65925","65926","65927","65929","65931","65933","65934","65936","66001","66002","66003","66004","66005","66006","66007","66008","66009","66010","66011","66012","66013","66014","66015","66016","66017","66018","66019","66020","66021","66022","66023","66024","66025","66026","66027","66028","66029","66030","66031","66032","66033","66053","66057","66059","66060","66061","66063","66065","66067","66070","66083","66084","66085","66086","66087","66088","66090","66091","66093","66094","66095","66097","66098","66099","66100","66101","66102","66103","66104","66105","66106","66108","66109","66111","66113","66115","66117","66119","66121","66123","66125","66126","66127","66128","66129","66130","66131","66132","66133","66140","66141","66142","66143","66150","66151","66152","66153","66154","66155","66200","66259","66260","66265","66266","66271","66272","66273","66274","66275","66280","66282","66287","66288","66289","66292","66293","66294","66295","66299","66301","66302","66303","66304","66305","66306","66307","66308","66309","66310","66311","66312","66321","66322","66330","66333","66337","66338","66340","66341","66346","66347","66348","66351","66352","66353","66354","66355","66359","66361","66362","66363","66364","66365","66366","66367","66368","66369","66370","66376","66377","66386","66399","66401","66402","66403","66404","66405","66406","66407","66408","66409","66415","66421","66424","66431","66432","66433","66440","66450","66453","66457","66458","66459","66461","66462","66463","66464","66465","66466","66467","66468","66469","66470","66475","66476","66482","66484","66497","66500","66501","66503","66504","66506","66507","66509","66511","66512","66513","66514","66515","66516","66517","66518","66519","66520","66521","66522","66531","66538","66539","66540","66549","66550","66557","66558","66559","66560","66564","66565","66566","66571","66578","66579","66580","66583","66584","66585","66589","66591","66592","66593","66594","66595","66596","66597","66606","66616","66620","66621","66623","66625","66629","66630","66631","66636","66637","66640","66646","66647","66649","66651","66652","66653","66654","66657","66661","66663","66679","66680","66681","66684","66687","66688","66689","66693","66694","66695","66701","66702","66703","66706","66707","66709","66711","66712","66713","66714","66715","66716","66717","66718","66719","66720","66721","66722","66723","66724","66738","66740","66744","66745","66746","66747","66748","66749","66750","66751","66752","66763","66764","66765","66766","66770","66773","66774","66775","66777","66780","66781","66782","66787","66788","66793","66798","66799","66800","66802","66803","66804","66806","66809","66811","66822","66836","66839","66841","66842","66843","66844","66845","66849","66851","66862","66863","66864","66865","66869","66871","66872","66873","66877","66879","66880","66882","66883","66885","66887","66888","66892","66894","66895","66896","66897","66901","66903","66904","66905","66907","66909","66910","66911","66912","66914","66916","66917","66919","66921","66922","66923","66924","66925","66926","66927","66928","66929","66930","66931","66932","66933","66934","66935","66948","66950","66951","66953","66954","66955","66957","66969","66970","66971","66972","66976","66978","66979","66981","66983","66986","66987","66989","66990","66991","66994","66996","66999","67001","67002","67003","67004","67005","67006","67007","67008","67009","67010","67011","67012","67013","67014","67021","67022","67023","67026","67028","67033","67034","67035","67037","67038","67039","67050","67051","67052","67053","67055","67056","67057","67058","67059","67061","67063","67065","67067","67069","67071","67072","67073","67075","67076","67077","67078","67082","67085","67086","67087","67088","67089","67090","67098","67099","67100","67101","67105","67106","67107","67108","67112","67113","67114","67117","67118","67119","67122","67125","67126","67127","67129","67130","67133","67134","67136","67137","67138","67141","67142","67143","67146","67147","67149","67150","67152","67157","67158","67159","67161","67165","67166","67167","67169","67200","67201","67202","67203","67204","67205","67206","67207","67208","67209","67210","67211","67212","67225","67227","67229","67240","67241","67242","67245","67246","67247","67248","67251","67256","67258","67259","67261","67262","67263","67264","67265","67266","67269","67271","67273","67278","67280","67281","67283","67284","67285","67286","67287","67290","67292","67294","67295","67297","67298","67299","67300","67302","67304","67305","67306","67307","67308","67309","67310","67311","67312","67313","67316","67317","67319","67321","67322","67323","67324","67325","67326","67327","67328","67329","67330","67331","67332","67333","67334","67338","67340","67341","67342","67343","67346","67354","67355","67356","67360","67361","67363","67365","67366","67368","67369","67370","67373","67374","67376","67377","67378","67401","67402","67403","67404","67405","67406","67407","67408","67409","67410","67429","67430","67431","67433","67434","67435","67445","67446","67447","67448","67454","67455","67456","67459","67460","67461","67462","67466","67468","67469","67471","67472","67473","67475","67480","67482","67483","67487","67489","67501","67502","67503","67504","67505","67506","67507","67508","67509","67510","67511","67512","67513","67514","67522","67523","67531","67533","67545","67547","67549","67550","67551","67564","67565","67566","67567","67568","67574","67575","67577","67578","67580","67582","67583","67585","67586","67587","67590","67591","67592","67593","67595","67596","67598","67599","67601","67602","67603","67604","67605","67606","67607","67608","67609","67610","67611","67612","67613","67614","67615","67616","67617","67618","67619","67620","67621","67622","67623","67650","67653","67655","67657","67659","67661","67663","67675","67677","67678","67680","67681","67683","67685","67686","67688","67691","67693","67697","67699","67700","67701","67705","67706","67707","67714","67715","67716","67718","67722","67724","67725","67727","67728","67729","67731","67732","67734","67735","67737","67742","67744","67745","67746","67748","67749","67751","67752","67753","67754","67756","67757","67759","67801","67802","67803","67806","67808","67811","67813","67814","67816","67817","67819","67821","67822","67823","67824","67826","67827","67829","68001","68002","68003","68004","68005","68006","68007","68008","68009","68010","68011","68012","68013","68014","68015","68016","68017","68018","68019","68020","68021","68022","68023","68024","68025","68026","68027","68028","68029","68030","68031","68032","68033","68034","68051","68052","68053","68054","68055","68056","68057","68058","68059","68060","68061","68062","68063","68064","68065","68066","68067","68068","68069","68070","68071","68072","68084","68085","68106","68107","68108","68109","68110","68111","68112","68113","68114","68115","68116","68117","68118","68119","68120","68121","68122","68123","68124","68126","68127","68128","68129","68130","68131","68132","68133","68134","68135","68136","68137","68138","68139","68140","68141","68142","68143","68144","68145","68146","68147","68148","68149","68150","68151","68152","68156","68159","68161","68163","68165","68167","68169","68171","68172","68173","68174","68175","68176","68177","68197","68199","68201","68202","68203","68204","68205","68207","68219","68221","68222","68229","68239","68241","68242","68243","68259","68261","68262","68263","68264","68265","68266","68267","68268","68273","68275","68276","68277","68280","68281","68282","68298","68299","68300","68301","68302","68305","68307","68309","68310","68311","68312","68315","68316","68317","68318","68319","68320","68321","68322","68323","68324","68325","68326","68340","68500","68501","68502","68503","68504","68505","68506","68507","68508","68509","68517","68519","68520","68521","68522","68526","68527","68528","68529","68535","68536","68537","68538","68542","68543","68544","68545","68549","68601","68602","68603","68604","68605","68606","68607","68612","68613","68619","68623","68636","68637","68638","68642","68643","68644","68645","68647","68649","68721","68723","68735","68736","68739","68740","68743","68744","68745","68753","68754","68755","68756","68757","68758","68759","68760","68761","68764","68766","68767","68768","68769","68770","68775","68776","68777","68778","68782","68783","68784","68786","68787","68789","68790","68791","68792","68794","68795","68796","68799","68800","68801","68804","68805","68806","68807","68809","69001","69002","69003","69004","69005","69006","69007","69008","69009","69010","69011","69012","69013","69014","69015","69016","69017","69018","69019","69020","69021","69022","69023","69024","69025","69026","69027","69028","69029","69030","69031","69032","69033","69034","69035","69036","69037","69038","69039","69040","69041","69042","69043","69044","69045","69046","69047","69048","69049","69050","69051","69052","69065","69066","69067","69068","69071","69072","69090","69091","69108","69110","69111","69112","69113","69115","69117","69118","69120","69121","69123","69124","69126","69139","69140","69141","69142","69151","69152","69153","69154","69155","69156","69157","69159","69168","69169","69170","69171","69172","69175","69178","69181","69182","69183","69184","69185","69189","69190","69191","69192","69193","69194","69198","69199","69200","69201","69202","69207","69208","69209","69210","69214","69215","69216","69221","69222","69223","69226","69227","69231","69232","69234","69235","69236","69239","69240","69242","69243","69245","69246","69247","69250","69251","69253","69254","69256","69257","69259","69401","69402","69403","69404","69405","69412","69425","69427","69428","69429","69430","69431","69434","69436","69437","69439","69441","69442","69443","69444","69445","69446","69447","69448","69449","69450","69451","69452","69459","69460","69465","69469","69479","69480","69483","69488","69489","69491","69493","69494","69495","69496","69497","69502","69503","69504","69505","69509","69510","69511","69514","69515","69517","69518","69901","69902","69903","69904","69905","69906","69907","69909","69910","69911","69912","69913","69914","69915","69916","69917","69918","69919","69920","69921","69922","69923","69924","69925","69926","69927","69928","69929","69930","69931","69932","69933","69934","69935","69936","69937","69938","69939","69940","69941","69942","69943","69944","69945","69946","69947","69948","69949","69950","69951","69952","69953","69954","69955","69956","69957","69958","69959","69960","69961","69962","69963","69964","69965","69966","69967","69968","69969","69970","69971","69972","69973","69974","69975","69976","69977","69978","69979","69980","69981","69982","69983","69985","69986","69987","69988","69989","69990","69991","69992","69993","69994","69995","69996","69997","69998","69999","70001","70002","70003","70004","70005","70006","70007","70008","70009","70010","70011","70012","70013","70014","70015","70016","70017","70018","70019","70020","70021","70022","70023","70024","70025","70026","70027","70028","70029","70030","70031","70032","70033","70034","70035","70036","70037","70038","70039","70040","70041","70042","70043","70044","70045","70046","70047","70048","70049","70060","70061","70062","70063","70064","70067","70068","70069","70070","70071","70072","70075","70076","70077","70106","70107","70108","70109","70110","70111","70112","70113","70114","70115","70116","70117","70118","70119","70120","70121","70122","70123","70124","70125","70126","70127","70128","70129","70130","70131","70133","70134","70135","70137","70138","70139","70140","70141","70142","70143","70144","70145","70146","70147","70148","70149","70150","70151","70152","70153","70154","70155","70156","70158","70161","70162","70163","70164","70165","70166","70168","70171","70173","70174","70176","70178","70180","70182","70184","70186","70188","70190","70191","70192","70193","70195","70197","70199","70301","70302","70303","70304","70305","70306","70308","70309","70310","70318","70319","70320","70322","70323","70324","70327","70329","70331","70332","70333","70334","70335","70336","70337","70338","70339","70340","70341","70342","70345","70361","70362","70363","70365","70366","70367","70369","70372","70374","70376","70378","70400","70401","70402","70403","70404","70405","70406","70407","70408","70409","70410","70416","70424","70425","70429","70431","70432","70435","70437","70439","70441","70442","70443","70444","70445","70446","70447","70448","70449","70450","70451","70452","70459","70460","70464","70465","70466","70467","70469","70471","70472","70473","70474","70475","70476","70477","70491","70494","70496","70499","70501","70502","70503","70504","70505","70506","70507","70508","70509","70510","70511","70512","70513","70518","70519","70520","70521","70522","70523","70537","70538","70539","70540","70542","70543","70544","70545","70546","70547","70549","70550","70551","70552","70556","70557","70558","70560","70563","70565","70567","70569","70571","70572","70573","70574","70577","70578","70579","70590","70591","70593","70594","70597","70599","70607","70619","70621","70622","70623","70624","70627","70628","70629","70630","70633","70635","70636","70637","70640","70642","70644","70701","70702","70703","70704","70705","70706","70707","70708","70709","70710","70711","70718","70719","70730","70731","70732","70734","70736","70745","70746","70747","70750","70751","70752","70753","70761","70763","70764","70765","70766","70767","70768","70769","70771","70772","70773","70774","70779","70780","70781","70782","70783","70784","70785","70786","70787","70788","70790","70791","70792","70794","70797","70798","70799","70801","70802","70803","70804","70806","70807","70808","70809","70810","70813","70817","70820","70821","70822","70825","70826","70827","70828","70829","70835","70836","70839","71001","71002","71003","71004","71005","71006","71007","71008","71009","71010","71011","71012","71013","71014","71015","71026","71027","71028","71029","71032","71034","71043","71044","71045","71046","71047","71048","71050","71051","71056","71058","71059","71060","71063","71065","71067","71069","71077","71079","71083","71084","71085","71087","71088","71089","71090","71093","71094","71095","71101","71102","71103","71106","71107","71108","71111","71112","71113","71116","71117","71120","71125","71126","71131","71132","71134","71135","71136","71137","71139","71140","71141","71144","71145","71148","71149","71150","71154","71155","71157","71159","71201","71202","71203","71204","71205","71206","71207","71208","71209","71210","71216","71217","71220","71221","71226","71229","71240","71241","71242","71243","71244","71247","71249","71250","71251","71252","71254","71255","71256","71257","71258","71260","71261","71263","71264","71265","71266","71268","71271","71272","71273","71274","71276","71277","71278","71279","71282","71283","71284","71287","71288","71292","71293","71294","71296","71297","71299","71301","71302","71303","71304","71305","71306","71307","71308","71315","71317","71319","71320","71327","71328","71331","71332","71334","71336","71337","71349","71350","71351","71352","71353","71354","71361","71362","71364","71365","71366","71367","71370","71371","71373","71381","71382","71384","71385","71386","71387","71394","71395","71397","71398","71399","71400","71403","71404","71405","71406","71409","71501","71502","71503","71504","71505","71506","71507","71508","71509","71518","71520","71522","71534","71535","71536","71540","71541","71543","71544","71545","71546","71547","71549","71550","71551","71554","71555","71556","71560","71563","71564","71566","71570","71571","71573","71574","71576","71577","71579","71601","71602","71603","71604","71605","71606","71607","71608","71609","71610","71611","71612","71613","71614","71627","71628","71629","71630","71631","71632","71634","71636","71638","71640","71642","71654","71655","71656","71657","71665","71666","71667","71668","71672","71673","71674","71675","71679","71680","71681","71685","71686","71687","71688","71691","71692","71693","71696","71697","71698","71701","71702","71703","71706","71707","71708","71711","71714","71717","71718","71720","71723","71724","71726","71727","71729","71730","71732","71733","71735","71737","71739","72001","72002","72003","72004","72005","72006","72007","72008","72009","72010","72011","72012","72013","72014","72015","72016","72017","72025","72026","72027","72028","72068","72070","72072","72074","72076","72105","72106","72108","72109","72110","72111","72116","72117","72119","72120","72121","72124","72125","72126","72127","72128","72129","72131","72132","72133","72135","72136","72138","72141","72142","72144","72145","72147","72149","72151","72152","72153","72154","72160","72172","72175","72176","72178","72181","72184","72185","72186","72187","72189","72191","72192","72193","72194","72195","72200","72202","72206","72207","72208","72213","72214","72215","72218","72219","72221","72222","72224","72226","72227","72229","72231","72232","72233","72234","72235","72236","72237","72238","72239","72240","72250","72256","72257","72258","72261","72263","72270","72275","72276","72277","72278","72280","72281","72282","72283","72285","72286","72287","72290","72293","72294","72296","72297","72299","72301","72302","72303","72304","72305","72306","72307","72308","72309","72310","72311","72312","72322","72323","72332","72334","72336","72348","72349","72351","72355","72356","72358","72359","72361","72362","72364","72365","72367","72369","72379","72386","72387","72388","72393","72401","72402","72403","72406","72407","72408","72411","72412","72414","72415","72417","72419","72421","72422","72423","72424","72425","72426","72427","72428","72429","72434","72435","72436","72437","72438","72439","72440","72458","72459","72461","72469","72474","72475","72477","72479","72481","72482","72484","72485","72486","72488","72501","72502","72503","72505","72506","72507","72510","72511","72513","72514","72516","72517","72519","72521","72522","72523","72525","72531","72532","72534","72535","72537","72539","72541","72542","72543","72544","72545","72546","72555","72562","72563","72564","72565","72566","72567","72574","72575","72576","72577","72581","72582","72584","72585","72587","72589","72601","72602","72603","72604","72605","72606","72607","72608","72609","72610","72611","72612","72622","72629","72631","72632","72633","72636","72637","72639","72644","72645","72646","72649","72650","72651","72654","72655","72657","72658","72660","72661","72663","72664","72666","72667","72669","72700","72701","72702","72703","72704","72705","72706","72707","72708","72709","72710","72711","72712","72713","72714","72715","72716","72717","72718","72719","72720","72731","72734","72735","72736","72737","72740","72741","72742","72750","72751","72752","72757","72758","72760","72762","72764","72766","72768","72770","72771","72772","72773","72774","72780","72781","72783","72784","72785","72786","72787","72793","72794","72795","72796","72800","72801","72802","72805","72806","72807","72810","72813","72814","72815","72818","72820","72821","72822","72823","72827","72829","73001","73002","73003","73004","73005","73006","73007","73008","73009","73010","73011","73012","73013","73014","73025","73027","73029","73030","73033","73035","73037","73040","73047","73048","73049","73050","73051","73054","73055","73056","73057","73058","73061","73062","73063","73066","73067","73068","73069","73072","73073","73074","73075","73079","73080","73081","73082","73084","73087","73088","73089","73092","73093","73095","73096","73098","73099","73100","73101","73102","73104","73105","73107","73108","73110","73111","73113","73114","73116","73117","73119","73201","73202","73203","73207","73219","73220","73221","73222","73223","73227","73228","73230","73231","73232","73235","73236","73237","73238","73240","73241","73242","73243","73244","73249","73252","73253","73254","73257","73258","73259","73262","73263","73265","73266","73268","73269","73271","73272","73274","73275","73277","73278","73301","73302","73303","73304","73309","73310","73312","73324","73326","73329","73330","73331","73333","73337","73338","73340","73342","73344","73345","73347","73349","73401","73402","73403","73404","73405","73406","73407","73408","73409","73410","73413","73414","73416","73425","73426","73427","73428","73430","73431","73432","73433","73434","73438","73439","73441","73442","73443","73444","73446","73447","73448","73450","73451","73453","73457","73460","73461","73463","73466","73467","73469","73471","73472","73473","73477","73479","73485","73486","73488","73489","73491","73492","73494","73495","73497","73499","73501","73502","73503","73504","73505","73506","73507","73508","73509","73510","73513","73514","73515","73516","73519","73520","73521","73522","73523","73524","73525","73527","73529","73533","73534","73535","73538","73540","73541","73542","73545","73547","73548","73550","73551","73553","73554","73555","73557","73560","73561","73563","73564","73565","73566","73568","73569","73571","73572","73574","73575","73577","73579","73601","73602","73603","73604","73605","73606","73607","73608","73610","73611","73614","73624","73625","73626","73627","73630","73635","73636","73637","73638","73642","73643","73644","73645","73647","73648","73649","73650","73651","73652","73655","73656","73657","73660","73661","73663","73664","73666","73667","73669","73701","73702","73703","73704","73705","73706","73707","73708","73709","73710","73711","73712","73713","73714","73717","73723","73724","73726","73728","73730","73732","73733","73734","73744","73745","73747","73748","73751","73752","73758","73760","73761","73762","73765","73766","73767","73770","73773","73774","73776","73777","73779","74001","74002","74003","74004","74005","74006","74007","74008","74009","74010","74011","74012","74013","74014","74015","74016","74017","74018","74019","74020","74021","74022","74023","74024","74025","74026","74027","74028","74055","74056","74057","74058","74059","74064","74065","74066","74067","74068","74071","74072","74074","74076","74078","74080","74081","74082","74083","74098","74099","74100","74148","74149","74150","74151","74158","74159","74160","74161","74162","74163","74164","74165","74166","74167","74168","74169","74170","74172","74173","74174","74177","74182","74183","74184","74185","74189","74193","74194","74196","74197","74199","74201","74206","74207","74208","74211","74214","74215","74216","74219","74220","74221","74223","74224","74226","74227","74229","74232","74233","74235","74238","74239","74243","74245","74246","74248","74249","74251","74252","74254","74255","74257","74259","74301","74302","74303","74304","74305","74306","74307","74308","74309","74310","74317","74319","74321","74333","74334","74336","74337","74338","74343","74344","74345","74348","74349","74350","74351","74354","74355","74357","74358","74360","74361","74363","74366","74367","74369","74370","74372","74374","74375","74376","74377","74379","74382","74383","74385","74386","74388","74389","74391","74392","74394","74395","74397","74399","74401","74402","74405","74415","74417","74418","74420","74423","74424","74426","74427","74429","74501","74502","74503","74504","74505","74506","74507","74508","74509","74510","74516","74517","74518","74519","74520","74523","74530","74532","74533","74535","74536","74538","74541","74542","74544","74545","74547","74549","74551","74552","74553","74554","74555","74556","74561","74564","74568","74569","74571","74572","74573","74575","74579","74580","74582","74585","74586","74587","74588","74589","74592","74594","74595","74597","74599","74611","74613","74622","74623","74626","74627","74629","74630","74632","74633","74635","74638","74639","74641","74642","74643","74644","74649","74650","74651","74653","74665","74668","74670","74671","74673","74674","74676","74677","74679","74701","74702","74703","74706","74710","74711","74712","74713","74714","74722","74723","74724","74725","74726","74731","74732","74733","74736","74737","74738","74740","74743","74744","74746","74747","74749","74801","74802","74803","74804","74805","74806","74807","74811","74812","74819","74821","74825","74826","74827","74831","74832","74834","74835","74838","74842","74847","74850","74851","74852","74855","74858","74861","74862","74864","74865","74867","74869","74871","74872","74873","74874","74875","74876","74877","74878","74879","74887","74889","74898","74899","74900","74903","74904","74906","74909","74910","74912","74913","74915","74916","74918","74919","74921","74922","74924","74925","74927","74928","74930","74931","74933","74934","74936","74937","74939","75001","75002","75003","75004","75005","75006","75010","75013","75015","75020","75021","75022","75023","75031","75032","75033","75035","75038","75039","75040","75045","75046","75047","75050","75053","75054","75056","75057","75059","75090","75091","75093","75100","75101","75102","75103","75104","75105","75106","75107","75108","75109","75110","75111","75112","75113","75114","75115","75116","75117","75118","75119","75120","75134","75136","75138","75139","75145","75146","75147","75148","75149","75150","75151","75152","75153","75154","75155","75156","75157","75158","75159","75162","75166","75169","75170","75172","75173","75175","75177","75179","75180","75181","75194","75196","75197","75198","75201","75203","75204","75210","75211","75212","75213","75217","75218","75219","75220","75221","75223","75224","75225","75228","75231","75233","75234","75236","75237","75239","75240","75242","75243","75245","75248","75249","75305","75312","75313","75314","75316","75317","75323","75328","75331","75332","75334","75335","75337","75339","75351","75352","75353","75354","75357","75358","75363","75365","75378","75379","75380","75382","75385","75386","75387","75389","75391","75392","75394","75395","75397","75399","75401","75402","75403","75404","75405","75406","75412","75415","75417","75424","75425","75428","75429","75430","75433","75434","75435","75438","75439","75440","75443","75444","75446","75447","75449","76001","76002","76003","76004","76005","76006","76007","76008","76009","76010","76011","76012","76013","76014","76015","76016","76017","76018","76019","76020","76021","76022","76023","76024","76025","76026","76027","76028","76029","76030","76031","76032","76033","76034","76035","76036","76037","76038","76039","76040","76041","76042","76043","76044","76045","76046","76047","76048","76049","76050","76051","76052","76053","76054","76055","76056","76057","76058","76059","76060","76061","76062","76063","76064","76065","76070","76073","76088","76089","76090","76091","76092","76093","76094","76095","76096","76097","76098","76099","76100","76101","76102","76103","76104","76105","76106","76107","76108","76109","76110","76111","76112","76113","76114","76115","76116","76117","76118","76119","76120","76121","76122","76123","76124","76125","76126","76127","76128","76131","76133","76135","76137","76139","76141","76142","76143","76147","76149","76150","76151","76152","76153","76154","76155","76156","76157","76158","76159","76160","76161","76162","76163","76164","76180","76181","76182","76183","76185","76187","76189","76191","76192","76193","76199","76201","76202","76203","76204","76205","76206","76207","76208","76209","76210","76216","76217","76225","76227","76228","76229","76230","76231","76232","76233","76234","76239","76240","76241","76242","76243","76245","76246","76247","76248","76249","76250","76251","76252","76253","76254","76255","76256","76257","76258","76259","76260","76261","76262","76263","76269","76270","76271","76272","76273","76275","76276","76277","76281","76282","76287","76288","76289","76291","76297","76298","76299","76300","76307","76308","76309","76310","76312","76314","76316","76327","76328","76329","76332","76333","76334","76337","76338","76339","76344","76345","76346","76347","76351","76352","76353","76356","76359","76401","76402","76403","76404","76405","76406","76407","76408","76409","76410","76411","76412","76413","76414","76432","76434","76435","76437","76441","76442","76443","76444","76448","76449","76450","76451","76456","76457","76458","76461","76462","76463","76467","76468","76470","76473","76474","76476","76477","76479","76481","76482","76483","76484","76485","76486","76487","76488","76490","76491","76492","76493","76494","76495","76497","76498","76513","76514","76517","76518","76519","76520","76521","76522","76523","76524","76525","76526","76527","76528","76530","76532","76534","76547","76549","76551","76552","76553","76554","76555","76556","76560","76561","76562","76568","76569","76571","76584","76585","76586","76587","76593","76594","76596","76597","76599","76601","76602","76603","76604","76605","76606","76607","76608","76609","76610","76611","76612","76613","76614","76615","76616","76623","76624","76625","76626","76627","76642","76643","76646","76652","76653","76654","76658","76661","76662","76663","76664","76669","76673","76674","76676","76680","76683","76684","76689","76690","76691","76694","76698","76699","76700","76703","76704","76706","76707","76709","76711","76712","76713","76714","76715","76716","76717","76725","76726","76727","76730","76731","76732","76734","76735","76736","76742","76744","76751","76752","76753","76756","76757","76758","76759","76761","76764","76767","76768","76770","76771","76773","76774","76776","76777","76779","76801","76802","76803","76804","76805","76806","76807","76808","76809","76810","76811","76812","76813","76814","76815","76816","76817","76822","76823","76825","76826","76828","76829","76831","76833","76835","76840","76841","76842","76846","76848","76849","76850","76851","76855","76857","76858","76859","76863","76865","76866","76867","76870","76872","76873","76874","76877","76878","76879","76881","76882","76883","76887","76889","76891","77570","77571","77572","77573","77574","77575","77576","77577","77578","77579","77580","77581","77582","77583","77584","77585","77586","77587","77588","77589","77590","77591","77592","77593","77594","77595","77596","77597","77598","77599","77601","77602","77603","77604","77605","77606","77607","77608","77609","77610","77611","77612","77613","77614","77615","77616","77617","77618","77626","77627","77628","77629","77633","77635","77636","77637","77638","77639","77640","77642","77644","77646","77647","77648","77649","77652","77654","77656","77660","77661","77662","77663","77666","77667","77668","77669","77688","77689","77690","77691","77692","77694","77700","77701","77702","77704","77705","77706","77709","77716","77723","77724","77725","77728","77731","77732","77733","77736","77737","77740","77743","77744","77746","77749","77750","77751","77752","77756","77761","77767","77768","77770","77773","77776","77779","77781","77784","77785","77787","77788","77790","77791","77793","77794","77796","77797","77799","77808","77809","77810","77811","77812","77813","77815","77828","77830","77833","77834","77836","77837","77839","77851","77852","77853","77854","77855","77866","77867","77868","77869","77870","77871","77872","77873","77876","77880","77883","77884","77886","77887","77889","77901","77902","77903","77904","77905","77906","77907","77908","77909","77910","77911","77912","77913","77914","77922","77924","77925","77926","77927","77928","77929","77930","77931","77933","77948","77949","77950","77951","77954","77955","77956","77957","77960","77961","77963","77966","77971","77972","77974","77975","77977","77978","78001","78002","78003","78004","78005","78006","78007","78008","78009","78010","78011","78012","78013","78040","78041","78044","78045","78046","78048","78050","78052","78054","78056","78057","78058","78060","78065","78066","78067","78068","78069","78073","78074","78078","78083","78086","78087","78089","78091","78092","78093","78094","78098","78100","78103","78104","78105","78106","78107","78112","78113","78114","78115","78116","78120","78121","78122","78123","78126","78127","78128","78129","78132","78133","78134","78136","78137","78138","78141","78142","78144","78145","78147","78148","78151","78152","78153","78154","78155","78156","78157","78158","78159","78166","78170","78171","78172","78173","78176","78177","78178","78179","78183","78187","78188","78189","78190","78194","78199","78201","78202","78203","78204","78205","78206","78207","78208","78209","78210","78211","78212","78213","78221","78224","78228","78229","78230","78231","78234","78239","78240","78241","78244","78245","78247","78250","78251","78253","78254","78256","78257","78259","78260","78262","78263","78264","78266","78267","78269","78301","78302","78303","78304","78305","78306","78307","78315","78333","78337","78338","78343","78345","78351","78354","78355","78357","78359","78401","78402","78403","78404","78405","78406","78407","78408","78409","78410","78411","78412","78413","78414","78415","78416","78417","78418","78419","78420","78421","78422","78423","78429","78430","78431","78432","78433","78434","78435","78436","78437","78454","78455","78456","78457","78458","78459","78460","78461","78462","78464","78465","78467","78472","78473","78476","78477","78479","78501","78502","78503","78505","78506","78507","78508","78509","78510","78511","78512","78513","78532","78543","78544","78545","78546","78549","78550","78551","78554","78555","78556","78559","78560","78561","78564","78567","78568","78570","78571","78573","78576","78577","78579","78580","78582","78583","78585","78586","78588","78589","78591","78592","78594","78595","78597","78598","78600","78601","78603","78604","78606","78607","78609","78611","78612","78613","78614","78615","78616","78617","78618","78628","78635","78636","78637","78638","78639","78640","78647","78648","78649","78652","78653","78655","78656","78658","78661","78662","78664","78665","78667","78669","78701","78702","78703","78704","78707","78711","78713","78727","78730","78731","78733","78734","78736","78737","78739","79001","79002","79003","79004","79005","79006","79007","79008","79009","79010","79011","79012","79013","79014","79015","79016","79017","79018","79019","79020","79021","79022","79023","79025","79026","79036","79041","79061","79062","79070","79071","79073","79077","79078","79079","79080","79081","79083","79084","79085","79086","79087","79088","79089","79090","79091","79093","79094","79095","79098","79100","79102","79104","79106","79108","79110","79111","79112","79114","79115","79117","79120","79121","79122","79123","79130","79131","79132","79133","79137","79138","79139","79140","79183","79184","79185","79188","79189","79194","79195","79196","79199","79206","79207","79208","79211","79212","79213","79215","79216","79217","79219","79220","79221","79224","79225","79227","79228","79229","79230","79232","79235","79238","79239","79241","79244","79245","79246","79249","79252","79254","79256","79258","79261","79262","79263","79268","79269","79271","79274","79276","79279","79280","79282","79283","79285","79286","79288","79289","79291","79292","79294","79295","79297","79299","79300","79308","79310","79312","79325","79326","79327","79330","79331","79332","79333","79336","79337","79338","79341","79346","79348","79349","79350","79351","79353","79356","79359","79361","79362","79364","79365","79366","79367","79369","79371","79372","79373","79374","79375","79379","79389","79390","79391","79395","79396","79397","79400","79410","79415","79418","79419","79420","79421","79423","79424","79426","79427","79429","79520","79533","79537","79539","79540","79541","79574","79576","79585","79588","79589","79591","79592","79594","79595","79597","79599","79601","79602","79603","79604","79605","79606","79607","79608","79611","79613","79618","79629","79630","79631","79633","79634","79637","79639","79650","79660","79662","79664","79669","79670","79674","79675","79677","79682","79685","79686","79687","79688","79689","79690","79692","79694","79695","79713","79725","79726","79727","79730","79733","79736","79737","79738","79739","79741","79749","79751","79752","79753","79761","79771","79772","79774","79777","79780","79781","79782","79783","79787","79790","79793","79798","79799","79801","79802","79803","79804","79805","79806","79807","79809","79811","79812","79813","79814","79815","79821","79822","79829","79830","79831","79837","79838","79843","79844","79845","79848","79849","79850","79853","79854","79856","79857","79859","79860","79862","79865","79868","79871","79872","79874","79875","79877","79879","80001","80002","80003","80004","80005","80006","80007","80008","80009","80010","80011","80012","80013","80014","80015","80016","80017","80018","80019","80020","80021","80030","80031","80032","80033","80034","80035","80036","80037","80042","80043","80044","80045","80046","80047","80048","80049","80050","80051","80052","80058","80059","80061","80062","80063","80064","80065","80066","80067","80068","80069","80075","80076","80077","80078","80079","80080","80081","80082","80083","80084","80085","80086","80087","80088","80089","80097","80098","80099","80100","80101","80102","80103","80104","80105","80147","80148","80149","80150","80151","80152","80153","80154","80155","80156","80157","80158","80159","80160","80161","80162","80163","80164","80165","80166","80167","80168","80169","80170","80171","80172","80173","80174","80175","80176","80177","80178","80179","80180","80181","80182","80183","80184","80185","80186","80187","80188","80189","80190","80191","80192","80193","80194","80195","80196","80197","80198","80199","80200","80201","80202","80203","80204","80205","80206","80207","80208","80209","80210","80211","80212","80213","80214","80215","80216","80217","80218","80219","80221","80222","80227","80228","80240","80248","80249","80250","80251","80253","80258","80259","80260","80261","80263","80264","80266","80267","80268","80269","80270","80271","80272","80273","80275","80276","80277","80278","80279","80280","80281","80282","80283","80284","80285","80286","80287","80289","80290","80291","80292","80294","80295","80297","80298","80300","80301","80302","80303","80304","80306","80308","80309","80310","80311","80313","80314","80315","80316","80317","80318","80319","80320","80321","80322","80323","80324","80325","80326","80327","80328","80329","80331","80333","80335","80336","80337","80339","80340","80400","80451","80452","80453","80454","80455","80456","80466","80469","80501","80502","80503","80504","80505","80506","80524","80525","80530","80534","80535","80538","80539","80601","80602","80603","80604","80605","80606","80607","80608","80609","80614","80615","80632","80634","80636","80637","80638","80639","80671","80672","80673","80674","80675","80676","80682","80683","80684","80686","80687","80689","80700","80701","80702","80703","80704","80705","80706","80707","80708","80709","80710","80711","80712","80713","80714","80715","80716","80717","80718","80719","80720","80721","80722","80750","80751","80752","80753","80754","80777","80778","80780","80781","80782","80784","80786","80787","80788","80789","80790","80791","80792","80794","80796","80797","80798","80799","80801","80802","80803","80804","80805","80807","80809","80901","80902","80903","80904","80905","80906","80910","80911","80912","80913","80914","80915","80916","80920","80931","80933","80935","80937","80939","80971","80972","80973","80974","80975","80976","80977","80991","80992","80993","80995","80997","80999","81001","81002","81003","81004","81005","81006","81007","81008","81009","81010","81011","81012","81013","81014","81015","81016","81017","81018","81019","81020","81021","81022","81023","81024","81025","81026","81027","81028","81029","81030","81031","81032","81033","81034","81035","81036","81037","81038","81039","81040","81041","81042","81043","81044","81045","81046","81047","81048","81049","81050","81051","81052","81053","81054","81055","81056","81057","81058","81059","81060","81061","81062","81063","81064","81065","81066","81067","81068","81069","81201","81202","81203","81204","81205","81206","81207","81208","81213","81214","81215","81218","81219","81220","81236","81237","81238","81241","81243","81245","81247","81248","81249","81301","81302","81303","81304","81305","81306","81307","81308","81309","81310","81311","81312","81313","81314","81315","81316","81317","81318","81319","81320","81322","81331","81332","81333","81334","81335","81336","81337","81338","81339","81340","81350","81354","81355","81356","81357","81358","81359","81360","81362","81363","81364","81365","81366","81367","81369","81371","81373","81375","81377","81379","81451","81452","81453","81454","81455","81456","81457","81458","81459","81460","81475","81476","81477","81479","81501","81502","81503","81504","81505","81506","81507","81508","81509","81510","81511","81517","81518","81519","81520","81531","81532","81533","81534","81535","81536","81537","81539","81541","81543","81545","81547","81549","81550","81601","81602","81603","81604","81605","81606","81607","81608","81609","81610","81611","81612","81613","81614","81615","81616","81617","81618","81619","81620","81627","81628","81629","81630","81631","81632","81633","81634","81635","81655","81658","81659","81660","81662","81663","81664","81665","81666","81667","81669","81671","81673","81675","81677","81679","81701","81702","81703","81704","81705","81706","81707","81708","81709","81710","81713","81714","81715","81716","81718","81723","81725","81726","81727","81728","81729","81731","81732","81733","81735","81737","81739","81801","81802","81803","81804","81805","81806","81807","81820","81823","81825","81827","81829","81901","81902","81903","81904","81905","81906","81907","81908","81909","81910","81911","81914","81915","81916","81917","81918","81919","81920","81921","81922","81925","81927","81929","81987","81988","81989","81995","81997","81999","82001","82002","82004","82008","82018","82019","82020","82024","82030","82031","82032","82033","82034","82035","82036","82037","82038","82039","82041","82047","82049","82054","82057","82061","82064","82065","82067","82069","82101","82102","82103","82104","82110","82116","82117","82118","82119","82120","82121","82122","82131","82132","82133","82134","82135","82138","82140","82141","82142","82143","82144","82145","82148","82149","82152","82166","82175","82178","82179","82180","82181","82182","82183","82184","82185","82194","82205","82211","82212","82213","82215","82216","82217","82218","82219","82223","82224","82225","82229","82234","82237","82239","82241","82242","82243","82244","82245","82246","82247","82254","82256","82266","82269","82270","82272","82275","82276","82278","82279","82281","82284","82285","82287","82288","82290","82291","82293","82294","82296","82297","82299","82300","82301","82302","82303","82304","82305","82306","82307","82308","82309","82310","82311","82315","82316","82317","82319","82320","82321","82322","82323","82324","82327","82328","82335","82340","82341","82343","82346","82347","82349","82351","82352","82353","82354","82355","82356","82357","82360","82362","82363","82377","82378","82380","82381","82383","82386","82387","82389","82390","82392","82393","82395","82396","82398","82399","82401","82402","82404","82405","82407","82409","82411","82412","82413","82414","82418","82431","82432","82433","82435","82436","82438","82439","82441","82442","82444","82445","82447","82449","82451","82452","82453","82454","82455","82456","82457","82458","82459","82460","82467","82475","82477","82478","82481","82482","82483","82484","82487","82488","82490","82491","82493","82494","82496","82497","82499","82501","82502","82503","82504","82505","82506","82507","82510","82515","82532","82533","82534","82538","82541","82544","82547","82549","83001","83002","83003","83004","83005","83006","83007","83008","83009","83011","83012","83013","83014","83015","83016","83017","83018","83019","83022","83024","83026","83027","83028","83029","83030","83034","83043","83044","83045","83046","83047","83049","83052","83053","83054","83055","83056","83057","83059","83060","83061","83064","83065","83066","83067","83069","83071","83075","83076","83077","83080","83083","83084","83085","83088","83089","83090","83091","83093","83094","83095","83097","83098","83099","83100","83101","83102","83104","83105","83106","83109","83112","83115","83119","83122","83123","83125","83126","83128","83129","83131","83132","83134","83135","83137","83139","83201","83202","83203","83204","83205","83206","83207","83208","83209","83210","83211","83212","83219","83220","83221","83224","83225","83226","83227","83228","83229","83230","83231","83233","83236","83241","83242","83243","83244","83246","83250","83251","83253","83254","83256","83257","83259","83261","83262","83263","83264","83265","83266","83267","83268","83269","83274","83276","83278","83301","83302","83303","83304","83306","83308","83309","83310","83313","83314","83315","83317","83318","83319","83320","83321","83324","83327","83329","83330","83331","83334","83335","83336","83339","83342","83346","83347","83349","83350","83352","83353","83355","83358","83361","83362","83364","83365","83367","83368","83370","83371","83373","83374","83376","83377","83379","83381","83382","83383","83384","83385","83386","83387","83388","83391","83393","83394","83395","83400","83404","83405","83406","83407","83410","83411","83413","83416","83417","83435","83448","83449","83450","83451","83454","83455","83457","83458","83461","83462","83463","83464","83465","83471","83483","83486","83487","83501","83502","83503","83504","83505","83506","83507","83508","83509","83510","83512","83513","83523","83524","83525","83527","83530","83531","83533","83536","83537","83539","83540","83541","83543","83544","83546","83547","83549","83550","83553","83555","83556","83558","83559","83561","83562","83564","83567","83569","83601","83602","83603","83604","83605","83607","83618","83620","83623","83624","83626","83627","83629","83631","83632","83633","83634","83635","83636","83637","83646","83661","83666","83667","83668","83670","83671","83673","83674","83676","83677","83679","83681","83682","83684","83700","83701","83702","83703","83704","83705","83707","83708","83711","83712","83713","83714","83722","83724","83727","83730","83731","83732","83733","83734","83735","83737","84001","84002","84003","84004","84005","84006","84007","84008","84009","84010","84011","84012","84014","84016","84018","84019","84020","84021","84022","84023","84024","84026","84028","84030","84032","84034","84036","84037","84042","84043","84044","84048","84051","84052","84053","84056","84061","84062","84063","84066","84067","84069","84072","84076","84079","84080","84082","84083","84085","84086","84088","84089","84091","84092","84094","84095","84097","84098","84100","84101","84103","84104","84106","84107","84109","84122","84123","84124","84125","84126","84130","84131","84132","84133","84134","84137","84140","84144","84149","84150","84152","84153","84155","84156","84157","84160","84161","84162","84163","84164","84166","84168","84169","84171","84172","84174","84175","84177","84178","84180","84181","84183","84184","84186","84187","84189","84200","84301","84302","84303","84304","84307","84320","84323","84326","84329","84332","84333","84335","84337","84339","84341","84342","84343","84344","84347","84353","84354","84355","84359","84360","84361","84364","84365","84367","84368","84371","84372","84375","84378","84381","84384","84385","84387","84389","84401","84402","84403","84404","84405","84412","84413","84416","84417","84419","84420","84421","84424","84425","84427","84428","84431","84432","84434","84435","84437","84439","84441","84442","84444","84445","84446","84447","84453","84464","84465","84466","84467","84468","84469","84470","84471","84472","84478","84479","84480","84481","84482","84483","84484","84489","84494","84495","84496","84497","84498","84503","84504","84505","84508","84509","84510","84513","84514","84515","84518","84519","84520","84521","84524","84525","84526","84529","84533","84534","84535","84536","84539","84543","84544","84546","84547","84549","84550","84552","84553","84555","84556","84558","84559","84561","84562","84564","84565","84567","84568","84570","84571","84573","84574","84576","84577","84579","85001","85002","85003","85004","85005","85006","85007","85008","85009","85010","85016","85017","85018","85019","85020","85021","85022","85023","85024","85025","85037","85040","85041","85042","85043","85044","85045","85046","85047","85049","85051","85053","85055","85057","85065","85066","85067","85071","85072","85073","85074","85077","85080","85081","85084","85085","85086","85088","85089","85092","85095","85096","85098","85099","85101","85104","85105","85107","85108","85110","85111","85113","85114","85116","85117","85119","85120","85122","85123","85125","85126","85128","85129","85131","85132","85134","85135","85137","85139","85201","85202","85203","85204","85205","85206","85207","85208","85209","85210","85214","85217","85219","85221","85227","85229","85230","85232","85235","85238","85241","85244","85247","85250","85251","85253","85254","85256","85258","85259","85261","85262","85263","85264","85265","85266","85270","85273","85276","85279","85280","85283","85284","85285","85286","85290","85291","85293","85296","85298","85301","85302","85304","85305","85307","85309","85311","85312","85313","85314","85315","85316","85317","85318","85319","85322","85324","85325","85326","85327","85328","85329","85330","85333","85334","85335","85336","85340","85341","85342","85343","85349","85350","85351","85352","85354","85356","85359","85360","85361","85362","85366","85368","85369","85370","85371","85372","85373","85374","85375","85376","85378","85379","85380","85385","85386","85391","85395","85396","85397","85399","85402","85405","85406","85408","85410","85411","85413","85414","85416","85417","85419","85421","85422","85423","85424","85425","85426","85430","85435","85436","85445","85447","85452","85453","85456","85457","85459","85461","85462","85464","85465","85467","85469","85500","85501","85502","85503","85504","85505","85506","85509","85510","85511","85518","85519","85521","85529","85530","85531","85535","85536","85540","85547","85551","85552","85553","85554","85555","85560","85567","85568","85570","85571","85572","85573","85577","85579","85580","85581","85582","85586","85587","85588","85591","85592","85593","85594","85596","85598","85599","85604","85605","85606","85607","85608","85609","85610","85611","85614","85615","85617","85618","85619","85622","85623","85625","85626","85627","85629","85630","85631","85632","85635","85639","85640","85641","85643","85644","85646","85647","85649","85650","85652","85653","85656","85658","85659","85661","85662","85663","85664","85665","85667","85669","85701","85702","85703","85704","85705","85706","85711","85716","85729","85730","85731","85732","85733","85735","85736","85737","85738","85739","85740","85741","85742","85743","85745","85746","85747","85748","85749","85750","85751","85752","85757","85758","85759","85760","85761","85762","85764","85765","85766","85767","85769","85770","85771","85772","85773","85774","85775","85777","85778","85808","85809","85810","85811","85812","85813","85814","85815","85816","85817","85818","85819","85820","85821","86001","86002","86003","86004","86005","86006","86007","86008","86009","86010","86011","86012","86013","86014","86015","86016","86026","86027","86028","86029","86030","86031","86032","86033","86034","86035","86036","86037","86038","86039","86040","86041","86042","86043","86044","86045","86046","86047","86048","86062","86063","86067","86068","86069","86070","86071","86072","86073","86086","86087","86094","86095","86100","86108","86109","86110","86111","86112","86113","86114","86115","86121","86130","86132","86133","86134","86135","86136","86140","86141","86142","86143","86144","86145","86147","86150","86152","86153","86154","86156","86157","86159","86161","86163","86165","86167","86169","86171","86172","86173","86177","86179","86181","86182","86183","86197","86199","86211","86212","86213","86216","86218","86219","86220","86221","86223","86224","86225","86226","86301","86302","86303","86304","86305","86309","86313","86316","86329","86330","86331","86332","86343","86344","86345","86346","86356","86357","86358","86359","86368","86369","86370","86371","86379","86381","86382","86383","86391","86392","86394","86397","86399","86400","86401","86405","86406","86407","86408","86415","86416","86420","86424","86431","86436","86438","86441","86442","86444","86445","86447","86450","86453","86456","86459","86462","86465","86469","86470","86471","86473","86476","86477","86479","86480","86482","86483","86485","86486","86488","86489","86491","86492","86494","86495","86497","86498","86500","86502","86504","86505","86507","86508","86510","86511","86513","86514","86517","86519","86521","86522","86523","86524","86529","86542","86543","86544","86545","86551","86554","86555","86556","86558","86559","86561","86562","86564","86565","86567","86568","86570","86571","86573","86574","86576","86577","86579","86601","86602","86603","86604","86606","86607","86609","86633","86634","86635","86637","86640","86641","86643","86644","86646","86647","86650","86651","86652","86653","86655","86656","86657","86659","86660","86663","86666","86668","86669","86672","86673","86674","86675","86676","86678","86679","86681","86682","86684","86685","86687","86688","86689","86690","86692","86694","86695","86697","86698","86700","86701","86703","86704","86706","86707","86709","86711","86712","86713","86714","86715","86716","86720","86732","86733","86735","86736","86738","86739","86741","86742","86744","86745","86747","86748","86750","86751","86753","86754","86756","86757","86759","86801","86802","86803","86804","86807","86814","86815","86816","86817","86818","86819","86820","86825","86826","86827","86830","86833","86834","86836","86837","86838","86839","86842","86843","86845","86846","86847","86849","86850","86851","86853","86854","86856","86857","86859","86860","86862","86863","86865","86866","86868","86869","86871","86872","86874","86875","86877","86879","86881","86882","86883","86884","86885","86886","86887","86890","86891","86892","86894","86895","86896","86899","86911","86912","86913","86915","86916","86917","86919","86920","86922","86923","86925","86926","86928","86929","86931","86932","86934","86935","86937","86938","86940","86941","86943","86944","86946","86947","86949","86951","86952","86953","86956","86967","86968","86971","86972","86974","86975","86977","86978","86980","86981","86983","86984","86986","86987","86989","87400","87401","87402","87403","87404","87405","87406","87407","87408","87409","87410","87411","87412","87413","87414","87415","87416","87428","87430","87432","87433","87434","87435","87437","87439","87440","87441","87443","87448","87449","87452","87453","87454","87455","87459","87460","87463","87466","87467","87468","87471","87474","87477","87478","87480","87481","87482","87484","87485","87487","87488","87490","87491","87493","87494","87496","87497","87499","87509","87527","87528","87529","87534","87535","87536","87538","87539","87541","87544","87545","87547","87549","87551","87552","87553","87554","87555","87561","87567","87568","87569","87571","87572","87573","87574","87575","87576","87577","87578","87584","87585","87586","87587","87588","87600","87609","87610","87611","87612","87616","87617","87618","87619","87620","87621","87622","87623","87625","87626","87629","87630","87631","87634","87637","87640","87642","87643","87645","87647","87648","87650","87651","87653","87654","87656","87657","87659","87660","87662","87663","87665","87666","87668","87669","87671","87672","87674","87675","87677","87679","87681","87682","87683","87684","87685","87686","87687","87688","87689","87695","87697","87700","87711","87712","87713","87714","87715","87719","87720","87721","87724","87725","87727","87730","87733","87734","87736","87737","87739","87740","87742","87743","87745","87746","87748","87749","87751","87752","87754","87755","87757","87758","87760","87761","87763","87764","87766","87767","87769","87770","87772","87773","87775","87776","87778","87779","87781","87782","87784","87785","87787","87789","88001","88002","88003","88004","88005","88006","88007","88008","88009","88010","88011","88012","88013","88014","88015","88025","88026","88038","88039","88040","88041","88045","88046","88048","88060","88061","88062","88063","88064","88069","88070","88071","88074","88079","88085","88090","88094","88095","88097","88099","88101","88102","88103","88104","88105","88106","88107","88108","88111","88113","88114","88115","88116","88128","88129","88131","88138","88140","88142","88145","88147","88149","88151","88152","88153","88154","88155","88161","88167","88168","88169","88171","88172","88173","88175","88176","88178","88179","88181","88182","88183","88184","88185","88186","88187","88188","88189","88190","88191","88192","88193","88194","88200","88201","88202","88203","88204","88206","88209","88210","88212","88213","88214","88216","88217","88219","88225","88226","88227","88228","88229","88230","88231","88237","88239","88248","88250","88251","88252","88255","88260","88263","88267","88268","88269","88271","88273","88276","88277","88279","88281","88284","88285","88287","88289","88291","88292","88293","88294","88296","88297","88299","88305","88306","88307","88308","88309","88315","88316","88317","88319","88321","88322","88323","88326","88330","88331","88332","88333","88334","88336","88339","88340","88341","88342","88343","88344","88348","88349","88350","88353","88354","88356","88361","88362","88364","88365","88367","88368","88370","88371","88373","88374","88376","88377","88379","88381","88382","88383","88384","88385","88386","88387","88388","88389","88391","88392","88393","88394","88395","88396","88397","88398","88399","88400","88404","88405","88406","88410","88411","88412","88416","88417","88418","88419","88422","88423","88424","88427","88430","88433","88436","88437","88441","88444","88445","88447","88448","88450","88451","88453","88454","88456","88457","88459","88471","88475","88477","88480","88481","88483","88484","88486","88487","88489","88491","88492","88493","88497","88498","88499","88508","88509","88512","88515","88516","88518","88521","88524","88525","88527","88529","88601","88602","88605","88617","88618","88619","88620","88621","88622","88623","88629","88630","88631","88633","88634","88636","88637","88639","88660","88662","88669","88670","88671","88672","88677","88678","88679","88682","88690","88693","88696","88697","88699","88701","88702","88703","88704","88709","88718","88719","89001","89002","89003","89004","89005","89006","89007","89008","89009","89010","89011","89012","89013","89014","89015","89016","89017","89018","89019","89020","89021","89022","89023","89024","89025","89026","89027","89028","89029","89030","89031","89032","89033","89059","89060","89061","89065","89068","89069","89070","89073","89075","89077","89079","89081","89085","89087","89090","89100","89121","89122","89123","89129","89130","89134","89143","89144","89145","89146","89150","89151","89152","89155","89156","89160","89161","89162","89165","89166","89168","89171","89173","89174","89176","89177","89179","89180","89182","89183","89185","89186","89188","89189","89191","89192","89194","89195","89197","89198","89201","89202","89203","89204","89205","89206","89207","89208","89209","89210","89211","89212","89213","89214","89215","89216","89229","89231","89233","89240","89241","89242","89243","89244","89250","89251","89252","89253","89254","89257","89258","89259","89260","89264","89265","89266","89269","89270","89272","89275","89276","89278","89279","89281","89284","89285","89287","89288","89290","89291","89293","89294","89296","89297","89299","89308","89309","89312","89325","89326","89327","89331","89332","89335","89336","89337","89340","89341","89343","89344","89346","89347","89349","89350","89352","89353","89355","89356","89358","89359","89361","89362","89364","89365","89367","89368","89401","89402","89407","89411","89412","89415","89420","89421","89423","89424","89426","89428","89429","89431","89434","89435","89437","89438","89440","89441","89443","89446","89447","89501","89502","89503","89504","89505","89506","89507","89508","89509","89516","89517","89518","89520","89522","89526","89527","89528","89529","89530","89531","89534","89537","89538","89539","89542","89543","89544","89547","89551","89552","89553","89555","89556","89558","89561","89564","89567","89568","89571","89572","89573","89574","89575","89580","89582","89584","89593","89594","89597","89601","89604","89605","89607","89608","89610","89611","89613","89614","89615","89616","89617","89619","90001","90002","90003","90004","90005","90006","90007","90008","90009","90010","90011","90012","90013","90014","90015","90016","90017","90018","90019","90020","90021","90022","90023","90024","90025","90026","90027","90041","90051","90113","90114","90115","90118","90119","90120","90121","90122","90123","90126","90127","90128","90129","90201","90202","90206","90207","90208","90209","90212","90213","90215","90216","90218","90219","90221","90222","90224","90225","90230","90238","90239","90241","90243","90244","90246","90247","90248","90249","90252","90253","90255","90257","90259","90260","90261","90262","90263","90268","90269","90270","90290","90291","90292","90293","90296","90297","90298","90299","90300","90301","90302","90303","90304","90305","90306","90307","90308","90309","90310","90311","90312","90313","90316","90317","90318","90319","90321","90323","90324","90325","90326","90327","90328","90329","90330","90331","90332","90333","90334","90335","90336","90337","90338","90339","90340","90341","90343","90344","90345","90346","90347","90349","90350","90351","90352","90353","90356","90357","90359","90360","90402","90403","90408","90409","90411","90419","90425","90427","90429","90431","90439","90441","90443","90449","90451","90453","90455","90459","90461","90469","90471","90473","90475","90478","90480","90482","90489","90491","90492","90493","90494","90495","90496","90497","90498","90499","90500","90505","90506","90507","90511","90513","90518","90519","90520","90522","90523","90524","90526","90527","90530","90531","90532","90533","90537","90538","90539","90542","90543","90544","90546","90547","90552","90553","90554","90556","90559","90560","90562","90571","90572","90574","90575","90576","90579","90580","90581","90584","90587","90588","90589","90592","90596","90597","90599","90600","90602","90607","90608","90610","90613","90614","90616","90617","90619","90701","90702","90703","90704","90705","90706","90707","90708","90709","90710","90711","90712","90713","90714","90715","90716","90717","90725","90726","90727","90728","90730","90742","90744","90751","90752","90753","90754","90758","90760","90762","90763","90765","90766","90768","91001","91002","91003","91004","91005","91006","91007","91008","91009","91010","91011","91012","91013","91014","91015","91016","91017","91018","91019","91020","91021","91022","91023","91024","91037","91038","91040","91048","91049","91050","91051","91052","91054","91056","91058","91060","91062","91063","91064","91065","91066","91071","91072","91074","91075","91077","91078","91080","91081","91083","91084","91085","91086","91088","91090","91091","91093","91094","91096","91097","91099","91101","91102","91103","91104","91105","91106","91107","91108","91109","91110","91111","91112","91121","91124","91125","91126","91139","91140","91141","91142","91143","91152","91154","91155","91156","91157","91161","91166","91167","91168","91171","91174","91177","91180","91181","91183","91184","91186","91187","91189","91191","91192","91193","91194","91195","91196","91200","91205","91207","91217","91218","91220","91224","91227","91230","91231","91233","91235","91236","91238","91239","91241","91242","91244","91245","91247","91249","91251","91252","91253","91254","91257","91270","91271","91275","91278","91279","91281","91282","91284","91286","91287","91289","91291","91292","91293","91294","91298","91299","91301","91311","91312","91315","91316","91317","91320","91321","91322","91325","91327","91328","91330","91332","91333","91334","91335","91336","91338","91339","91341","91344","91346","91347","91349","91350","91352","91353","91355","91356","91358","91359","91361","91362","91364","91365","91367","91369","91401","91402","91403","91404","91405","91406","91407","91408","91412","91413","91424","91425","91426","91427","91428","91429","91430","91438","91443","91444","91445","91448","91452","91456","91457","91459","91460","91462","91463","91465","91466","91468","91469","91471","91472","91474","91475","91477","91478","91480","91481","91483","91484","91486","91487","91489","91502","91503","91504","91505","91506","91507","91508","91509","91510","91511","91514","91518","91520","91522","91533","91534","91535","91536","91541","91542","91543","91544","91545","91550","91555","91560","91561","91562","91564","91567","91572","91575","91578","91580","91583","91586","91587","91589","91590","91592","91593","91595","91596","91598","91599","91601","91602","91604","91605","91607","91608","91610","91611","91613","91614","91616","91617","91619","91620","91622","91623","91625","91626","91628","91629","91631","91632","91634","91635","91637","91639","91709","91710","91717","91719","91720","91722","91723","91725","91726","91728","91729","91731","91732","91734","91735","91737","91738","91740","91741","91743","91744","91746","91747","91749","91751","91752","91753","91756","91757","91770","91771","91772","91773","91774","91775","91780","91781","91785","91786","91788","91790","91791","91792","91793","91795","91796","91798","91799","91801","91802","91804","91805","91807","91809","92200","92201","92202","92203","92204","92205","92206","92207","92208","92209","92210","92211","92212","92215","92216","92217","92218","92219","92220","92224","92225","92226","92227","92228","92229","92230","92231","92232","92237","92238","92240","92241","92242","92245","92246","92247","92249","92250","92253","92256","92257","92259","92260","92262","92263","92265","92266","92268","92269","92271","92272","92274","92275","92277","92278","92280","92281","92283","92284","92286","92287","92289","92301","92302","92303","92304","92305","92306","92307","92308","92313","92318","92331","92332","92334","92335","92336","92339","92342","92345","92348","92353","92355","92358","92359","92360","92361","92363","92364","92366","92367","92369","92400","92401","92402","92403","92404","92405","92406","92407","92408","92409","92410","92412","92413","92414","92415","92416","92417","92419","92421","92422","92427","92428","92431","92436","92439","92442","92443","92444","92445","92447","92449","92501","92502","92503","92507","92515","92516","92519","92521","92526","92527","92528","92529","92530","92533","92534","92536","92539","92540","92542","92543","92545","92546","92548","92549","92551","92552","92554","92555","92557","92559","92601","92602","92603","92604","92605","92606","92607","92608","92609","92610","92611","92612","92613","92614","92615","92616","92617","92618","92619","92620","92621","92623","92624","92625","92626","92627","92628","92629","92630","92631","92632","92633","92637","92640","92642","92643","92644","92647","92648","92655","92656","92657","92660","92661","92662","92665","92670","92671","92672","92673","92676","92677","92678","92681","92682","92683","92685","92686","92687","92690","92691","92693","92694","92696","92697","92699","92700","92702","92703","92705","92706","92708","92709","92711","92712","92714","92715","92717","92718","92720","92721","92723","92724","92725","92726","92727","92728","92729","93001","93002","93003","93004","93005","93006","93007","93008","93009","93010","93012","93013","93014","93015","93016","93017","93018","93019","93023","93024","93025","93026","93027","93030","93031","93032","93033","93034","93035","93036","93037","93038","93039","93040","93041","93042","93043","93045","93047","93049","93051","93053","93055","93057","93059","93060","93061","93062","93063","93065","93066","93072","93073","93074","93075","93077","93078","93080","93081","93083","93084","93086","93087","93089","93090","93092","93093","93095","93096","93098","93099","93100","93101","93102","93104","93105","93107","93109","93122","93123","93124","93128","93129","93130","93133","93134","93135","93138","93139","93142","93143","93144","93145","93146","93149","93152","93155","93156","93158","93161","93162","93164","93167","93170","93173","93176","93177","93179","93180","93182","93183","93185","93186","93188","93189","93191","93192","93194","93195","93197","93199","93308","93309","93320","93321","93322","93326","93333","93336","93339","93342","93343","93345","93346","93348","93349","93351","93352","93354","93356","93358","93359","93401","93402","93403","93404","93405","93408","93411","93413","93426","93437","93438","93439","93440","93444","93445","93446","93449","93453","93455","93458","93459","93460","93462","93464","93466","93468","93470","93471","93473","93474","93476","93477","93479","93480","93482","93483","93485","93486","93488","93489","93491","93492","93494","93495","93497","93499","94001","94002","94003","94004","94005","94006","94007","94008","94009","94010","94011","94012","94013","94014","94015","94016","94020","94021","94022","94028","94030","94031","94032","94034","94036","94051","94052","94053","94054","94055","94060","94061","94062","94065","94066","94067","94068","94072","94073","94074","94075","94078","94079","94081","94082","94083","94086","94089","94090","94091","94094","94099","94100","94104","94105","94107","94108","94110","94113","94114","94116","94118","94119","94121","94124","94127","94128","94130","94133","94134","94136","94137","94139","94140","94142","94143","94145","94146","94148","94149","94151","94152","94154","94157","94158","94160","94161","94163","94164","94166","94167","94169","94201","94202","94203","94204","94209","94220","94221","94222","94223","94224","94227","94228","94229","94230","94231","94232","94233","94234","94235","94239","94240","94244","94245","94246","94249","94250","94252","94253","94255","94256","94258","94259","94261","94262","94264","94265","94267","94269","94300","94301","94302","94303","94304","94305","94306","94307","94308","94310","94312","94313","94315","94327","94328","94330","94333","94336","94339","94342","94344","94345","94347","94348","94350","94351","94353","94354","94356","94357","94359","94360","94362","94363","94365","94366","94368","94369","94371","94372","94374","94375","94377","94379","94401","94402","94403","94405","94417","94419","94424","94428","94431","94436","94437","94439","94441","94442","94443","94447","94451","94452","94453","94454","94455","94456","94457","94458","94459","94460","94466","94469","94470","94471","94472","94474","94475","94476","94477","94481","94482","94483","94486","94487","94488","94491","94492","94493","94496","94501","94505","94508","94509","94510","94513","94514","94515","94518","94522","94523","94526","94527","94529","94530","94532","94533","94535","94536","94538","94539","94541","94542","94544","94545","94547","94548","94550","94551","94553","94554","94556","94557","94559","94560","94562","94563","94566","94568","94569","94571","94572","94574","94575","94577","94579","95001","95002","95003","95004","95005","95006","95007","95010","95011","95012","95013","95014","95015","95016","95021","95025","95026","95027","95028","95030","95032","95085","95086","95087","95088","95089","95090","95091","95095","95098","95100","95101","95102","95103","95104","95105","95111","95112","95113","95114","95119","95120","95121","95122","95126","95131","95138","95145","95146","95147","95148","95150","95152","95153","95154","95155","95156","95157","95158","95159","95160","95163","95164","95165","95168","95169","95170","95173","95174","95176","95179","95180","95182","95183","95185","95186","95188","95189","95191","95192","95194","95195","95197","95199","95201","95202","95203","95204","95205","95212","95213","95222","95223","95224","95225","95226","95233","95234","95236","95237","95239","95301","95302","95303","95304","95305","95306","95307","95308","95309","95310","95311","95312","95319","95326","95334","95336","95337","95339","95342","95343","95346","95347","95349","95350","95352","95353","95355","95356","95358","95359","95361","95362","95364","95365","95367","95369","95400","95401","95402","95403","95404","95405","95406","95407","95408","95409","95410","95411","95412","95413","95420","95421","95422","95424","95425","95427","95428","95434","95435","95440","95444","95445","95447","95448","95450","95451","95452","95455","95456","95457","95458","95460","95461","95463","95464","95466","95467","95469","95473","95474","95475","95478","95482","95483","95485","95488","95490","95491","95493","95494","95496","95497","95499","95500","95502","95503","95505","95506","95508","95509","95511","95512","95514","95515","95517","95519","95601","95602","95603","95604","95605","95606","95614","95615","95620","95621","95622","95623","95624","95631","95632","95633","95634","95635","95636","95637","95643","95644","95645","95646","95647","95652","95659","95660","95661","95662","95666","95671","95672","95673","95674","95676","95677","95679","95680","95682","95683","95685","95686","95688","95689","95691","95692","95694","95695","95697","95698","95700","95701","95703","95704","95706","95707","95709","96001","96002","96003","96004","96005","96006","96007","96008","96009","96010","96011","96012","96013","96014","96015","96016","96017","96018","96019","96020","96029","96030","96031","96033","96034","96035","96036","96037","96038","96039","96040","96044","96045","96047","96049","96050","96052","96053","96054","96055","96056","96057","96058","96060","96061","96063","96065","96066","96070","96071","96072","96073","96074","96075","96076","96077","96078","96079","96080","96081","96082","96103","96104","96106","96110","96111","96112","96113","96114","96115","96117","96118","96120","96121","96123","96126","96127","96129","96130","96132","96135","96136","96138","96139","96140","96142","96145","96146","96148","96149","96151","96152","96154","96155","96157","96158","96160","96161","96163","96164","96166","96167","96169","96170","96172","96173","96175","96176","96178","96179","96181","96182","96184","96185","96187","96188","96190","96191","96193","96194","96196","96197","96198","96199","96200","96201","96202","96203","96204","96205","96206","96207","96210","96212","96213","96215","96219","96220","96221","96222","96223","96224","96225","96226","96227","96231","96232","96233","96234","96237","96238","96239","96242","96243","96244","96247","96248","96250","96251","96253","96257","96258","96260","96261","96262","96264","96268","96269","96271","96272","96274","96275","96277","96279","96312","96317","96324","96325","96328","96329","96330","96332","96333","96334","96337","96338","96339","96342","96343","96344","96346","96347","96349","96352","96353","96355","96356","96358","96361","96362","96364","96365","96367","96369","96401","96402","96403","96404","96405","96406","96407","96408","96409","96410","96411","96412","96413","96414","96415","96416","96417","96418","96419","96420","96421","96422","96433","96434","96435","96436","96437","96438","96439","96440","96441","96442","96443","96444","96445","96446","96447","96448","96449","96450","96456","96457","96458","96459","96460","96465","96472","96473","96474","96475","96476","96477","96479","96480","96482","96483","96484","96485","96486","96487","96489","96501","96502","96503","96504","96505","96506","96507","96508","96515","96523","96524","96528","97001","97002","97003","97004","97005","97006","97007","97008","97009","97010","97011","97012","97013","97014","97015","97016","97017","97018","97024","97025","97028","97029","97030","97031","97032","97033","97034","97035","97040","97041","97042","97044","97045","97054","97055","97056","97057","97058","97059","97060","97061","97062","97063","97064","97066","97067","97070","97072","97074","97076","97078","97080","97082","97084","97090","97091","97092","97093","97094","97095","97099","97100","97101","97103","97195","97196","97197","97198","97199","97200","97201","97204","97205","97206","97209","97215","97218","97222","97225","97226","97227","97228","97230","97232","97234","97236","97237","97239","97241","97243","97244","97246","97247","97249","97250","97252","97253","97255","97256","97258","97259","97261","97262","97264","97265","97267","97268","97270","97271","97273","97274","97276","97277","97279","97280","97282","97283","97285","97286","97288","97289","97291","97292","97294","97295","97297","97299","97301","97302","97303","97304","97305","97306","97307","97308","97318","97320","97326","97327","97328","97332","97334","97337","97338","97340","97342","97343","97344","97346","97348","97350","97353","97355","97357","97359","97401","97402","97403","97404","97405","97408","97409","97410","97411","97412","97418","97419","97420","97421","97422","97424","97428","97429","97430","97431","97432","97433","97437","97438","97440","97441","97442","97443","97447","97448","97450","97451","97453","97456","97457","97458","97461","97462","97464","97465","97466","97469","97470","97471","97472","97473","97475","97476","97478","97483","97484","97486","97488","97490","97491","97493","97494","97496","97497","97499","97500","97502","97503","97505","97506","97508","97509","97511","97513","97514","97516","97517","97519","97520","97521","97522","97523","97525","97526","97528","97529","97531","97532","97534","97535","97537","97539","97601","97602","97603","97604","97605","97606","97607","97615","97616","97618","97627","97628","97631","97633","97634","97635","97638","97640","97641","97642","97645","97647","97648","97650","97653","97654","97656","97657","97659","97661","97662","97663","97664","97665","97666","97667","97668","97669","97670","97671","97672","97673","97674","97685","97688","97697","97698","97699","97702","97703","97705","97706","97708","97709","97711","97714","97715","97717","97718","97720","97723","97724","97725","97727","97729","97731","97732","97733","97737","97747","97748","97749","97753","97762","97763","97764","97765","97766","97769","97772","97773","97775","97776","97778","97779","97780","97782","97783","97785","97786","97788","97789","97791","97792","97794","97795","97797","97798","97799","97801","97802","97803","97804","97805","97806","97813","97814","97816","97820","97821","97822","97823","97828","97829","97830","97833","97834","97836","97837","97839","97840","97842","97843","97845","97846","97848","97849","97851","97852","97854","97855","97857","97859","97861","97862","97863","97864","97865","97866","97867","97877","97888","97889","97892","97896","97900","97901","97903","97904","97906","97907","97909","97911","97912","97913","97922","97931","97932","97933","97934","97935","97941","97944","97947","97950","97953","97956","97957","97959","97961","97962","97963","97964","97965","97966","97967","97968","97980","97984","97985","97990","97991","97993","97994","97996","97999","98490","98491","98496","98497","98500","98501","98502","98503","98504","98506","98507","98509","98516","98517","98518","98523","98527","98528","98529","98530","98536","98537","98544","98547","98553","98556","98557","98558","98559","98561","98562","98563","98564","98565","98574","98587","98590","98591","98593","98596","98597","98601","98602","98603","98604","98605","98606","98607","98610","98617","98628","98630","98631","98632","98634","98639","98641","98642","98643","98646","98660","98663","98664","98666","98667","98669","98673","98681","98682","98683","98684","98685","98686","98693","98694","98701","98706","98716","98724","98743","98744","98746","99027","99028","99029","99030","99031","99032","99033","99034","99048","99049","99050","99051","99052","99060","99061","99062","99063","99064","99065","99066","99067","99068","99069","99070","99071","99072","99073","99074","99075","99076","99077","99078","99079","99080","99081","99084","99085","99086","99087","99089","99090","99091","99092","99094","99095","99096","99097","99098","99099","99100","99102","99104","99105","99106","99107","99110","99111","99112","99113","99114","99115","99116","99117","99189","99192","99195","99198","99200","99301","99302","99303","99304","99310","99324","99326","99330","99331","99334","99338","99401","99402","99403","99404","99405","99406","99407","99408","99409","99418","99420","99421","99423","99425","99427","99428","99434","99437","99438","99439","99441","99443","99444","99448","99501","99502","99503","99510","99518","99601","99602","99610","99623","99625","99628","99631","99634","99636","99638","99701","99702","99706","99707","99713","99718","99721","99722","99723","99724","99725","99726","99727","99729","99734","99735","99738","99752","99755","99759","99765","99768","99801","99802","99803","99804","99805","99806","99807","99815","99817","99819","99820","99826","99830","99831","99834","99837","99842","99846","99847","99848","99851","99852","99853","99854","99855","99856","99857","99860","99867","99869","99874","99875","99877","99878","99879","99880","99885","99886","99887","99891","99892","99893","99894","99897","99941","99942","99946","99947","99954","99955","99958","99961","99962","99963","99964","99965","99966","99974","99976","99986","99988","99991","99994","99996","99998"],"ort":["Aach","Aachen","Aalen","Aarbergen","Aasbüttel","Abenberg","Abenberger Wald","Abensberg","Abentheuer","Absberg","Abstatt","Abtsbessingen","Abtsgmünd","Abtsteinach","Abtswind","Abtweiler","Achberg","Achern","Achim","Achslach","Achstetten","Acht","Achtelsbach","Achterwehr","Achtrup","Adelberg","Adelebsen","Adelheidsdorf","Adelmannsfelden","Adelschlag","Adelsdorf","Adelsheim","Adelshofen","Adelsried","Adelzhausen","Adenau","Adenbach","Adenbüttel","Adendorf","Adlkofen","Admannshagen-Bargeshagen","Adorf/Vogtl.","Aebtissinwisch","Aerzen","Affalterbach","Affing","Affinghausen","Affler","Agathenburg","Agethorst","Aglasterhausen","Aham","Ahaus","Ahausen","Ahlbeck","Ahlden (Aller)","Ahlefeld-Bistensee","Ahlen","Ahlerstedt","Ahlsdorf","Ahlstädt","Ahnatal","Ahneby","Ahnsbeck","Ahnsen","Aholfing","Aholming","Ahorn","Ahorntal","Ahrbrück","Ahrensbök","Ahrensburg","Ahrensfelde","Ahrenshagen-Daskow","Ahrenshöft","Ahrenshoop","Ahrenviöl","Ahrenviölfeld","Aicha vorm Wald","Aichach","Aichelberg","Aichen","Aichhalden","Aichstetten","Aichtal","Aichwald","Aidenbach","Aidhausen","Aidlingen","Aiglsbach","Ailertchen","Aindling","Ainring","Aislingen","Aiterhofen","Aitern","Aitrach","Aitrang","Aken (Elbe)","Aland","Albaching","Albbruck","Albersdorf","Albershausen","Albersweiler","Albertshofen","Albessen","Albig","Albisheim (Pfrimm)","Albsfelde","Albstadt","Aldenhoven","Aldersbach","Aldingen","Alerheim","Alesheim","Aletshausen","Alf","Alfdorf","Alfeld","Alfeld (Leine)","Alfhausen","Alflen","Alfstedt","Alfter","Algermissen","Alheim","Alken","Alkersleben","Alkersum","Allenbach","Allendorf","Allendorf (Eder)","Allendorf (Lumda)","Allenfeld","Allensbach","Allersberg","Allershausen","Alleshausen","Alling","Allmannshofen","Allmannsweiler","Allmendingen","Allmersbach im Tal","Allstedt","Almdorf","Almersbach","Alpen","Alpenrod","Alperstedt","Alpirsbach","Alsbach","Alsbach-Hähnlein","Alsdorf","Alsenz","Alsfeld","Alsheim","Alsleben (Saale)","Alt Bennebek","Alt Bukow","Alt Duvenstedt","Alt Krenzlin","Alt Meteln","Alt Schwerin","Alt Sührkow","Alt Tellin","Alt Tucheband","Alt Zachun","Alt Zauche-Wußwerk/Stara Niwa-Wózwjerch","Alt-Mölln","Altbach","Altdöbern","Altdorf","Altdorf b.Nürnberg","Altefähr","Alteglofsheim","Altena","Altenahr","Altenbamberg","Altenbeken","Altenberg","Altenberga","Altenberge","Altenbeuthen","Altenbuch","Altenburg","Altendiez","Altendorf","Altenglan","Altenhagen","Altenhausen","Altenhof","Altenholz","Altenkirchen","Altenkirchen (Westerwald)","Altenkrempe","Altenkunstadt","Altenmarkt a.d.Alz","Altenmedingen","Altenmoor","Altenmünster","Altenpleen","Altenriet","Altenstadt","Altenstadt a.d.Waldnaab","Altensteig","Altenthann","Altentreptow","Alterkülz","Altertheim","Altfraunhofen","Althegnenberg","Altheim","Altheim (Alb)","Althengstett","Althornbach","Althütte","Althüttendorf","Altkalen","Altlandsberg","Altlay","Altleiningen","Altlußheim","Altmannstein","Altmärkische Höhe","Altmärkische Wische","Altmittweida","Altomünster","Altötting","Altrich","Altrip","Altscheid","Altshausen","Altstrimmig","Altusried","Altwarp","Altweidelbach","Altwigshagen","Alveslohe","Alzenau","Alzey","Am Ettersberg","Am Großen Bruch","Am Großen Rhode","Am Mellensee","Am Ohmberg","Am Salzhaff","Amberg","Amelinghausen","Amerang","Amerdingen","Ammeldingen an der Our","Ammeldingen bei Neuerburg","Ammerbuch","Ammerndorf","Ammersbek","Ammersee","Ammerthal","Amöneburg","Amorbach","Ampfing","Amstetten","Amt Creuzburg","Amt Neuhaus","Amt Wachsenburg","Amtsberg","Amtzell","An der Poststraße","An der Schmücke","Andechs","Anderlingen","Andernach","Andervenne","Andisleben","Angelbachtal","Angelburg","Anger","Angermünde","Angern","Anhausen","Ankershagen","Anklam","Ankum","Annaberg-Buchholz","Annaburg","Annathaler Wald","Annweiler am Trifels","Anröchte","Ansbach","Anschau","Antdorf","Antrifttal","Antweiler","Anzing","Anzinger Forst","Apelern","Apen","Apenburg-Winterfeld","Apensen","Apfeldorf","Apfeltrach","Apolda","Appel","Appen","Appenheim","Appenweier","Arbach","Arberg","Aremberg","Arendsee (Altmark)","Arenrath","Arenshausen","Aresing","Arft","Argenbühl","Argenschwang","Argenthal","Arholzen","Arkebek","Arlewatt","Armsheim","Armstedt","Armstorf","Arnbruck","Arneburg","Arnis","Arnsberg","Arnschwang","Arnsdorf","Arnshöfen","Arnstadt","Arnstein","Arnstorf","Arpsdorf","Arrach","Artern","Artlenburg","Arzbach","Arzberg","Arzfeld","Asbach","Asbach-Bäumenheim","Asbach-Sickenberg","Ascha","Aschaffenburg","Aschau a.Inn","Aschau i.Chiemgau","Aschbach","Ascheberg","Ascheberg (Holstein)","Ascheffel","Aschersleben","Aschheim","Asendorf","Aspach","Asperg","Aspisheim","Assamstadt","Asselfingen","Aßlar","Aßling","Astert","Attendorn","Attenhausen","Attenhofen","Attenkirchen","Attenweiler","Atting","Atzelgift","Au","Au am Rhein","Au i.d.Hallertau","Aub","Aubstadt","Auderath","Aue-Bad Schlema","Auel","Auen","Auengrund","Auenwald","Auerbach","Auerbach i.d.OPf.","Auerbach/Vogtl.","Auetal","Aufhausen","Aufseß","Auggen","Augsburg","Augustdorf","Augustusburg","Auhagen","Auhausen","Aukrug","Aulendorf","Aull","Auma-Weidatal","Aumühle","Aura a.d.Saale","Aura i.Sinngrund","Aurach","Aurachtal","Aurich","Ausacker","Ausleben","Außernzell","Auufer","Auw an der Kyll","Auw bei Prüm","Auwald","Aventoft","Averlak","Axstedt","Aying","Ayl","Aystetten","Baabe","Baar","Baar (Schwaben)","Baar-Ebenhausen","Babenhausen","Babensham","Bach a.d.Donau","Bacharach","Bachenberg","Bachhagel","Bächingen a.d.Brenz","Backnang","Bad Abbach","Bad Aibling","Bad Alexandersbad","Bad Arolsen","Bad Bayersoien","Bad Bellingen","Bad Belzig","Bad Bentheim","Bad Bergzabern","Bad Berka","Bad Berleburg","Bad Berneck i.Fichtelgebirge","Bad Bertrich","Bad Bevensen","Bad Bibra","Bad Birnbach","Bad Blankenburg","Bad Bocklet","Bad Bodenteich","Bad Boll","Bad Brambach","Bad Bramstedt","Bad Breisig","Bad Brückenau","Bad Buchau","Bad Camberg","Bad Ditzenbach","Bad Doberan","Bad Driburg","Bad Düben","Bad Dürkheim","Bad Dürrenberg","Bad Dürrheim","Bad Eilsen","Bad Elster","Bad Ems","Bad Emstal","Bad Endbach","Bad Endorf","Bad Essen","Bad Fallingbostel","Bad Feilnbach","Bad Frankenhausen/Kyffhäuser","Bad Freienwalde (Oder)","Bad Friedrichshall","Bad Füssing","Bad Gandersheim","Bad Gottleuba-Berggießhübel","Bad Griesbach i.Rottal","Bad Grönenbach","Bad Grund (Harz)","Bad Harzburg","Bad Heilbrunn","Bad Herrenalb","Bad Hersfeld","Bad Hindelang","Bad Homburg v. d. Höhe","Bad Honnef","Bad Hönningen","Bad Iburg","Bad Karlshafen","Bad Kissingen","Bad Kleinen","Bad Klosterlausnitz","Bad Kohlgrub","Bad König","Bad Königshofen i.Grabfeld","Bad Köstritz","Bad Kötzting","Bad Kreuznach","Bad Krozingen","Bad Laasphe","Bad Laer","Bad Langensalza","Bad Lauchstädt","Bad Lausick","Bad Lauterberg im Harz","Bad Liebenstein","Bad Liebenwerda","Bad Liebenzell","Bad Lippspringe","Bad Lobenstein","Bad Marienberg (Westerwald)","Bad Mergentheim","Bad Münder am Deister","Bad Münstereifel","Bad Muskau / Mužakow","Bad Nauheim","Bad Nenndorf","Bad Neualbenreuth","Bad Neuenahr-Ahrweiler","Bad Neustadt a.d.Saale","Bad Oeynhausen","Bad Oldesloe","Bad Orb","Bad Peterstal-Griesbach","Bad Pyrmont","Bad Rappenau","Bad Reichenhall","Bad Rippoldsau-Schapbach","Bad Rodach","Bad Rothenfelde","Bad Saarow","Bad Sachsa","Bad Säckingen","Bad Salzdetfurth","Bad Salzschlirf","Bad Salzuflen","Bad Salzungen","Bad Sassendorf","Bad Saulgau","Bad Schandau","Bad Schmiedeberg","Bad Schönborn","Bad Schussenried","Bad Schwalbach","Bad Schwartau","Bad Segeberg","Bad Sobernheim","Bad Soden am Taunus","Bad Soden-Salmünster","Bad Sooden-Allendorf","Bad Staffelstein","Bad Steben","Bad Sulza","Bad Sülze","Bad Tabarz","Bad Teinach-Zavelstein","Bad Tennstedt","Bad Tölz","Bad Überkingen","Bad Urach","Bad Vilbel","Bad Waldsee","Bad Wiessee","Bad Wildbad","Bad Wildungen","Bad Wilsnack","Bad Wimpfen","Bad Windsheim","Bad Wörishofen","Bad Wünnenberg","Bad Wurzach","Bad Zwesten","Bad Zwischenahn","Badbergen","Baddeckenstedt","Badem","Baden-Baden","Badendorf","Badenhard","Badenheim","Badenweiler","Baesweiler","Bahlingen am Kaiserstuhl","Bahrdorf","Bahrenborstel","Bahrenfleth","Bahrenhof","Bahretal","Baienfurt","Baierbach","Baierbrunn","Baiern","Baiersbronn","Baiersdorf","Baindt","Baisweil","Bäk","Bakum","Bälau","Balderschwang","Baldringen","Balduinstein","Balesfeld","Balge","Balgheim","Balgstädt","Balingen","Balje","Ballendorf","Ballenstedt","Ballhausen","Ballrechten-Dottingen","Ballstedt","Balow","Baltmannsweiler","Baltrum","Balve","Balzhausen","Balzheim","Bamberg","Bammental","Bandelin","Bandenitz","Bann","Bannberscheid","Bannewitz","Banzkow","Barbelroth","Barbing","Barby","Barchfeld-Immelborn","Bardowick","Bärenbach","Barenburg","Barendorf","Bärenstein","Bärenthal","Bargenstedt","Bargfeld-Stegen","Bargischow","Bargstall","Bargstedt","Bargteheide","Bargum","Bark","Barkelsby","Barkenholm","Barkhagen","Barleben","Barlt","Barmissen","Barmstedt","Bärnau","Barnekow","Barnin","Barnitz","Barnstädt","Barnstedt","Barnstorf-Warle","Barnstorf","Barntrup","Barßel","Barsbek","Barsbüttel","Barsinghausen","Bartenshagen-Parkentin","Barth","Bartholomä","Bartow","Barum","Baruth/Mark","Barver","Barwedel","Barweiler","Bärweiler","Basberg","Basdahl","Basedow","Bassenheim","Bassum","Bastheim","Basthorst","Bastorf","Battenberg (Eder)","Battenberg (Pfalz)","Battweiler","Baudenbach","Bauler","Baumgarten","Baumholder","Baunach","Baunatal","Bausendorf","Baustert","Bautzen / Budyšin","Bawinkel","Bayerbach","Bayerbach b.Ergoldsbach","Bayerfeld-Steckweiler","Bayerisch Eisenstein","Bayerisch Gmain","Bayreuth","Bayrischzell","Bebensee","Bebra","Becheln","Bechenheim","Becherbach","Becherbach bei Kirn","Bechhofen","Bechstedt","Bechtheim","Bechtolsheim","Bechtsrieth","Beckdorf","Beckedorf","Beckeln","Beckingen","Beckum","Bedburg-Hau","Bedburg","Bedesbach","Beedenbostel","Beelen","Beelitz","Beendorf","Beeskow","Beesten","Beetzendorf","Beetzsee","Beetzseeheide","Beggerow","Behlendorf","Behren-Lübchin","Behrendorf","Behrenhoff","Behrensdorf (Ostsee)","Behringersdorfer Forst","Beidenfleth","Beiersdorf","Beiersdorf-Freudenberg","Beierstedt","Beilingen","Beilngries","Beilrode","Beilstein","Beimerstetten","Beindersheim","Beinerstadt","Beinhausen","Bekdorf","Bekmünde","Bekond","Belau","Beldorf","Belg","Belgern-Schildau","Belgershain","Belgweiler","Bell","Bell (Hunsrück)","Bellenberg","Bellheim","Bellingen","Bellstedt","Belm","Belrieth","Belsch","Beltheim","Belum","Bempflingen","Bendestorf","Bendfeld","Bendorf","Benediktbeuern","Bengel","Bengerstorf","Benitz","Benndorf","Bennewitz","Bennhausen","Benningen","Benningen am Neckar","Bensdorf","Bensheim","Bentwisch","Bentzin","Benz","Benzweiler","Beratzhausen","Berching","Berchtesgaden","Bereborn","Berenbach","Berg","Berg (Pfalz)","Berg b.Neumarkt i.d.OPf.","Berg im Gau","Berga","Berga/Elster","Bergatreute","Berge","Bergen","Bergen an der Dumme","Bergen auf Rügen","Bergenhausen","Bergenhusen","Bergewöhrden","Bergfeld","Berghaupten","Berghausen","Bergheim","Bergholz","Berghülen","Bergisch Gladbach","Bergkamen","Bergkirchen","Berglangenbach","Berglen","Berglern","Berglicht","Bergneustadt","Bergrheinfeld","Bergtheim","Bergweiler","Beringstedt","Berka v. d. Hainich","Berkatal","Berkenbrück","Berkenthin","Berkheim","Berkoth","Berlin","Berlingen","Berlingerode","Bermatingen","Bermel","Bermersheim","Bermersheim vor der Höhe","Bernau a.Chiemsee","Bernau bei Berlin","Bernau im Schwarzwald","Bernbeuren","Bernburg (Saale)","Berndorf","Berndroth","Berne","Berngau","Bernhardswald","Bernitt","Bernkastel-Kues","Bernried","Bernried am Starnberger See","Bernsdorf","Bernstadt","Bernstadt a. d. Eigen","Bernstorf","Berod bei Hachenburg","Berod bei Wallmerod","Berscheid","Berschweiler bei Baumholder","Berschweiler bei Kirn","Bersenbrück","Bersteland","Bertsdorf-Hörnitz","Berumbur","Berzhahn","Berzhausen","Bescheid","Beschendorf","Besdorf","Beselich","Besenthal","Beseritz","Besigheim","Besitz","Bessenbach","Bestensee","Bestwig","Bethenhausen","Betteldorf","Bettendorf","Bettenfeld","Bettingen","Betzdorf","Betzendorf","Betzenstein","Betzenweiler","Betzigau","Beulich","Beuren","Beuren (Hochwald)","Beuron","Beutelsbach","Bevern","Beverstedt","Beverungen","Bexbach","Biberach","Biberach an der Riß","Biberbach","Bibertal","Biblis","Bibow","Bibra","Biburg","Bichl","Bickenbach","Bickendorf","Bidingen","Biebelnheim","Biebelried","Biebelsheim","Bieberehren","Biebergemünd","Biebern","Biebertal","Biebesheim am Rhein","Biebrich","Biedenkopf","Biederbach","Biederitz","Biedershausen","Biedesheim","Bielefeld","Biendorf","Bienenbüttel","Bienstädt","Biersdorf am See","Biesdorf","Biesenthal","Biessenhofen","Bietigheim","Bietigheim-Bissingen","Bilkheim","Billerbeck","Billigheim","Billigheim-Ingenheim","Bilsen","Bilshausen","Bimöhlen","Binau","Bindlach","Bingen","Bingen am Rhein","Binnen","Binningen","Binsfeld","Binswangen","Binz","Binzen","Bippen","Birenbach","Birgel","Birgland","Birkach","Birken-Honigsessen","Birkenau","Birkenbeul","Birkenfeld","Birkenfelde","Birkenheide","Birkenhördt","Birkenwerder","Birkheim","Birkweiler","Birlenbach","Birnbach","Birnbaum","Birresborn","Birstein","Birtlingen","Birx","Bischberg","Bischbrunn","Bischheim","Bischoffen","Bischofrod","Bischofroda","Bischofsgrün","Bischofsgrüner Forst","Bischofsheim","Bischofsheim i.d.Rhön","Bischofsmais","Bischofswerda","Bischofswiesen","Bischweier","Bisingen","Bismark (Altmark)","Bispingen","Bissee","Bissendorf","Bissersheim","Bissingen an der Teck","Bissingen","Bisterschied","Bitburg","Bitterfeld-Wolfen","Bitz","Bitzen","Blaibach","Blaichach","Blankenbach","Blankenberg","Blankenburg","Blankenburg (Harz)","Blankenfelde-Mahlow","Blankenhagen","Blankenhain","Blankenheim","Blankenhof","Blankenrath","Blankensee","Blaubach","Blaubeuren","Blaufelden","Blaustein","Bleckede","Bleckhausen","Bleialf","Bleicherode","Blekendorf","Blender","Blesewitz","Bleyen-Genschmar","Bliedersdorf","Bliesdorf","Blieskastel","Bliestorf","Blievenstorf","Blindheim","Blomberg","Blomesche Wildnis","Blowatz","Blumberg","Blumenholz","Blumenthal","Blunk","Bobeck","Bobenheim am Berg","Bobenheim-Roxheim","Bobenthal","Böbing","Böbingen","Böbingen an der Rems","Bobingen","Bobitz","Böblingen","Böbrach","Bobritzsch-Hilbersdorf","Bobzin","Böchingen","Bocholt","Bochum","Bocka","Bockau","Bockenau","Bockenem","Bockenheim an der Weinstraße","Bockhorn","Bockhorst","Bodelshausen","Bodelwitz","Boden","Bodenbach","Bodenfelde","Bodenheim","Bodenkirchen","Bodenmais","Bodenrode-Westhausen","Bodensee","Bodenwerder","Bodenwöhr","Bodman-Ludwigshafen","Bodnegg","Bodolz","Böel","Boffzen","Bogel","Bogen","Böhen","Böhl-Iggelheim","Böhlen","Böhme","Böhmenkirch","Böhmfeld","Bohmstedt","Bohmte","Böhnhusen","Boiensdorf","Boitze","Boitzenburger Land","Boizenburg/ Elbe","Bokel","Bokelrehm","Bokensdorf","Bokholt-Hanredder","Bokhorst","Böklund","Boksee","Bolanden","Boldekow","Böllen","Bollenbach","Böllenborn","Bollendorf","Bollewick","Bollingstedt","Bollschweil","Bölsberg","Bolsterlang","Boltenhagen","Boms","Bondelum","Bondorf","Bönebüttel","Bonefeld","Bönen","Bonerath","Bongard","Bonn","Bonndorf im Schwarzwald","Bönnigheim","Bönningstedt","Bonstetten","Boock","Boos","Boostedt","Bopfingen","Boppard","Borchen","Börde-Hakel","Bördeaue","Bördeland","Bordelum","Bordesholm","Boren","Börfink","Borgdorf-Seedorf","Borgentreich","Börger","Börgerende-Rethwisch","Borgholzhausen","Borgstedt","Borgsum","Borgwedel","Borken (Hessen)","Borken","Borkheide","Borkow","Borkum","Borkwalde","Borler","Börm","Born a. Darß","Borna","Borne","Bornhagen","Bornheim","Bornholt","Bornhöved","Bornich","Börnichen/Erzgeb.","Börnsen","Bornstedt","Borod","Borrentin","Börrstadt","Börßum","Börsborn","Borsdorf","Borsfleth","Börslingen","Borstel","Borstel-Hohenraden","Borstorf","Börtlingen","Borxleben","Bosau","Bosbüll","Bösdorf","Bösel","Bosenbach","Bösenbrunn","Bösingen","Bösleben-Wüllersleben","Bötersen","Bothel","Bothkamp","Bottenbach","Böttingen","Bottrop","Bötzingen","Bous","Bovenau","Bovenden","Boxberg","Boxberg/O.L. / Hamor","Böxlund","Braak","Brachbach","Brachtendorf","Brachttal","Brackel","Brackenheim","Braderup","Brahlstorf","Brahmenau","Brake (Unterweser)","Brakel","Brammer","Bramsche","Bramstedtlund","Brand","Brand-Erbisdorf","Brande-Hörnerkirchen","Brandenburg an der Havel","Brandis","Brandscheid","Brannenburg","Braubach","Brauneberg","Braunfels","Braunichswalde","Braunlage","Bräunlingen","Braunsbach","Braunsbedra","Braunschweig","Braunshorn","Braunweiler","Brauweiler","Brechen","Brecht","Breckerfeld","Breddenberg","Breddin","Breddorf","Bredenbek","Bredenfelde","Bredstedt","Breege","Breese","Breesen","Breest","Brehme","Breidenbach","Breiholz","Breisach am Rhein","Breit","Breitbrunn","Breitbrunn a.Chiemsee","Breitenau","Breitenbach","Breitenbach a. Herzberg","Breitenberg","Breitenbrunn","Breitenbrunn/Erzgeb.","Breitenburg","Breitenfelde","Breitengüßbach","Breitengüßbacher Forst","Breitenheim","Breitenthal","Breitenworbis","Breitingen","Breitnau","Breitscheid","Breitscheidt","Breitungen/Werra","Brekendorf","Breklum","Bremberg","Bremen","Bremerhaven","Bremervörde","Bremm","Bremsnitz","Brenk","Brennberg","Brensbach","Brenz","Bresegard bei Eldena","Bresegard bei Picher","Brest","Bretten","Bretthausen","Bretzenheim","Bretzfeld","Breuberg","Breuna","Breunigweiler","Brevörde","Brey","Breydin","Brickeln","Briedel","Brieden","Briedern","Brieselang","Briesen (Mark)","Briesen/Brjazyna","Brieskow-Finkenheerd","Brietlingen","Brietzig","Brigachtal","Briggow","Brilon","Brimingen","Brinjahe","Brinkum","Britz","Bröbberow","Brockel","Bröckel","Brockscheid","Brockum","Brodenbach","Brodersby","Brodersby-Goltoft","Brodersdorf","Broderstorf","Brohl","Brohl-Lützing","Brokdorf","Brokstedt","Brombachtal","Brome","Bronkow","Bröthen","Brotterode-Trusetal","Bruch","Bruchertseifen","Bruchhausen","Bruchhausen-Vilsen","Bruchköbel","Bruchmühlbach-Miesau","Bruchsal","Bruchstedt","Bruchweiler","Bruchweiler-Bärenbach","Bruck","Bruck i.d.OPf.","Brück","Bruckberg","Brücken","Brücken (Pfalz)","Brücken-Hackpfüffel","Bruckmühl","Brücktal","Brüel","Brügge","Brüggen","Brühl","Brunn","Brünn/Thür.","Brunnen","Brunnthal","Brunow","Brunsbek","Brunsbüttel","Brunsleberfeld","Brunsmark","Brunstorf","Brünzow","Bruschied","Brüsewitz","Brüssow","Bruttig-Fankel","Bubach","Bubenheim","Bubenreuth","Bubesheim","Buborn","Bubsheim","Buch","Buch a.Buchrain","Buch a.Erlbach","Buch a.Wald","Bucha","Buchbach","Buchbrunn","Buchdorf","Büchel","Büchen","Buchen (Odenwald)","Buchenbach","Büchenbach","Buchenberg","Büchenbeuren","Buchet","Buchfart","Buchheim","Buchhofen","Buchholz","Buchholz (Aller)","Buchholz (Forstgutsbez.)","Buchholz (Westerwald)","Buchholz in der Nordheide","Buchhorst","Büchlberg","Buchloe","Buckautal","Bückeburg","Bücken","Buckenhof","Buckenhofer Forst","Buckow (Märkische Schweiz)","Büdelsdorf","Budenbach","Budenheim","Büdesheim","Büdingen","Büdlich","Bugewitz","Buggenhagen","Buggingen","Bühl","Buhla","Buhlenberg","Bühlertal","Bühlertann","Bühlerzell","Bühnsdorf","Bühren","Bülkau","Bullay","Bullenkuhlen","Bülow","Bülstedt","Bülstringen","Bunde","Bünde","Bundenbach","Bundenthal","Bundorf","Bundorfer Forst","Bünsdorf","Bunsoh","Burbach","Bürdenbach","Büren","Burg","Burg (Dithmarschen)","Burg (Mosel)","Burg (Spreewald)/Bórkowy (Blota)","Burg Stargard","Burgau","Burgberg i.Allgäu","Burgbernheim","Burgbrohl","Burgdorf","Burgebrach","Bürgel","Burgen","Bürgerwald","Burggen","Burghaslach","Burghaun","Burghausen","Burgheim","Burgjoß","Burgkirchen a.d.Alz","Burgkunstadt","Burglahr","Burglauer","Burglengenfeld","Burgoberbach","Burgpreppach","Burgrieden","Burgsalach","Burgschwalbach","Burgsinn","Burgsponheim","Bürgstadt","Burgstädt","Burgstall","Burgstetten","Burgthann","Burgwald","Burgwalde","Burgwallbacher Forst","Burgwedel","Burgwindheim","Burk","Burkardroth","Burkau / Porchow","Burkhardtsdorf","Burladingen","Burow","Burrweiler","Burscheid","Bürstadt","Burtenbach","Burtscheid","Burweg","Buschvitz","Busdorf","Buseck","Busenberg","Busenhausen","Busenwurth","Büsingen am Hochrhein","Büsum","Büsumer Deichhausen","Butjadingen","Bütow","Büttel","Büttelborn","Buttenheim","Buttenwiesen","Bütthard","Buttlar","Buttstädt","Büttstedt","Butzbach","Butzow","Bützow","Buxheim","Buxtehude","Byhleguhre-Byhlen/Bela Góra-Belin","Caan","Caaschwitz","Cadenberge","Cadolzburg","Calau/Kalawa","Calbe (Saale)","Calberlah","Calden","Callbach","Callenberg","Callenberger Forst-West","Calvörde","Calw","Cambs","Cammin","Cappeln (Oldenburg)","Carinerland","Carlow","Carlsberg","Carmzow-Wallmow","Carpin","Casekow","Castell","Castrop-Rauxel","Cavertitz","Celle","Cham","Chamerau","Charlottenberg","Chemnitz","Chieming","Chiemsee","Chiemsee (See)","Chorin","Christes","Christiansholm","Christinenthal","Clausen","Clausthal-Zellerfeld","Claußnitz","Cleebronn","Clenze","Clingen","Cloppenburg","Coburg","Cochem","Coesfeld","Cölbe","Colbitz","Colditz","Collenberg","Colmberg","Colnrade","Cölpin","Contwig","Coppenbrügge","Cornberg","Coswig (Anhalt)","Coswig","Cottbus/Chósebuz","Crailsheim","Cramberg","Cramme","Cramonshagen","Creglingen","Cremlingen","Creußen","Crimla","Crimmitschau","Crinitz","Crinitzberg","Crivitz","Cronenberg","Crossen an der Elster","Crostwitz / Chróscicy","Crottendorf","Cumlosen","Cunewalde","Cursdorf","Cuxhaven","Daaden","Dabel","Dabergotz","Daberkow","Dachau","Dachsbach","Dachsberg (Südschwarzwald)","Dachsenhausen","Dachwig","Dackenheim","Dackscheid","Dagebüll","Dägeling","Dahlem","Dahlen","Dahlenburg","Dahlheim","Dahlum","Dahme","Dahme/Mark","Dahmen","Dahmetal","Dahmker","Dahn","Dahnen","Dähre","Daisendorf","Daiting","Dalberg","Dalberg-Wendelstorf","Daldorf","Daleiden","Dalheim","Dalkendorf","Dalldorf","Dallgow-Döberitz","Dambach","Dambeck","Damendorf","Damflos","Damlos","Dammbach","Damme","Dammfleth","Damnatz","Damp","Damscheid","Damsdorf","Damshagen","Dänischenhagen","Dankerath","Dannau","Danndorf","Dannenberg (Elbe)","Dannenfels","Dannewerk","Dannstadt-Schauernheim","Dargelin","Dargen","Dargun","Darmstadt","Darscheid","Darstein","Dasburg","Dasing","Dassel","Dassendorf","Dassow","Dätgen","Datteln","Dattenberg","Datzeroth","Datzetal","Daubach","Dauchingen","Daun","Dausenau","Dautmergen","Dautphetal","Dauwelshausen","Daxweiler","Dechenwald","Dechow","Deckenpfronn","Dedelstorf","Dedenbach","Deensen","Deesbach","Deesen","Deggendorf","Deggenhausertal","Deggingen","Deidesheim","Deilingen","Deimberg","Deining","Deiningen","Deinste","Deinstedt","Deißlingen","Deisenhausen","Deizisau","Delbrück","Delingsdorf","Delitzsch","Dellfeld","Delligsen","Dellstedt","Delmenhorst","Delve","Demen","Demerath","Demitz-Thumitz","Demmin","Denkendorf","Denkingen","Denklingen","Denkte","Dennheritz","Dennweiler-Frohnbach","Densborn","Dentlein a.Forst","Denzlingen","Derental","Dermbach","Dernau","Dernbach","Dernbach (Westerwald)","Dersau","Derschen","Dersekow","Dersenow","Dersum","Desloch","Dessau-Roßlau","Dessighofen","Detern","Detmold","Dettelbach","Dettenhausen","Dettenheim","Dettighofen","Dettingen an der Erms","Dettingen an der Iller","Dettingen unter Teck","Dettmannsdorf","Dettum","Detzem","Deudesfeld","Deuerling","Deuselbach","Deutsch Evern","Deutschneudorf","Dexheim","Deyelsdorf","Dhronecken","Dichtelbach","Dickel","Dickendorf","Dickenschied","Dickesbach","Didderse","Diebach","Dieblich","Dieburg","Diedorf","Diefenbach","Diekholzen","Diekhusen-Fahrstedt","Dielheim","Dielkirchen","Dielmissen","Diemelsee","Diemelstadt","Dienethal","Dienheim","Diensdorf-Radlow","Dienstweiler","Diepenau","Diepholz","Diera-Zehren","Dierbach","Dierdorf","Dierfeld","Dierhagen","Dierscheid","Dießen am Ammersee","Diesdorf","Diespeck","Dietenheim","Dietenhofen","Dieterode","Dietersburg","Dietersheim","Dieterskirchen","Dietfurt a.d.Altmühl","Diethardt","Dietingen","Dietmannsried","Dietramszell","Dietrichingen","Dietzenbach","Dietzenrode/Vatterode","Dietzhölztal","Diez","Dill","Dillenburg","Dillendorf","Dillingen a.d.Donau","Dillingen/ Saar","Dillstädt","Dimbach","Dingdorf","Dingelstädt","Dingen","Dingolfing","Dingolshausen","Dingsleben","Dinkelsbühl","Dinkelscherben","Dinklage","Dinslaken","Dintesheim","Dipperz","Dippoldiswalde","Dirlewang","Dirmstein","Dischingen","Dissen am Teutoburger Wald","Dissen-Striesow/Dešno-Strjažow","Ditfurt","Ditscheid","Dittelbrunn","Dittelsheim-Heßloch","Dittenheim","Dittersdorf","Dittweiler","Ditzingen","Divitz-Spoldershagen","Dobbertin","Dobbin-Linstow","Dobel","Döbeln","Doberlug-Kirchhain","Döbern/Derbno","Doberschau-Gaußig / Dobruša-Huska","Doberschütz","Dobersdorf","Dobin am See","Dobitschen","Döbritschen","Döbritz","Dockendorf","Dockweiler","Dodenburg","Dogern","Döhlau","Dohm-Lammersdorf","Dohma","Dohna","Dohr","Dohren","Dolgen am See","Dolgesheim","Dollern","Dollerup","Dollnstein","Döllstädt","Dombühl","Dömitz","Dommershausen","Dommitzsch","Domsühl","Donaueschingen","Donaustauf","Donauwörth","Donnersdorf","Donsieders","Donzdorf","Dörentrup","Dorf Mecklenburg","Dorfchemnitz","Dorfen","Dorfhain","Dörfles-Esbach","Dorfprozelten","Dormagen","Dormettingen","Dormitz","Dormitzer Forst","Dorn-Dürkheim","Dörnberg","Dornburg","Dornburg-Camburg","Dornhan","Dornheim","Dornholzhausen","Dörnick","Dornstadt","Dornstadt-Linkersbaindt","Dornstetten","Dornum","Dörpen","Dörphof","Dörpling","Dörpstedt","Dörrebach","Dörrenbach","Dörrmoschel","Dörscheid","Dörsdorf","Dorsel","Dorsheim","Dorstadt","Dorsten","Dörth","Dortmund","Dörverden","Dörzbach","Döschnitz","Dossenheim","Dötlingen","Dotternhausen","Döttesfeld","Drachhausen/Hochoza","Drachselsried","Drackenstein","Drage","Dragun","Drahnsdorf","Drakenburg","Dransfeld","Dranske","Drebach","Drebber","Drebkau/Drjowk","Drechow","Drees","Dreetz","Dreggers","Drehnow/Drjenow","Drei Gleichen","Dreieich","Dreifelden","Dreiheide","Dreikirchen","Dreis","Dreis-Brück","Dreisbach","Dreisen","Dreistelzer Forst","Dreitzsch","Drelsdorf","Drensteinfurt","Drentwede","Dreschvitz","Dresden","Drestedt","Driedorf","Drochtersen","Drognitz","Drolshagen","Droyßig","Düchelsdorf","Ducherow","Duchroth","Dudeldorf","Düdenbüttel","Dudenhofen","Duderstadt","Duggendorf","Duingen","Duisburg","Dülmen","Dümmer","Dummerstorf","Dümpelfeld","Dünfus","Düngenheim","Dunningen","Dünsen","Dunsum","Dunum","Dunzweiler","Duppach","Durach","Durbach","Dürbheim","Durchhausen","Düren","Durlangen","Dürmentingen","Durmersheim","Dürnau","Dürnbucher Forst","Dürrhennersdorf","Dürrholz","Dürrlauingen","Dürrröhrsdorf-Dittersbach","Dürrwangen","Düsseldorf","Dußlingen","Duvensee","Ebeleben","Ebelsbach","Ebensfeld","Ebenweiler","Eberbach","Eberdingen","Eberfing","Ebergötzen","Eberhardzell","Ebermannsdorf","Ebermannstadt","Ebern","Ebernhahn","Ebersbach","Ebersbach an der Fils","Ebersbach-Musbach","Ebersbach-Neugersdorf","Ebersberg","Ebersberger Forst","Ebersburg","Ebersdorf","Ebersdorf b.Coburg","Ebershausen","Ebershauser-Nattenhauser Wald","Eberstadt","Eberstedt","Eberswalde","Ebertshausen","Ebertsheim","Ebhausen","Ebnath","Ebrach","Ebracher Forst","Ebringen","Ebsdorfergrund","Ebstorf","Echem","Eching","Eching am Ammersee","Echternacherbrück","Echtershausen","Echzell","Eck","Eckartsberga","Eckelsheim","Eckenroth","Eckental","Eckernförde","Eckersdorf","Eckersweiler","Eckfeld","Ecklak","Ecklingerode","Eckstedt","Eddelak","Edelsfeld","Edemissen","Edenkoben","Ederheim","Edermünde","Edersleben","Edertal","Edesheim","Edewecht","Ediger-Eller","Edingen-Neckarhausen","Edling","Effelder","Effeltrich","Efringen-Kirchen","Egeln","Egelsbach","Egenhausen","Egenhofen","Egesheim","Egestorf","Egg a.d.Günz","Eggebek","Eggenfelden","Eggenstein-Leopoldshafen","Eggenthal","Eggermühlen","Eggesin","Eggingen","Egglham","Egglkofen","Eggolsheim","Eggstätt","Eggstedt","Eging a.See","Eglfing","Eglhartinger Forst","Egling","Egling a.d.Paar","Egloffstein","Egmating","Egweil","Ehekirchen","Ehingen","Ehingen (Donau)","Ehingen a.Ries","Ehlenz","Ehlscheid","Ehndorf","Ehningen","Ehr","Ehra-Lessien","Ehrenberg","Ehrenberg (Rhön)","Ehrenburg","Ehrenfriedersdorf","Ehrenkirchen","Ehringshausen","Ehweiler","Eibelstadt","Eibenstock","Eich","Eichelhardt","Eichen","Eichenau","Eichenbach","Eichenberg","Eichenbühl","Eichendorf","Eichenzell","Eichigt","Eichstätt","Eichstedt (Altmark)","Eichstegen","Eichstetten am Kaiserstuhl","Eichstruth","Eichwald","Eichwalde","Eickeloh","Eicklingen","Eigeltingen","Eilenburg","Eilscheid","Eilsleben","Eime","Eimeldingen","Eimen","Eimke","Eimsheim","Einbeck","Eineborn","Einhaus","Einhausen","Einig","Einöllen","Einselthum","Eiselfing","Eisenach","Eisenbach (Hochschwarzwald)","Eisenberg","Eisenberg (Pfalz)","Eisendorf","Eisenheim","Eisenhüttenstadt","Eisenschmitt","Eisfeld","Eisighofen","Eisingen","Eisleben","Eislingen/Fils","Eitelborn","Eitensheim","Eiterfeld","Eitorf","Eitting","Eixen","Elbe","Elbe-Parey","Elben","Elbingen","Elbingerode","Elbtal","Elchesheim-Illingen","Elchingen","Elchweiler","Eldena","Eldetal","Eldingen","Elfershausen","Elgersburg","Elisabeth-Sophien-Koog","Elkenroth","Elleben","Ellefeld","Ellenberg","Ellenhausen","Ellenz-Poltersdorf","Ellerau","Ellerbek","Ellerdorf","Ellerhoop","Ellern (Hunsrück)","Ellerstadt","Ellgau","Ellhofen","Ellhöft","Ellingen","Ellingshausen","Ellingstedt","Ellrich","Ellscheid","Ellwangen (Jagst)","Ellweiler","Ellzee","Elmenhorst","Elmenhorst/Lichtenhagen","Elmshorn","Elmstein","Elpersbüttel","Elsdorf","Elsdorf-Westermühlen","Elsendorf","Elsenfeld","Elsfleth","Elskop","Elsnig","Elsoff (Westerwald)","Elsteraue","Elsterberg","Elsterheide / Halštrowska Hola","Elstertrebnitz","Elsterwerda","Elstra / Halštrow","Elterlein","Eltmann","Eltville am Rhein","Elxleben","Elz","Elzach","Elze","Elztal","Elzweiler","Embsen","Embühren","Emden","Emeringen","Emerkingen","Emersacker","Emkendorf","Emleben","Emlichheim","Emmelbaum","Emmelsbüll-Horsbüll","Emmelshausen","Emmendingen","Emmendorf","Emmerich am Rhein","Emmering","Emmerthal","Emmerting","Emmerzhausen","Emmingen-Liptingen","Empfertshausen","Empfingen","Emsbüren","Emsdetten","Emskirchen","Emstek","Emtinghausen","Emtmannsberg","Endingen am Kaiserstuhl","Endlichhofen","Endschütz","Engden","Enge-Sande","Engelbrechtsche Wildnis","Engelsberg","Engelsbrand","Engelschoff","Engelskirchen","Engelstadt","Engelthal","Engelthaler Forst","Engen","Enger","Engstingen","Eningen unter Achalm","Enkenbach-Alsenborn","Enkirch","Ennepetal","Ennigerloh","Ensch","Ensdorf","Ense","Ensheim","Enspel","Enzen","Enzklösterle","Epenwöhrden","Epfenbach","Epfendorf","Eppelborn","Eppelheim","Eppelsheim","Eppenberg","Eppenbrunn","Eppendorf","Eppenrod","Eppenschlag","Eppertshausen","Eppingen","Eppishausen","Eppstein","Erbach","Erbendorf","Erbenhausen","Erbes-Büdesheim","Erden","Erdesbach","Erding","Erdmannhausen","Erdweg","Eresing","Erfde","Erftstadt","Erfurt","Erfweiler","Ergersheim","Ergeshausen","Ergolding","Ergoldsbach","Erharting","Ering","Eriskirch","Erkelenz","Erkenbrechtsweiler","Erkerode","Erkheim","Erkner","Erkrath","Erlabrunn","Erlangen","Erlau","Erlbach","Erlenbach","Erlenbach a.Main","Erlenbach b.Marktheidenfeld","Erlenbach bei Dahn","Erlenbach bei Kandel","Erlenmoos","Erlensee","Erlenstegener Forst","Erligheim","Ermershausen","Erndtebrück","Ernsgaden","Ernst","Ernzen","Erolzheim","Erpel","Erpolzheim","Ersfeld","Ertingen","Erwitte","Erxleben","Erzenhausen","Erzhausen","Eßbach","Eßweiler","Esch","Eschach","Eschau","Eschbach","Eschborn","Eschbronn","Esche","Escheburg","Eschede","Eschelbronn","Eschenbach","Eschenbach i.d.OPf.","Eschenbergen","Eschenburg","Eschenlohe","Eschershausen","Eschfeld","Eschlkam","Eschwege","Eschweiler","Esens","Esgrus","Eslarn","Eslohe (Sauerland)","Espelkamp","Espenau","Essel","Esselbach","Esselborn","Essen (Oldenburg)","Essen","Essenbach","Essenheim","Essing","Essingen","Eßlingen","Esslingen am Neckar","Estenfeld","Esterholz","Esterwegen","Esthal","Estorf","Etgert","Etschberg","Ettal","Ettaler Forst","Etteldorf","Ettenheim","Ettenstatt","Ettersburg","Ettinghausen","Ettlingen","Ettringen","Etzbach","Etzelwang","Etzenricht","Etzleben","Euerbach","Euerdorf","Eulenberg","Eulenbis","Eulgem","Eurasburg","Euscheid","Euskirchen","Eußenheim","Eußerthal","Eutin","Eutingen im Gäu","Eversmeer","Everswinkel","Evessen","Ewighausen","Extertal","Eydelstedt","Eyendorf","Eystrup","Fachbach","Fahrdorf","Fahren","Fahrenbach","Fahrenkrug","Fahrenwalde","Fahrenzhausen","Faid","Falkenberg","Falkenberg/Elster","Falkenfels","Falkenhagen (Mark)","Falkensee","Falkenstein","Falkenstein/Harz","Falkenstein/Vogtl.","Fambach","Farchant","Fargau-Pratjau","Farnstädt","Farschweiler","Farven","Faßberg","Faulbach","Faulenrost","Fedderingen","Fehl-Ritzhausen","Fehmarn","Fehrbellin","Feichten a.d.Alz","Feilbingert","Feilitzsch","Feilsdorf","Feldafing","Feldatal","Feldberg (Schwarzwald)","Feldberger Seenlandschaft","Felde","Feldhorst","Feldkirchen","Feldkirchen-Westerham","Felixsee/Feliksowy Jazor","Fell","Fellbach","Fellen","Fellheim","Felm","Felsberg","Fensdorf","Fensterbach","Ferdinandshof","Ferna","Fernwald","Ferschweiler","Feucht","Feuchter Forst","Feuchtwangen","Feuerscheid","Feusdorf","Fichtelberg","Fichtenau","Fichtenberg","Fichtenhöhe","Fichtwald","Fiefbergen","Fiersbach","Filderstadt","Filsen","Filsum","Filz","Fincken","Finkenbach-Gersweiler","Finkenthal","Finne","Finneland","Finnentrop","Finning","Finningen","Finsing","Finsterwalde","Fintel","Firrel","Fisch","Fischach","Fischbach","Fischbach bei Dahn","Fischbach-Oberraden","Fischbachau","Fischbachtal","Fischen i.Allgäu","Fischerbach","Fischingen","Fitzbek","Fitzen","Flachslanden","Flacht","Fladungen","Flammersfeld","Flechtingen","Fleckeby","Flein","Fleischwangen","Flemlingen","Flensburg","Fleringen","Flieden","Fließem","Flieth-Stegelitz","Flintbek","Flintsbach a.Inn","Floh-Seligenthal","Flöha","Flomborn","Flonheim","Flörsbachtal","Flörsheim am Main","Flörsheim-Dalsheim","Florstadt","Flossenbürg","Floß","Flöthe","Fluorn-Winzeln","Flußbach","Fluterschen","Fockbek","Föckelberg","Fockendorf","Föhrden-Barl","Föhren","Fohren-Linden","Forbach","Forchheim","Forchtenberg","Forheim","Föritztal","Forst","Forst (Eifel)","Forst (Hunsrück)","Forst (Lausitz)/Baršc (Lužyca)","Forst an der Weinstraße","Forst Aura","Forst Detter-Süd","Forst Hain i.Spessart","Forst Kleinschwarzenlohe","Forst Lohrerstraße","Forst Neustädtlein a.Forst","Forst Schmalwasser-Nord","Forst Schmalwasser-Süd","Forst Schwarzenbach a.Wald","Forst Tennenlohe","Forstenrieder Park","Forstern","Forsthof","Forstinning","Forstmehren","Forstmühler Forst","Forstwald","Framersheim","Frammersbach","Frammersbacher Forst","Frankelbach","Frankenau","Frankenberg (Eder)","Frankenberg/Sa.","Frankenblick","Frankendorf","Frankeneck","Frankenfeld","Frankenhardt","Frankenheim/Rhön","Frankenroda","Frankenstein","Frankenthal","Frankenthal (Pfalz)","Frankenwinheim","Frankfurt (Oder)","Frankfurt am Main","Fränkisch-Crumbach","Frankweiler","Franzburg","Franzenheim","Frasdorf","Frauenau","Frauenberg","Frauenberger u. Duschlberger Wald","Frauendorf","Frauenforst","Frauenneuharting","Frauenprießnitz","Frauenstein","Fraunberg","Fraureuth","Frechen","Freckenfeld","Fredeburg","Freden (Leine)","Fredenbeck","Fredersdorf-Vogelsdorf","Fredesdorf","Frei-Laubersheim","Freiamt","Freiberg am Neckar","Freiberg","Freiburg (Elbe)","Freiburg im Breisgau","Freienbessingen","Freienhagen","Freienorla","Freiensteinau","Freienwill","Freigericht","Freihung","Freilassing","Freilingen","Freimersheim","Freimersheim (Pfalz)","Freinsheim","Freirachdorf","Freisbach","Freisen","Freising","Freistatt","Freital","Frellstedt","Fremdingen","Frensdorf","Freren","Fresenburg","Fresendelf","Frestedt","Frettenheim","Fretterode","Freudenberg","Freudenburg","Freudenstadt","Freudental","Freyburg (Unstrut)","Freystadt","Freyung","Frickenhausen","Frickenhausen a.Main","Frickingen","Fridingen an der Donau","Fridolfing","Friedberg (Hessen)","Friedberg","Friedeburg","Friedelshausen","Friedelsheim","Friedenfels","Friedenweiler","Friedewald","Friedland","Friedrich-Wilhelm-Lübke-Koog","Friedrichroda","Friedrichsdorf","Friedrichsgabekoog","Friedrichsgraben","Friedrichshafen","Friedrichsholm","Friedrichskoog","Friedrichsruhe","Friedrichstadt","Friedrichsthal","Friedrichswalde","Frielendorf","Friemar","Friesack","Friesenhagen","Friesenheim","Friesenried","Friesoythe","Friolzheim","Frittlingen","Fritzlar","Frohburg","Fröhnd","Frohnhofen","Fröndenberg/Ruhr","Fronhausen","Fronhofen","Fronreute","Frontenhausen","Frücht","Fuchshofen","Fuchsmühl","Fuchsstadt","Fuchstal","Fuhlendorf","Fuhlenhagen","Fulda","Fuldabrück","Fuldatal","Fünfseen","Fünfstetten","Fürfeld","Fürstenau","Fürstenberg","Fürstenberg/Havel","Fürsteneck","Fürstenfeldbruck","Fürstenstein","Fürstenwalde/Spree","Fürstenzell","Fürstl. Löwenstein'scher Park","Furth","Fürth","Furth im Wald","Fürthen","Furtwangen im Schwarzwald","Füssen","Fußgönheim","Gablenz / Jablonc","Gablingen","Gabsheim","Gachenbach","Gackenbach","Gadebusch","Gädheim","Gägelow","Gaggenau","Gaiberg","Gaienhofen","Gaildorf","Gailingen am Hochrhein","Gaimersheim","Gaißach","Galenbeck","Galenberg","Gallin","Gallin-Kuppentin","Gallmersgarten","Galmsbüll","Gamlen","Gammelby","Gammelin","Gammelsdorf","Gammelshausen","Gammertingen","Ganderkesee","Gandesbergen","Gangelt","Gangkofen","Gangloffsömmern","Ganzlin","Gappenach","Garbsen","Garching a.d.Alz","Garching b.München","Gardelegen","Garding","Garlstorf","Garmisch-Partenkirchen","Garrel","Gars a.Inn","Garstedt","Gartow","Gärtringen","Gartz (Oder)","Garz","Garz/Rügen","Garzau-Garzin","Gattendorf","Gau-Algesheim","Gau-Bickelheim","Gau-Bischofsheim","Gau-Heppenheim","Gau-Odernheim","Gau-Weinheim","Gauern","Gauersheim","Gäufelden","Gaugrehweiler","Gaukönigshofen","Gaushorn","Gauting","Gebenbach","Gebesee","Gebhardshain","Gebroth","Gebsattel","Gechingen","Gedern","Geeste","Geesthacht","Geestland","Gefell","Gefrees","Gehlert","Gehlsbach","Gehlweiler","Gehofen","Gehrde","Gehrden","Gehrweiler","Geichlingen","Geiersberg","Geiersnest-Ost","Geiersnest-West","Geiersthal","Geilenkirchen","Geilnau","Geisa","Geisberger Forst","Geiselbach","Geiselberg","Geiselhöring","Geiselwind","Geisenfeld","Geisenhain","Geisenhausen","Geisenheim","Geisfeld","Geisig","Geisingen","Geisleden","Geislingen an der Steige","Geislingen","Geismar","Geithain","Gelbensande","Gelchsheim","Geldern","Geldersheim","Gelenau/Erzgeb.","Gelenberg","Gellnhausen","Gelnhausen","Gelsenkirchen","Geltendorf","Gelting","Geltorf","Gemmerich","Gemmingen","Gemmrigheim","Gemünd","Gemünden","Gemünden (Felda)","Gemünden (Wohra)","Gemünden a.Main","Genderkingen","Gengenbach","Gensingen","Genthin","Gentingen","Georgenberg","Georgensgmünd","Georgenthal","Georgsdorf","Georgsmarienhütte","Gera","Gerabronn","Gerach","Geratal","Geratskirchen","Gerbach","Gerbershausen","Gerbrunn","Gerbstedt","Gerdau","Gerdshagen","Geretsried","Gerhardsbrunn","Gerhardshofen","Gering","Geringswalde","Gerlaser Forst","Gerlingen","Germaringen","Germering","Germersheim","Gernrode","Gernsbach","Gernsheim","Geroda","Geroldsgrün","Geroldsgrüner Forst","Geroldshausen","Gerolfingen","Gerolsbach","Gerolsheim","Gerolstein","Gerolzhofen","Gersdorf","Gersfeld (Rhön)","Gersheim","Gersten","Gerstenberg","Gerstengrund","Gerstetten","Gersthofen","Gerstungen","Gerswalde","Gertewitz","Gerzen","Geschaidt","Geschendorf","Gescher","Gesees","Geseke","Geslau","Gessertshausen","Gestratz","Getelo","Gettorf","Gevelsberg","Gevenich","Gevensleben","Geyer","Giebel","Giebelstadt","Gieboldehausen","Giekau","Gieleroth","Gielert","Gielow","Giengen an der Brenz","Gierschnach","Giershausen","Giersleben","Gierstädt","Gießen","Giesdorf","Giesen","Giesenhausen","Giesensdorf","Gifhorn","Gilching","Gillenbeuren","Gillenfeld","Gilserberg","Gilten","Gilzem","Gimbsheim","Gimbweiler","Gindorf","Gingen an der Fils","Gingst","Ginsheim-Gustavsburg","Ginsweiler","Gipperath","Girkenroth","Girod","Gladbach","Gladbeck","Gladenbach","Glan-Münchweiler","Glanbrücken","Glandorf","Glasau","Glasehausen","Glasewitz","Glashütte","Glashütten","Glashüttener Forst","Glasin","Glasow","Glattbach","Glatten","Glaubitz","Glauburg","Glauchau","Glees","Gleichen","Gleina","Gleiritsch","Gleißenberg","Gleisweiler","Gleiszellen-Gleishorbach","Glewitz","Glienicke/Nordbahn","Glinde","Glonn","Glött","Glottertal","Glowe","Glücksburg (Ostsee)","Glückstadt","Glüsing","Gmund a.Tegernsee","Gnarrenburg","Gneus","Gneven","Gnevkow","Gnewitz","Gnoien","Gnotzheim","Gnutz","Goch","Gochsheim","Göcklingen","Göda / Hodzij","Goddert","Godendorf","Gödenroth","Gödenstorf","Göggingen","Göhl","Göhlen","Göhrde","Göhren","Göhren-Lebbin","Gohrisch","Gokels","Golchen","Goldbach","Goldbeck","Goldberg","Goldebek","Goldelund","Göldenitz","Goldenstedt","Goldisthal","Goldkronach","Gölenkamp","Gollenberg","Göllheim","Gollhofen","Göllnitz","Golmbach","Golmsdorf","Golßen","Golzow","Gomadingen","Gomaringen","Gommern","Gommersheim","Gonbach","Gondelsheim","Gondenbrett","Gondershausen","Gondorf","Gönnebek","Gönnersdorf","Gönnheim","Goosefeld","Göpfersdorf","Göppingen","Gorden-Staupitz","Görgeshausen","Görisried","Göritz","Görkwitz","Gorleben","Görlitz","Gorlosen","Görmin","Gornau/Erzgeb.","Gornhausen","Gornsdorf","Görsbach","Görwihl","Gorxheimertal","Görzke","Göschitz","Goseck","Gösen","Gosen-Neu Zittau","Gösenroth","Gosheim","Goslar","Gössenheim","Gossersweiler-Stein","Gössitz","Gößnitz","Gößweinstein","Gotha","Gottenheim","Gottesgabe","Gotteszell","Gottfrieding","Gotthun","Göttin","Göttingen","Gottmadingen","Graach an der Mosel","Graal-Müritz","Grabau","Graben","Gräben","Graben-Neudorf","Grabenstätt","Grabenstetten","Grabfeld","Grabow","Grabowhöfe","Gräfelfing","Grafenau","Grafenberg","Gräfenberg","Gräfendhron","Gräfendorf","Grafengehaig","Gräfenhainichen","Grafenhausen","Grafenrheinfeld","Gräfenthal","Grafenwiesen","Grafenwöhr","Grafhorst","Grafing b.München","Grafling","Grafrath","Grafschaft","Grainau","Grainet","Graineter Wald","Graitschen b. Bürgel","Grambek","Grambin","Grambow","Grammendorf","Grammentin","Grammetal","Grammow","Gramschatzer Wald","Gramzow","Grande","Gransdorf","Gransebieth","Gransee","Granzin","Grapzow","Grasberg","Grasbrunn","Grasellenbach","Grasleben","Grassau","Grattersdorf","Grauel","Grävenwiesbach","Grebenau","Grebenhain","Grebenstein","Grebin","Grebs-Niendorf","Greding","Grefrath","Greifenberg","Greifenstein","Greifswald","Greiling","Greimerath","Greimersburg","Greiz","Gremersdorf","Gremersdorf-Buchholz","Gremsdorf","Grenderich","Grenzach-Wyhlen","Gresse","Grethem","Grettstadt","Greußen","Greußenheim","Greven","Grevenbroich","Grevenkop","Grevenkrug","Grevesmühlen","Gribbohm","Gribow","Griebelschied","Grieben","Griefstedt","Gries","Griesheim","Griesingen","Griesstätt","Grimburg","Grimma","Grimmelshausen","Grimmen","Grinau","Grischow","Grobengereuth","Gröbenzell","Gröde","Gröden","Grödersby","Gröditz","Groitzsch","Grolsheim","Grömbach","Grömitz","Gronau (Leine)","Gronau (Westf.)","Gröningen","Grönwohld","Grosselfingen","Groß Berßen","Groß Boden","Groß Buchwald","Groß Disnack","Groß Düben / Dzewin","Groß Godems","Groß Grönau","Groß Ippener","Groß Kelle","Groß Kiesow","Groß Kordshagen","Groß Köris","Groß Krams","Groß Kreutz (Havel)","Groß Kummerfeld","Groß Laasch","Groß Lindow","Groß Luckow","Groß Meckelsen","Groß Miltzow","Groß Mohrdorf","Groß Molzahn","Groß Nemerow","Groß Niendorf","Groß Nordende","Groß Oesingen","Groß Offenseth-Aspern","Groß Pampau","Groß Pankow (Prignitz)","Groß Plasten","Groß Polzin","Groß Quenstedt","Groß Rheide","Groß Roge","Groß Rönnau","Groß Sarau","Groß Schacksdorf-Simmersdorf","Groß Schenkenberg","Groß Schwiesow","Groß Stieten","Groß Teetzleben","Groß Twülpstedt","Groß Vollstedt","Groß Wittensee","Groß Wokern","Groß Wüstenfelde","Groß-Bieberau","Groß-Gerau","Groß-Rohrheim","Groß-Umstadt","Groß-Zimmern","Großaitingen","Großalmerode","Großbardorf","Großbarkau","Großbartloff","Großbeeren","Großbettlingen","Großbockedra","Großbottwar","Großbreitenbach","Großbundenbach","Großderschau","Großdubrau / Wulka Dubrawa","Großefehn","Großeibstadt","Großenaspe","Großenbrode","Großenhain","Großenkneten","Großenlüder","Großenrade","Großensee","Großenseebach","Großenstein","Großenwiehe","Großenwörden","Großer Auersberg","Großerlach","Großeutersdorf","Großfahner","Großfischlingen","Großhabersdorf","Großhansdorf","Großharrie","Großharthau","Großhartmannsdorf","Großheide","Großheirath","Großheringen","Großheubach","Großholbach","Großkampenberg","Großkarlbach","Großkarolinenfeld","Großkmehlen","Großkrotzenburg","Großlangenfeld","Großlangheim","Großlittgen","Großlöbichau","Großlohra","Großmaischeid","Großmehring","Großmölsen","Großnaundorf","Großneuhausen","Großniedesheim","Großolbersdorf","Großostheim","Großpösna","Großpostwitz/O.L. / Budestecy","Großpürschütz","Großräschen/Ran","Großrinderfeld","Großröhrsdorf","Großrosseln","Großrückerswalde","Großrudestedt","Großschirma","Großschönau","Großschwabhausen","Großschweidnitz","Großseifen","Großsolt","Großsteinhausen","Großthiemig","Großvargula","Großwallstadt","Großweil","Großweitzschen","Großwoltersdorf","Grothusenkoog","Grove","Groven","Grub","Grub a.Forst","Grube","Gruibingen","Grumbach","Grünbach","Grünberg","Gründau","Grundhof","Grundsheim","Grünebach","Grünenbach","Grünendeich","Grünenplan","Grünewald","Grünhain-Beierfeld","Grünhainichen","Grünheide (Mark)","Grünkraut","Grünow","Grunow-Dammendorf","Grünsfeld","Grünstadt","Grünwald","Grünwalder Forst","Gschwend","Gstadt a.Chiemsee","Guben","Güby","Guckheim","Gückingen","Gudendorf","Gudensberg","Guderhandviertel","Gudow","Guggenhausen","Güglingen","Guhrow/Góry","Guldental","Gülitz-Reetz","Güllesheim","Gültz","Gülzow","Gülzow-Prüzen","Gumbsheim","Gummersbach","Gumperda","Gumtow","Gundelfingen","Gundelfingen a.d.Donau","Gundelsheim","Gunderath","Gundersheim","Gundersweiler","Gundheim","Gundremmingen","Gunningen","Günstedt","Guntersblum","Güntersleben","Günthersbühler Forst","Günzach","Günzburg","Gunzenhausen","Gusborn","Gusenburg","Gusow-Platkow","Güsten","Güster","Gusterath","Gustow","Güstrow","Gutach (Schwarzwaldbahn)","Gutach im Breisgau","Guteborn","Gutenacker","Gütenbach","Gutenberg","Gutenborn","Guteneck","Gutenstetten","Gutenzell-Hürbel","Gütersloh","Gutow","Gutsbezirk Kaufunger Wald","Gutsbezirk Münsingen","Gutsbezirk Reinhardswald","Gutsbezirk Spessart","Guttenberg","Guttenberger Wald","Gutweiler","Gützkow","Guxhagen","Gyhum","Haag","Haag a.d.Amper","Haag i.OB","Haale","Haan","Haar","Haarbach","Habach","Habichtswald","Habscheid","Haby","Hachenburg","Hackenheim","Hacklberg","Hadamar","Hademstorf","Hadenfeld","Hafenlohr","Häg-Ehrsberg","Hage","Hagelstadt","Hagen","Hagen am Teutoburger Wald","Hagen im Bremischen","Hagenbach","Hagenbüchach","Hagenburg","Hagenow","Hagermarsch","Hagnau am Bodensee","Hahn","Hahn am See","Hahn bei Marienberg","Hahnbach","Hahnenbach","Hahnheim","Hähnichen","Hahnstätten","Hahnweiler","Haibach","Haidmühle","Haiger","Haigerloch","Haimendorfer Forst","Haimhausen","Haiming","Haina (Kloster)","Hainau","Hainburg","Hainewalde","Hainfeld","Hainichen","Hainsfarth","Hainspitz","Haiterbach","Halbe","Halbemond","Halberstadt","Halblech","Halbs","Haldensleben","Haldenwang","Halenbeck-Rohlsdorf","Halfing","Hallbergmoos","Halle","Halle (Saale)","Halle (Westf.)","Hallenberg","Hallerndorf","Hallgarten","Hallig Hooge","Hallschlag","Hallstadt","Hallungen","Halsbach","Halsbrücke","Halsdorf","Halsenbach","Halstenbek","Haltern am See","Halver","Halvesbostel","Hambach","Hamberge","Hambergen","Hambrücken","Hambuch","Hambühren","Hamburg","Hamdorf","Hämelhausen","Hameln","Hamersen","Hamfelde","Hamm","Hamm (Sieg)","Hamm am Rhein","Hammah","Hammelburg","Hammer a.d. Uecker","Hammersbach","Hammerstedt","Hammerstein","Hamminkeln","Hammoor","Hamwarde","Hamweddel","Hanau","Handeloh","Handewitt","Handorf","Handrup","Hanerau-Hademarschen","Hangen-Weisheim","Hanhofen","Hankensbüttel","Hann. Münden","Hannover","Hanroth","Hanshagen","Hanstedt","Happurg","Harbach","Harbke","Harburg (Schwaben)","Hardebek","Hardegsen","Hardert","Hardheim","Hardt","Hardthausen am Kocher","Haren (Ems)","Hargarten","Hargesheim","Harmsdorf","Harmstorf","Harpstedt","Harrislee","Harschbach","Harscheid","Harsdorf","Harsefeld","Harsewinkel","Harsleben / Harschlewe","Harspelt","Harsum","Hartenfels","Hartenholm","Hartenstein","Harth-Pöllnitz","Hartha","Harthausen","Hartheim am Rhein","Härtlingen","Hartmannsdorf","Hartmannsdorf b. Kirchberg","Hartmannsdorf-Reichenau","Harxheim","Harz (Landkreis Goslar)","Harz (Landkreis Göttingen)","Harzgerode","Harztor","Haselbach","Haselbachtal","Hasenkrug","Hasenmoor","Haslach im Kinzigtal","Hassel","Hassel (Weser)","Hasselbach","Hasselberg","Hasselroth","Hassendorf","Haßbergen","Haßfurt","Haßleben","Haßloch","Haßmersheim","Haßmoor","Hasbergen","Hasborn","Haschbach am Remigiusberg","Hasel","Haselau","Haseldorf","Haselund","Haselünne","Haserich","Hasloch","Hasloh","Haste","Hatten","Hattenhofen","Hattersheim am Main","Hattert","Hattgenstein","Hattingen","Hattorf am Harz","Hattstedt","Hattstedtermarsch","Hatzenbühl","Hatzenport","Hatzfeld (Eder)","Hauenstein","Haundorf","Hauneck","Haunetal","Haunsheim","Haunstetter Forst","Hauptsmoor","Hauptstuhl","Haurain","Hauroth","Hausach","Hausbay","Hausen","Hausen (Wied)","Hausen am Bussen","Hausen am Tann","Hausen b.Würzburg","Hausen im Wiesental","Hausen ob Verena","Häusern","Hausham","Häuslingen","Haussömmern","Hausten","Hausweiler","Hauzenberg","Havekost","Havelaue","Havelberg","Havelsee","Haverlah","Havetoft","Havixbeck","Hawangen","Hayingen","Haynrode","Hebertsfelden","Hebertshausen","Hechingen","Hechthausen","Heckelberg-Brunow","Hecken","Heckenbach","Heckenmünster","Heckhuscheid","Hecklingen","Heddert","Heddesbach","Heddesheim","Hedeper","Hedersleben","Hedwigenkoog","Heede","Heek","Heemsen","Heere","Heeßen","Heeslingen","Hefersweiler","Hehlen","Heide","Heideblick","Heideck","Heidekamp","Heideland","Heidelberg","Heiden","Heidenau","Heidenberg","Heidenburg","Heidenheim an der Brenz","Heidenheim","Heidenrod","Heidersdorf","Heidesee","Heidgraben","Heidmoor","Heidmühlen","Heidweiler","Heigenbrücken","Heikendorf","Heilbach","Heilbad Heiligenstadt","Heilberscheid","Heilbronn","Heilenbach","Heiligenberg","Heiligengrabe","Heiligenhafen","Heiligenhaus","Heiligenmoschel","Heiligenroth","Heiligenstadt i.OFr.","Heiligenstedten","Heiligenstedtenerkamp","Heiligkreuzsteinach","Heilsbronn","Heilshoop","Heimbach","Heimborn","Heimbuchenthal","Heimenkirch","Heimertingen","Heimsheim","Heimweiler","Heinade","Heinbockel","Heinersbrück/Móst","Heinersreuth","Heinersreuther Forst","Heiningen","Heinkenborstel","Heinrichsthal","Heinrichsthaler Forst","Heinrichswalde","Heinsberg","Heinsdorfergrund","Heinsen","Heinzenbach","Heinzenberg","Heinzenhausen","Heisdorf","Heist","Heistenbach","Heitersheim","Helbedündorf","Helbra","Heldburg","Heldenstein","Helferskirchen","Helgoland","Hellenhahn-Schellenberg","Hellenthal","Hellertshausen","Hellschen-Heringsand-Unterschaar","Hellwege","Helmbrechts","Helmenzen","Helmeroth","Helmstadt-Bargen","Helmstadt","Helmstedt","Helmstorf","Helpsen","Helsa","Helse","Heltersberg","Helvesiek","Hemau","Hemdingen","Hemer","Hemhofen","Hemme","Hemmelzen","Hemmersheim","Hemmingen","Hemmingstedt","Hemmoor","Hemsbach","Hemsbünde","Hemslingen","Hemsloh","Henau","Hendungen","Henfenfeld","Henfstädt","Hengersberg","Hennef (Sieg)","Hennigsdorf","Hennstedt","Hennweiler","Henschtal","Henstedt-Ulzburg","Hentern","Hepberg","Heppenheim (Bergstraße)","Hepstedt","Herbertingen","Herbolzheim","Herborn","Herbrechtingen","Herbsleben","Herbstadt","Herbstein","Herbstmühle","Herchweiler","Herdecke","Herdorf","Herdwangen-Schönach","Heretsried","Herford","Herforst","Hergatz","Hergenfeld","Hergenroth","Hergensweiler","Hergersweiler","Hergisdorf","Heringen (Werra)","Heringen/Helme","Heringsdorf","Herl","Herleshausen","Hermaringen","Hermersberg","Hermeskeil","Hermsdorf","Hermsdorf/Erzgeb.","Herne","Herold","Heroldsbach","Heroldsberg","Heroldstatt","Herren-Sulzbach","Herrenberg","Herrenhof","Herresbach","Herrieden","Herrischried","Herrngiersdorf","Herrnhut","Herrnwald","Herrsching a.Ammersee","Herrstein","Hersbruck","Herschbach","Herschbach (Oberwesterwald)","Herschberg","Herschbroich","Herscheid","Herschweiler-Pettersheim","Hersdorf","Herten","Herxheim am Berg","Herxheim bei Landau/ Pfalz","Herxheimweyher","Herzberg (Elster)","Herzberg (Mark)","Herzberg am Harz","Herzebrock-Clarholz","Herzfeld","Herzhorn","Herzlake","Herzogenaurach","Herzogenrath","Hessigheim","Hessisch Lichtenau","Hessisch Oldendorf","Heßdorf","Heßheim","Hesel","Hespe","Hesweiler","Hetlingen","Hetschburg","Hettenhausen","Hettenleidelheim","Hettenrodt","Hettenshausen","Hettingen","Hettstadt","Hettstedt","Hetzerath","Hetzles","Heubach","Heuchelheim a. d. Lahn","Heuchelheim bei Frankenthal","Heuchelheim-Klingen","Heuchlingen","Heuerßen","Heukewalde","Heupelzen","Heusenstamm","Heustreu","Heusweiler","Heuthen","Heuweiler","Heuzert","Heyen","Heyersdorf","Hiddenhausen","Hilbersdorf","Hilchenbach","Hildburghausen","Hilden","Hilders","Hildesheim","Hildrizhausen","Hilgenroth","Hilgermissen","Hilgert","Hilgertshausen-Tandern","Hilkenbrook","Hille","Hillerse","Hillesheim","Hillgroven","Hillscheid","Hilpoltstein","Hilscheid","Hilst","Hiltenfingen","Hilter am Teutoburger Wald","Hiltpoltstein","Hilzingen","Himbergen","Himmelkron","Himmelpforten","Himmelstadt","Himmighofen","Hingstheide","Hinrichshagen","Hinte","Hinterschmiding","Hintersee","Hintertiefenbach","Hinterweidenthal","Hinterweiler","Hinterzarten","Hinzenburg","Hinzert-Pölert","Hinzweiler","Hipstedt","Hirrlingen","Hirschaid","Hirschau","Hirschbach","Hirschberg","Hirschberg an der Bergstraße","Hirschfeld","Hirschfeld (Hunsrück)","Hirschhorn (Neckar)","Hirschhorn/ Pfalz","Hirschstein","Hirschthal","Hirten","Hirz-Maulsbach","Hirzenhain","Hittbergen","Hitzacker (Elbe)","Hitzhofen","Hitzhusen","Höchberg","Hochborn","Hochdonn","Hochdorf","Hochdorf-Assenheim","Höchenschwand","Höchheim","Hochheim am Main","Hochkirch / Bukecy","Hochscheid","Hochspeyer","Höchst i. Odw.","Hochstadt (Pfalz)","Höchstadt a.d.Aisch","Höchstädt a.d.Donau","Hochstadt a.Main","Höchstädt i.Fichtelgebirge","Hochstätten","Höchstberg","Höchstenbach","Hochstetten-Dhaun","Hockenheim","Hockweiler","Hodenhagen","Hodorf","Hof","Hofbieber","Höfen an der Enz","Hoffeld","Hofgeismar","Hofheim am Taunus","Hofheim i.UFr.","Hofkirchen","Hofstetten","Högel","Högersdorf","Högsdorf","Höhbeck","Hohberg","Hohe Börde","Hohe Wart","Höheinöd","Höheischweiler","Hohen Demzin","Hohen Neuendorf","Hohen Pritz","Hohen Sprenz","Hohen Viecheln","Hohen Wangelin","Hohen-Sülzen","Hohenahr","Hohenaltheim","Hohenaspe","Hohenau","Hohenberg a.d.Eger","Hohenberg-Krusemark","Hohenbocka","Hohenbollentin","Hohenbrunn","Hohenbucko","Hohenburg","Hohendubrau / Wysoka Dubrawa","Hohenfelde","Hohenfelden","Hohenfels","Hohenfels-Essingen","Hohenfinow","Hohenfurch","Hohengandern","Hohenhameln","Hohenhorn","Hohenkammer","Hohenkirchen","Höhenkirchen-Siegertsbrunn","Höhenland","Hohenleimbach","Hohenleipisch","Hohenleuben","Hohenlinden","Hohenlockstedt","Hohenmocker","Hohenmölsen","Hohenöllen","Hohenpeißenberg","Hohenpolding","Hohenroda","Hohenroth","Hohenselchow-Groß Pinnow","Hohenstadt","Hohenstein","Hohenstein-Ernstthal","Hohentengen","Hohentengen am Hochrhein","Hohenthann","Hohenwart","Hohenwarte","Hohenwarth","Hohenwestedt","Hohenzieritz","Hohes Kreuz","Höhfröschen","Hohn","Höhn","Hohndorf","Höhndorf","Hohne","Hohnhorst","Hohnstein","Hohnstorf (Elbe)","Höhr-Grenzhausen","Hohwacht (Ostsee)","Hoisdorf","Holdorf","Holenberg","Holldorf","Holle","Hollenbach","Hollenbek","Hollenstedt","Holler","Hollern-Twielenfleth","Hollfeld","Hollingstedt","Hollnich","Hollnseth","Hollstadt","Holm","Holste","Holstenniendorf","Holsthum","Holt","Holtgast","Holthusen","Holtland","Holtsee","Holzappel","Holzbach","Holzbunge","Holzdorf","Holzen","Holzerath","Holzgerlingen","Holzgünz","Holzhausen an der Haide","Holzheim","Holzheim a.Forst","Holzkirch","Holzkirchen","Holzmaden","Holzminden","Holzsußra","Holzwickede","Homberg","Hömberg","Homberg (Efze)","Homberg (Ohm)","Homburg","Hommerdingen","Honerath","Honigsee","Hönningen","Hontheim","Hoogstede","Hoort","Hopferau","Höpfingen","Hoppegarten","Hoppenrade","Hoppstädten","Hoppstädten-Weiersbach","Hopsten","Horath","Horb am Neckar","Horbach","Horben","Horbruch","Hörden am Harz","Hördt","Horgau","Horgenzell","Hörgertshausen","Horhausen","Horhausen (Westerwald)","Höringen","Horka","Horn","Horn-Bad Meinberg","Hornbach","Hornbek","Hornberg","Horneburg","Hornsömmern","Hornstorf","Hörnum (Sylt)","Horperath","Horrweiler","Horschbach","Hörscheid","Hörschhausen","Hörsel","Hörselberg-Hainich","Horst","Horst (Holstein)","Horstedt","Hörstel","Hörsten","Horstmar","Hörup","Hösbach","Höslwang","Hoßkirch","Hosenfeld","Hosten","Hötensleben","Hottenbach","Höttingen","Hövede","Hövelhof","Hövels","Höxter","Hoya","Hoyerhagen","Hoyerswerda / Wojerecy","Hübingen","Hüblingen","Hückelhoven","Hückeswagen","Hude","Hüde","Hude (Oldb)","Hüffelsheim","Hüffenhardt","Hüffler","Hüfingen","Hügelsheim","Huglfing","Hugoldsdorf","Huisheim","Huje","Hülben","Hüllhorst","Hülseburg","Hülsede","Hümmel","Hummelfeld","Hummelshain","Hummeltal","Hümmerich","Humptrup","Hundelshausen","Hunderdorf","Hundhaupten","Hunding","Hundsangen","Hundsbach","Hundsdorf","Hünfeld","Hünfelden","Hungen","Hungenroth","Hünstetten","Hünxe","Hunzel","Hupperath","Hurlach","Hürtgenwald","Hürth","Hürup","Husby","Hüsby","Husum","Hütschenhausen","Hüttblek","Hütten","Hüttenberg","Hütterscheid","Hutthurm","Hüttingen an der Kyll","Hüttingen bei Lahr","Hüttisheim","Hüttlingen","Hüven","Huy","Ibach","Ibbenbüren","Ichenhausen","Icking","Idar-Oberstein","Idelberg","Iden","Idenheim","Idesheim","Idstedt","Idstein","Iffeldorf","Iffezheim","Igel","Igensdorf","Igersheim","Iggensbach","Iggingen","Igling","Ihlienworth","Ihlow","Ihringen","Ihrlerstein","Ilberstedt","Ilbesheim","Ilbesheim bei Landau in der Pfalz","Illerich","Illerkirchberg","Illerrieden","Illertissen","Illesheim","Illingen","Illmensee","Illschwang","Ilmenau","Ilmmünster","Ilmtal-Weinstraße","Ilsede","Ilsenburg (Harz)","Ilsfeld","Ilshofen","Ilvesheim","Immendingen","Immenhausen","Immenreuth","Immenstaad am Bodensee","Immenstadt i.Allgäu","Immenstedt","Immerath","Immert","Immesheim","Impflingen","Imsbach","Imsweiler","Inchenhofen","Inden","Ingelbach","Ingelfingen","Ingelheim am Rhein","Ingendorf","Ingenried","Ingersheim","Ingersleben","Ingoldingen","Ingolstadt","Innernzell","Inning a.Ammersee","Inning a.Holz","Insel Hiddensee","Insel Lütje Hörn","Insel Poel","Insheim","Insingen","Insul","Inzell","Inzigkofen","Inzlingen","Iphofen","Ippenschied","Ippesheim","Ipsheim","Irchenrieth","Irlbach","Irmenach","Irmtraut","Irndorf","Irrel","Irrhausen","Irsch","Irschenberg","Irsee","Irtenberger Wald","Isen","Isenburg","Isenbüttel","Iserlohn","Isernhagen","Isert","Ismaning","Isny im Allgäu","Ispringen","Isselbach","Isselburg","Issigau","Issum","Isterberg","Itterbeck","Ittlingen","Itzehoe","Itzgrund","Itzstedt","Iven","Ivenack","Jabel","Jachenau","Jacobsdorf","Jade","Jagel","Jagsthausen","Jagstzell","Jahnatal","Jahnsdorf/Erzgeb.","Jahrsdorf","Jakobsdorf","Jakobsweiler","Jameln","Jamlitz","Jämlitz-Klein Düben","Jandelsbrunn","Janneby","Jänschwalde/Janšojce","Jardelund","Jarmen","Jatznick","Jeckenbach","Jelmstorf","Jembke","Jemgum","Jena","Jenalöbnitz","Jengen","Jerichow","Jerrishoe","Jersbek","Jerxheim","Jesberg","Jesendorf","Jesenwang","Jesewitz","Jessen (Elster)","Jesteburg","Jestetten","Jettenbach","Jettingen","Jettingen-Scheppach","Jetzendorf","Jevenstedt","Jever","Joachimsthal","Jockgrim","Johannesberg","Johanngeorgenstadt","Johanniskirchen","Jöhstadt","Joldelund","Jonaswalde","Jonsdorf","Jördenstorf","Jork","Jörl","Jossgrund","Jübar","Jübek","Jüchen","Jucken","Jugenheim in Rheinhessen","Jühnde","Juist","Julbach","Jülich","Juliusburg","Jungingen","Jünkerath","Jürgenshagen","Jürgenstorf","Jüterbog","Kaaks","Kaarst","Kabelhorst","Kabelsketal","Käbschütztal","Kaden","Kadenbach","Kahl a.Main","Kahla","Kaifenheim","Kail","Kaisborstel","Kaiser-Wilhelm-Koog","Kaiserhammer Forst-Ost","Kaiserpfalz","Kaisersbach","Kaisersesch","Kaiserslautern","Kaisheim","Kakenstorf","Kalbach","Kalbe","Kalbe (Milde)","Kälberberg","Kalbsrieth","Kalchreuth","Kalchreuther Forst","Kalefeld","Kalenborn","Kalenborn-Scheuern","Kalkar","Kalkhorst","Kalkofen","Kall","Kalletal","Kallmünz","Kallstadt","Kalt","Kaltenborn","Kaltenengers","Kaltenholzhausen","Kaltenkirchen","Kaltennordheim","Kaltental","Kalübbe","Kamen","Kamenz / Kamjenc","Kamern","Kammeltal","Kammerforst","Kammerstein","Kamminke","Kammlach","Kamp-Bornhofen","Kamp-Lintfort","Kampen (Sylt)","Kämpfelbach","Kandel","Kandern","Kankelau","Kanzach","Kanzem","Kapellen-Drusweiler","Kapellendorf","Kaperich","Kappel","Kappel-Grafenhausen","Kappeln","Kappelrodeck","Kapsweyer","Karbach","Karben","Karby","Karenz","Kargow","Karl","Karlsbad","Karlsburg","Karlsdorf","Karlsdorf-Neuthard","Karlsfeld","Karlshagen","Karlshausen","Karlshuld","Karlskron","Karlsruhe","Karlstadt","Karlstein a.Main","Karlum","Karnin","Karolinenkoog","Karrenzin","Karsbach","Karsdorf","Karstädt","Karwitz","Kasbach-Ohlenberg","Kaschenbach","Kasdorf","Kasel","Kasel-Golzig","Kasendorf","Käshofen","Kasseburg","Kasseedorf","Kassel","Kassow","Kastel-Staadt","Kastellaun","Kastl","Kastorf","Katharinenheerd","Katlenburg-Lindau","Kattendorf","Katzenbach","Katzenelnbogen","Katzhütte","Katzow","Katzweiler","Katzwinkel","Katzwinkel (Sieg)","Kaub","Kauern","Kaufbeuren","Kaufering","Kaufungen","Kaulsdorf","Kausen","Kayhude","Kefenrod","Kehl","Kehlbach","Kehmstedt","Kehrig","Keidelheim","Keila","Kelberg","Kelbra (Kyffhäuser)","Kelheim","Kelkheim (Taunus)","Kell am See","Kella","Kellenbach","Kellenhusen (Ostsee)","Kellinghusen","Kellmünz a.d.Iller","Kelsterbach","Keltern","Kemberg","Kemmenau","Kemmern","Kemnath","Kemnitz","Kempen","Kempenich","Kempfeld","Kempten (Allgäu)","Kempter Wald","Kenn","Kentzlin","Kenz-Küstrow","Kenzingen","Keppeshausen","Kerben","Kerken","Kernen im Remstal","Kerpen (Eifel)","Kerpen","Kerschenbach","Kerzenheim","Kescheid","Kesfeld","Kesseling","Kesten","Kestert","Ketsch","Kettenhausen","Kettenheim","Kettenkamp","Kettershausen","Kettig","Ketzin/Havel","Kevelaer","Kickeshausen","Kiebitzreihe","Kiedrich","Kiefersfelden","Kiel","Kienberg","Kierspe","Kieselbronn","Kieve","Kiliansroda","Kindelbrück","Kindenheim","Kinderbeuern","Kinding","Kindsbach","Kinheim","Kinsau","Kinzenburg","Kipfenberg","Kippenheim","Kirburg","Kirch Jesar","Kirchanschöring","Kirchardt","Kirchbarkau","Kirchberg","Kirchberg (Hunsrück)","Kirchberg an der Iller","Kirchberg an der Jagst","Kirchberg an der Murr","Kirchberg i.Wald","Kirchbrak","Kirchdorf","Kirchdorf a.d.Amper","Kirchdorf a.Inn","Kirchdorf an der Iller","Kirchdorf i.Wald","Kirchehrenbach","Kircheib","Kirchen (Sieg)","Kirchendemenreuth","Kirchenlamitz","Kirchenpingarten","Kirchensittenbach","Kirchentellinsfurt","Kirchenthumbach","Kirchgandern","Kirchgellersen","Kirchhain","Kirchham","Kirchhaslach","Kirchheilingen","Kirchheim","Kirchheim am Neckar","Kirchheim am Ries","Kirchheim an der Weinstraße","Kirchheim b.München","Kirchheim i.Schw.","Kirchheim unter Teck","Kirchheimbolanden","Kirchhundem","Kirchlauter","Kirchlengern","Kirchlinteln","Kirchnüchel","Kirchroth","Kirchsahr","Kirchseelte","Kirchseeon","Kirchtimke","Kirchwald","Kirchwalsede","Kirchweidach","Kirchweiler","Kirchworbis","Kirchzarten","Kirchzell","Kirf","Kirkel","Kirn","Kirrweiler","Kirrweiler (Pfalz)","Kirsbach","Kirschkau","Kirschroth","Kirschweiler","Kirtorf","Kißlegg","Kisdorf","Kisselbach","Kissenbrück","Kissing","Kist","Kittendorf","Kittlitz","Kitzingen","Kitzscher","Klamp","Klanxbüll","Klappholz","Klausdorf","Klausen","Klein Barkau","Klein Belitz","Klein Bennebek","Klein Berßen","Klein Bünzow","Klein Gladebrügge","Klein Meckelsen","Klein Nordende","Klein Offenseth-Sparrieshoop","Klein Pampau","Klein Rheide","Klein Rogahn","Klein Rönnau","Klein Trebbow","Klein Upahl","Klein Vielen","Klein Wesenberg","Klein Wittensee","Klein Zecher","Klein-Winternheim","Kleinaitingen","Kleinblittersdorf","Kleinbockedra","Kleinbundenbach","Kleinebersdorf","Kleines Wiesental","Kleineutersdorf","Kleinfischlingen","Kleinfurra","Kleinheubach","Kleinich","Kleinkahl","Kleinkarlbach","Kleinlangenfeld","Kleinlangheim","Kleinmachnow","Kleinmaischeid","Kleinmölsen","Kleinneuhausen","Kleinniedesheim","Kleinostheim","Kleinrinderfeld","Kleinschwabhausen","Kleinsendelbach","Kleinsteinhausen","Kleinwallstadt","Klempau","Kleßen-Görne","Kletkamp","Klettbach","Klettgau","Kletzin","Kleve","Kliding","Klietz","Klingelbach","Klingenberg","Klingenberg a.Main","Klingenmünster","Klingenthal","Klink","Klinkrade","Klipphausen","Klixbüll","Klocksin","Kloster Lehnin","Kloster Tempzin","Kloster Veßra","Klosterkumbd","Klosterlechfeld","Klostermansfeld","Klotten","Klötze","Kludenbach","Kluis","Kluse","Klüsserath","Klütz","Kneese","Kneitlingen","Knetzgau","Knittelsheim","Knittlingen","Knopp-Labach","Knöringen","Knorrendorf","Knüllwald","Koberg","Kobern-Gondorf","Koblentz","Koblenz","Kobrow","Kochel a.See","Kodersdorf","Köditz","Ködnitz","Köfering","Kogel","Kohlberg","Köhn","Kolbermoor","Kolbingen","Kölbingen","Koldenbüttel","Kolitzheim","Kolkerheide","Kolkwitz/Golkojce","Kölleda","Kollig","Kollmar","Kollmoor","Kölln-Reisiek","Kollnburg","Köllnholz","Kollow","Kollweiler","Köln","Kolverath","Kommen","Köngen","Köngernheim","Königheim","Königs Wusterhausen","Königsau","Königsbach-Stein","Königsberg i.Bay.","Königsbronn","Königsbrück","Königsbrunn","Königsdorf","Königsee","Königseggwald","Königsfeld","Königsfeld im Schwarzwald","Königshain","Königshain-Wiederau","Königsheim","Königshügel","Königslutter am Elm","Königslutter","Königsmoor","Königsmoos","Königstein im Taunus","Königstein","Königstein/Sächs. Schw.","Königswalde","Königswartha / Rakecy","Königswinter","Konken","Könnern","Konnersreuth","Konradsreuth","Konstanz","Konz","Konzell","Kopp","Koppenwinder Forst","Korb","Korbach","Körborn","Korbußen","Kordel","Kördorf","Körle","Korlingen","Körner","Korntal-Münchingen","Kornwestheim","Körperich","Korschenbroich","Korswandt","Korweiler","Kößlarn","Kösching","Kosel","Koserow","Kospoda","Köthel","Köthen (Anhalt)","Kottenborn","Kottenheim","Kötterichen","Kottgeisering","Kottmar","Kottweiler-Schwanden","Kötz","Kotzen","Kotzenbüll","Köwerich","Koxhausen","Kraam","Krackow","Kradenbach","Kraftisried","Kraftsdorf","Kraftshofer Forst","Krähenberg","Kraiburg a.Inn","Kraichtal","Krailling","Krakow am See","Kramerhof","Kranenburg","Kranichfeld","Kranzberg","Kratzeburg","Kratzenburg","Krauchenwies","Krauschwitz i.d. O.L. / Krušwica","Krausnick-Groß Wasserburg","Krauthausen","Krautheim","Krautscheid","Krayenberggemeinde","Kreba-Neudorf / Chrjebja-Nowa Wjes","Krebeck","Krefeld","Kreien","Kreimbach-Kaulbach","Kreischa","Krembz","Kremitzaue","Kremmen","Kremmin","Krempdorf","Krempe","Krempel","Kremperheide","Krempermoor","Krems II","Kreßberg","Kressbronn am Bodensee","Kretz","Kretzschau","Kreuth","Kreuther Forst","Kreuzau","Kreuztal","Kreuzwertheim","Krickenbach","Kriebitzsch","Kriebstein","Kriegsfeld","Krien","Kriesow","Kriftel","Kritzmow","Kritzow","Krogaspe","Krokau","Krölpa","Krombach","Kronach","Kronau","Kronberg im Taunus","Kronburg","Kröning","Kronprinzenkoog","Kronsgaard","Kronshagen","Kronsmoor","Kronweiler","Kröpelin","Kropp","Kroppach","Kröppelshagen-Fahrendorf","Kroppen","Kröppen","Kroppenstedt","Kröslin","Krostitz","Krottelbach","Kröv","Kruchten","Kruckow","Kruft","Krugsdorf","Krukow","Krumbach (Schwaben)","Krummbek","Krümmel","Krummenau","Krummendeich","Krummendiek","Krummennaab","Krummesse","Krummhörn","Krummin","Krummwisch","Krumstedt","Krün","Krunkel","Krusenfelde","Krusenhagen","Krüzen","Kublank","Kubschütz / Kubšicy","Kuchelmiß","Kuchen","Kuckssee","Kuddewörde","Kuden","Kudensee","Kuhardt","Kühbach","Kuhfelde","Kuhlen-Wendorf","Kühlenthal","Kühlungsborn","Kühndorf","Kuhnhöfen","Kühren","Kuhs","Kühsen","Kuhstorf","Kükels","Küllstedt","Kulmain","Kulmbach","Kulpin","Külsheim","Külz (Hunsrück)","Kümbdchen","Kumhausen","Kummerfeld","Kümmernitztal","Kummerow","Kümmersbruck","Kundert","Kunreuth","Künzell","Künzelsau","Künzing","Kupferberg","Kupferzell","Kuppenheim","Küps","Kürnach","Kürnbach","Kürten","Kurtscheid","Kusel","Küssaberg","Küsten","Kusterdingen","Küstriner Vorland","Kutenholz","Kutzenhausen","Kutzleben","Kyffhäuserland","Kyllburg","Kyllburgweiler","Kyritz","Laaber","Laage","Laar","Laasdorf","Laatzen","Labenz","Laberweinting","Laboe","Lachen","Lachendorf","Ladbergen","Ladelund","Ladenburg","Laer","Lage","Lägerdorf","Lähden","Lahn","Lahnau","Lahnstein","Lahntal","Lahr","Lahr/Schwarzwald","Laichingen","Lalendorf","Lalling","Lam","Lambertsberg","Lambrecht (Pfalz)","Lambrechtshagen","Lambsborn","Lambsheim","Lamerdingen","Lammershagen","Lampaden","Lampertheim","Lampertswalde","Lamspringe","Lamstedt","Lancken-Granitz","Landau a.d.Isar","Landau in der Pfalz","Landensberg","Landesbergen","Landkern","Landolfshausen","Landrecht","Landsberg am Lech","Landsberg","Landsberied","Landscheid","Landscheide","Landshut","Landstuhl","Langballig","Langdorf","Langeln","Langelsheim","Langen","Langen (Hessen)","Langen Brütz","Langenaltheim","Langenargen","Langenau","Langenbach","Langenbach bei Kirburg","Langenbacher Forst","Langenberg","Langenbernsdorf","Langenbrettach","Langenburg","Langendorf","Langenenslingen","Langeneß","Langenfeld","Langenfeld (Rheinland)","Langenhagen","Langenhahn","Langenhorn","Langenlehsten","Langenleuba-Niederhain","Langenlonsheim","Langenmosen","Langenneufnach","Langenorla","Langenpreising","Langenprozeltener Forst","Langenscheid","Langenselbold","Langensendelbach","Langenthal","Langenweißbach","Langenwetzendorf","Langenwolschendorf","Langenzenn","Langeoog","Langerringen","Langerwehe","Langewahl","Langfurth","Langgöns","Langlingen","Langquaid","Langscheid","Langstedt","Langsur","Langwedel","Langweid a.Lech","Langweiler","Langwieden","Lanitz-Hassel-Tal","Lankau","Lanz","Lanze","Lappersdorf","Lärz","Lasbek","Lascheid","Lasel","Lassan","Lastrup","Latendorf","Lathen","Laubach","Lauben","Laubenheim","Laucha an der Unstrut","Lauchhammer","Lauchheim","Lauchringen","Lauda-Königshofen","Laudenbach","Laudert","Lauenau","Lauenbrück","Lauenburg/ Elbe","Lauenförde","Lauenhagen","Lauf","Lauf a.d.Pegnitz","Laufach","Laufamholzer Forst","Laufeld","Laufen","Laufenburg (Baden)","Laufersweiler","Lauffen am Neckar","Laugna","Lauingen (Donau)","Laumersheim","Lauperath","Laupheim","Laurenburg","Lauscha","Lauschied","Lausnitz b. Neustadt an der Orla","Laußig","Laußnitz","Lauta","Lautenbach","Lauter","Lauter-Bernsbach","Lauterach","Lauterbach","Lauterbach (Hessen)","Lauterecken","Lauterhofen","Lautersheim","Lauterstein","Lautert","Lautertal","Lautertal (Odenwald)","Lautertal (Vogelsberg)","Lautrach","Lautzenbrücken","Lautzenhausen","Lawalde","Lawitz","Lebach","Lebrade","Lebus","Lebusa","Lechbruck am See","Leck","Lederhose","Leegebruch","Leer (Ostfriesland)","Leese","Leezdorf","Leezen","Legau","Legde/Quitzöbel","Legden","Lehe","Lehesten","Lehmen","Lehmkuhlen","Lehmrade","Lehnstedt","Lehrberg","Lehre","Lehrensteinsfeld","Lehrte","Leibertingen","Leiblfing","Leichlingen (Rheinland)","Leidenborn","Leidersbach","Leienkaul","Leiferde","Leimbach","Leimen","Leimersheim","Leinach","Leinburg","Leinefelde-Worbis","Leinfelden-Echterdingen","Leingarten","Leiningen","Leinsweiler","Leinzell","Leipheim","Leipzig","Leisel","Leisnig","Leitzweiler","Leiwen","Leizen","Lelkendorf","Lemberg","Lembruch","Lemförde","Lemgo","Lemgow","Lemnitz","Lemwerder","Lengdorf","Lengede","Lengenbostel","Lengenfeld","Lengenwang","Lengerich","Lengfeld","Lenggries","Lenne","Lennestadt","Lenningen","Lensahn","Lenterode","Lentföhrden","Lenting","Lenzen (Elbe)","Lenzerwische","Lenzkirch","Leonberg","Leopoldshagen","Leopoldshöhe","Leopoldsreuter Wald","Letschin","Lettweiler","Leubsdorf","Leuchtenberg","Leun","Leuna","Leupoldsgrün","Leutenbach","Leutenberg","Leuterod","Leutersdorf","Leutershausen","Leutesdorf","Leutkirch im Allgäu","Levenhagen","Leverkusen","Lewitzrand","Lexgaard","Lich","Lichtenau","Lichtenberg","Lichtenberg/Erzgeb.","Lichtenborn","Lichtenfels","Lichtenstein","Lichtenstein/Sa.","Lichtentanne","Lichtenwald","Lichterfeld-Schacksdorf","Liebenau","Liebenburg","Liebenscheid","Liebenwalde","Lieberose","Liebschützberg","Liebshausen","Liebstadt","Liederbach am Taunus","Lieg","Lienen","Liepe","Liepgarten","Lierfeld","Lierschied","Ließem","Liesenich","Lieser","Lieth","Lietzen","Lietzow","Lilienthal","Limbach","Limbach-Oberfrohna","Limburg a. d. Lahn","Limburgerhof","Limeshain","Linau","Lind","Linda b. Weida","Lindach","Lindau","Lindau (Bodensee)","Lindberg","Linden","Lindenau","Lindenberg","Lindenberg i.Allgäu","Lindendorf","Lindenfels","Lindenkreuz","Lindenschied","Lindern (Oldenburg)","Lindetal","Lindewerra","Lindewitt","Lindholz","Lindhorst","Lindig","Lindlar","Lindow (Mark)","Lindwedel","Lingen (Ems)","Lingenfeld","Lingerhahn","Linkenbach","Linkenheim-Hochstetten","Linnich","Linsburg","Linsengericht","Linthe","Linz am Rhein","Lippersdorf-Erdmannsdorf","Lippetal","Lipporn","Lipprechterode","Lippstadt","Lirstal","Lisberg","Lissendorf","List auf Sylt","Litzendorf","Löbau","Lobbach","Löberschütz","Löbichau","Löbnitz","Löchgau","Lochum","Löcknitz","Lockstedt","Loddin","Lödla","Löf","Loffenau","Löffingen","Lohbarbek","Lohberg","Lohe-Föhrden","Lohe-Rickelshof","Lohfelden","Lohheide","Lohkirchen","Löhma","Lohmar","Lohme","Lohmen","Löhnberg","Lohne (Oldenburg)","Löhne","Lohnsfeld","Lohnweiler","Lohr a.Main","Lohra","Lohrheim","Lohsa / Laz","Loiching","Loissin","Loit","Loitsche-Heinrichsberg","Loitz","Loitzendorf","Lollar","Löllbach","Lollschied","Lommatzsch","Longen","Longkamp","Longuich","Löningen","Lonnerstadt","Lonnig","Lonsee","Lonsheim","Looft","Loop","Loose","Löptin","Lorch","Lörrach","Lorsch","Lorscheid","Lorup","Lörzweiler","Lösnich","Lossatal","Lößnitz","Loßburg","Losheim am See","Lotte","Lottorf","Lottstetten","Lötzbeuren","Löwenberger Land","Löwenstedt","Löwenstein","Loxstedt","Lübbecke","Lübben (Spreewald) / Lubin (Blota)","Lübbenau/Spreewald / Lubnjow/Blota","Lübberstedt","Lübberstorf","Lübbow","Lübeck","Lübesse","Lüblow","Lubmin","Lübow","Lübs","Lübstorf","Lübtheen","Lübz","Lüchow","Lüchow (Wendland)","Lucka","Luckaitztal","Luckau (Wendland)","Luckau","Luckenbach","Lückenburg","Luckenwalde","Luckow","Lüdenscheid","Lüder","Lüdersburg","Lüdersdorf","Lüdersfeld","Lüdershagen","Lüdinghausen","Ludwigsau","Ludwigsburg","Ludwigschorgast","Ludwigsfelde","Ludwigshafen am Rhein","Ludwigshöhe","Ludwigslust","Ludwigsstadt","Ludwigswinkel","Lüerdissen","Lug","Lugau/Erzgeb.","Lügde","Luhden","Luhe-Wildenau","Luhnstedt","Luisenthal","Lülsfeld","Lunden","Lünebach","Lüneburg","Lünen","Lünne","Lunow-Stolzenhagen","Lunzenau","Lupburg","Lürschau","Lüssow","Lustadt","Lütau","Lütetsburg","Lütjenburg","Lütjenholm","Lütjensee","Lütjenwestedt","Lütow","Lutter","Lutterbek","Lüttow-Valluhn","Lütz","Lützelbach","Lützen","Lutzerath","Lutzhorn","Lutzingen","Lützkampen","Lützow","Luxem","Lychen","Lykershausen","Maasen","Maasholm","Machern","Macken","Mackenbach","Mackenrode","Mackenrodt","Magdala","Magdeburg","Magstadt","Mahlberg","Mahlstetten","Mähren","Mähring","Maierhöfen","Maihingen","Maikammer","Mainaschaff","Mainbernheim","Mainburg","Mainhardt","Mainhausen","Mainleus","Mainstockheim","Maintal","Mainz","Maisach","Maisborn","Maitenbeth","Maitzborn","Malberg","Malbergweich","Malborn","Malchin","Malching","Malchow","Malente","Malgersdorf","Malk Göhren","Mallersdorf-Pfaffenberg","Malliß","Malsburg-Marzell","Malsch","Malschwitz / Malešecy","Malsfeld","Malterdingen","Mammelzen","Mammendorf","Mamming","Manching","Mandel","Mandelbachtal","Mandern","Manderscheid","Manhagen","Mannebach","Mannheim","Mannweiler-Cölln","Mansfeld","Mantel","Manteler Forst","Manubach","Marbach am Neckar","Marburg","March","Margetshöchheim","Mariaposching","Marienberg","Marienfels","Marienfließ","Marienhafe","Marienhausen","Marienheide","Marienmünster","Marienrachdorf","Mariental","Marienwerder","Maring-Noviand","Marisfeld","Mark","Markdorf","Markersdorf","Markgröningen","Märkisch Buchholz","Märkisch Linden","Märkisch Luch","Märkische Heide/Markojska Góla","Märkische Höhe","Markkleeberg","Marklkofen","Marklohe","Markneukirchen","Markranstädt","Markt Berolzheim","Markt Bibart","Markt Einersheim","Markt Erlbach","Markt Indersdorf","Markt Nordheim","Markt Rettenbach","Markt Schwaben","Markt Taschendorf","Markt Wald","Marktbergel","Marktbreit","Marktgraitz","Marktheidenfeld","Marktl","Marktleugast","Marktleuthen","Marktoberdorf","Marktoffingen","Marktredwitz","Marktrodach","Marktschellenberg","Marktschorgast","Marktsteft","Marktzeuln","Markvippach","Marl","Marloffstein","Marlow","Marne","Marnerdeich","Marnheim","Maroldsweisach","Marolterode","Maroth","Marpingen","Marquartstein","Marsberg","Marschacht","Martensrade","Martfeld","Marth","Martinlamitzer Forst-Nord","Martinlamitzer Forst-Süd","Martinroda","Martinsheim","Martinshöhe","Martinstein","Marxen","Marxheim","Marxzell","Marzhausen","Marzling","Masburg","Maselheim","Massen-Niederlausitz","Massenbachhausen","Masserberg","Massing","Maßbach","Maßweiler","Mastershausen","Masthorn","Matzenbach","Matzerath","Mauchenheim","Mauden","Mauel","Mauer","Mauern","Mauerstetten","Maulbronn","Maulburg","Mauschbach","Mauth","Mauther Forst","Maxdorf","Maxhütte-Haidhof","Maxsain","Mayen","Mayschoß","Mechelroda","Mechernich","Mechow","Mechtersen","Meckel","Meckenbach","Meckenbeuren","Meckenheim","Meckesheim","Medard","Meddersheim","Meddewade","Medebach","Medelby","Medlingen","Medow","Meeder","Meerane","Meerbeck","Meerbusch","Meerfeld","Meersburg","Meesiger","Meezen","Megesheim","Meggerdorf","Mehlbach","Mehlbek","Mehlingen","Mehlmeisel","Mehmels","Mehna","Mehren","Mehring","Mehrstetten","Meierhöfer Seite","Meiersberg","Meinborn","Meine","Meinersen","Meinerzhagen","Meineweh","Meinhard","Meinheim","Meiningen","Meißen","Meißenheim","Meißner","Meisburg","Meisenheim","Meitingen","Melbeck","Melchow","Meldorf","Melle","Mellenthin","Mellingen","Mellinghausen","Mellrichstadt","Mellrichstadter Forst","Melsbach","Melsdorf","Melsungen","Melz","Memmelsdorf","Memmingen","Memmingerberg","Menden (Sauerland)","Mendig","Mengen","Mengerschied","Mengerskirchen","Mengkofen","Menningen","Menslage","Menzendorf","Meppen","Merching","Merchweiler","Merdingen","Merenberg","Mering","Merkelbach","Merkendorf","Merklingen","Merlscheid","Mermuth","Merschbach","Merseburg","Mertendorf","Mertesdorf","Mertesheim","Mertingen","Mertloch","Merxhausen","Merxheim","Merzalben","Merzdorf","Merzen","Merzenich","Merzhausen","Merzig","Merzkirchen","Merzweiler","Meßkirch","Meßstetten","Meschede","Mescherin","Mesekenhagen","Mesenich","Mespelbrunn","Messel","Messenkamp","Messerich","Messingen","Mestlin","Metelen","Metelsdorf","Metten","Mettendorf","Mettenheim","Metterich","Mettingen","Mettlach","Mettmann","Mettweiler","Metzenhausen","Metzingen","Meudt","Meura","Meusebach","Meuselwitz","Meuspath","Meyenburg","Meyn","Michelau i.OFr.","Michelau i.Steigerwald","Michelbach","Michelbach (Westerwald)","Michelbach an der Bilz","Michelbuch","Michelfeld","Michelsneukirchen","Michelstadt","Michendorf","Mickhausen","Midlum","Miehlen","Mielkendorf","Miellen","Miesbach","Miesitz","Mietingen","Milda","Mildenau","Mildstedt","Millienhagen-Oebelitz","Milmersdorf","Milow","Milower Land","Miltach","Miltenberg","Mindelheim","Mindelstetten","Minden","Minderlittgen","Minfeld","Minheim","Mintraching","Mirow","Misselberg","Missen-Wilhams","Mistelbach","Mistelgau","Mistorf","Mittelangeln","Mittelbiberach","Mittelbrunn","Mitteleschenbach","Mittelfischbach","Mittelherwigsdorf","Mittelhof","Mittelneufnach","Mittelnkirchen","Mittelpöllnitz","Mittelreidenbach","Mittelsinn","Mittelsömmern","Mittelstenahe","Mittelstetten","Mittelstrimmig","Mittenaar","Mittenwald","Mittenwalde","Mitterfels","Mitterskirchen","Mitterteich","Mittweida","Mitwitz","Mixdorf","Möckern","Möckmühl","Mockrehna","Modautal","Mödingen","Moers","Mogendorf","Mögglingen","Möglingen","Mohlsdorf-Teichwolframsdorf","Möhnesee","Möhnsen","Möhrendorf","Mohrkirch","Moisburg","Molauer Land","Molbergen","Molfsee","Möllenbeck","Möllenhagen","Mölln","Molsberg","Molschleben","Mölschow","Mölsheim","Moltzow","Molzhain","Mömbris","Mömlingen","Mommenheim","Mönchberg","Mönchengladbach","Mönchgut","Mönchhagen","Mönchpfiffel-Nikolausrieth","Mönchsdeggingen","Mönchsroth","Mönchweiler","Monheim am Rhein","Monheim","Mönkeberg","Mönkebude","Mönkhagen","Mönkloh","Monreal","Monschau","Monsheim","Mönsheim","Monstab","Montabaur","Möntenich","Monzelfeld","Monzernheim","Monzingen","Moordiek","Moorenweis","Moorhusen","Moormerland","Moorrege","Moorweg","Moos","Moosach","Moosbach","Moosburg","Moosburg a.d.Isar","Moosinning","Moosthenning","Moraas","Morbach","Mörel","Mörfelden-Walldorf","Moringen","Moritzburg","Moritzheim","Mörlen","Mörlenbach","Mörnsheim","Morsbach","Mörsbach","Mörschbach","Morscheid","Morschen","Morschheim","Mörschied","Mörsdorf","Mörsfeld","Morshausen","Mörstadt","Mosbach","Mosbruch","Moschheim","Moselkern","Möser","Mossautal","Moßbach","Mössingen","Motten","Mottener Forst-Süd","Möttingen","Mötzing","Mötzingen","Moxa","Mözen","Much","Mucheln","Mücheln (Geiseltal)","Muchow","Mücka / Mikow","Mücke","Mückeln","Mudau","Müden (Aller)","Müden (Mosel)","Mudenbach","Mudersbach","Mudershausen","Mügeln","Muggensturm","Müglitztal","Mühbrook","Mühl Rosin","Mühlacker","Mühlau","Mühlberg/Elbe","Mühldorf a.Inn","Mühldorfer Hart","Mühlen Eichsen","Mühlenbach","Mühlenbarbek","Mühlenbecker Land","Mühlenberge","Mühlenfließ","Mühlenrade","Mühlental","Mühlhausen","Mühlhausen im Täle","Mühlhausen-Ehingen","Mühlhausen/Thüringen","Mühlheim am Main","Mühlheim an der Donau","Mühlingen","Mühlpfad","Mühltal","Muhr a.See","Mülbach","Mulda/Sa.","Muldenhammer","Muldestausee","Mulfingen","Mülheim an der Mosel","Mülheim an der Ruhr","Mülheim-Kärlich","Müllenbach","Müllheim im Markgräflerland","Müllrose","Mülsen","Münchberg","Müncheberg","Münchehofe","München","Münchenbernsdorf","Münchhausen","Münchsmünster","Münchsteinach","Münchwald","Münchweiler am Klingbach","Münchweiler an der Alsenz","Münchweiler an der Rodalb","Mundelsheim","Munderkingen","Mündersbach","Münk","Munkbrarup","Münnerstadt","Munningen","Münsing","Münsingen","Münster","Münster (Hessen)","Münster-Sarmsheim","Munster","Münsterappel","Münsterdorf","Münsterhausen","Münstermaifeld","Münstertal/Schwarzwald","Münzenberg","Murchin","Murg","Mürlenbach","Murnau a.Staffelsee","Murr","Murrhardt","Müsch","Müschenbach","Müssen","Mustin","Musweiler","Mutlangen","Mutterschied","Mutterstadt","Mützenich","Muxerath","Nabburg","Nachrodt-Wiblingwerde","Nachtsheim","Nack","Nackenheim","Nadrensee","Nagel","Nagold","Nahe","Nahrendorf","Naila","Nalbach","Namborn","Nandlstadt","Nannhausen","Nanzdietschweiler","Nasingen","Nassau","Nassenfels","Nastätten","Natendorf","Nattenheim","Nattheim","Nauen","Nauendorf","Nauheim","Naumburg (Saale)","Naumburg","Naundorf","Naunheim","Naunhof","Nauort","Naurath (Eifel)","Naurath (Wald)","Nauroth","Nausnitz","Nazza","Nebel","Nebelschütz / Njebjelcicy","Nebra (Unstrut)","Neckarbischofsheim","Neckargemünd","Neckargerach","Neckarsteinach","Neckarsulm","Neckartailfingen","Neckartenzlingen","Neckarwestheim","Neckarzimmern","Neddemin","Neef","Neenstetten","Neetze","Neetzka","Neetzow-Liepen","Negenborn","Negenharrie","Negernbötel","Nehms","Nehmten","Nehren","Neichen","Neidenbach","Neidenfels","Neidenstein","Neidlingen","Neiße-Malxetal/Dolina Nysa-Malksa","Neißeaue","Neißemünde","Neitersen","Nellingen","Nemsdorf-Göhrendorf","Nenndorf","Nennhausen","Nennslingen","Nentershausen","Nerdlen","Nerenstetten","Neresheim","Neritz","Neroth","Nersingen","Nerzweiler","Neschwitz / Njeswacidlo","Nesse-Apfelstädt","Nesselwang","Nessetal","Netphen","Nettelsee","Nettersheim","Nettetal","Netzbach","Netzschkau","Neu Boltenhagen","Neu Darchau","Neu Duvenstedt","Neu Gülze","Neu Kaliß","Neu Kosenow","Neu Poserin","Neu Wulmstorf","Neu Zauche/Nowa Niwa","Neu-Anspach","Neu-Bamberg","Neu-Eichenberg","Neu-Isenburg","Neu-Seeland/Nowa Jazorina","Neu-Ulm","Neubauer Forst-Nord","Neubauer Forst-Süd","Neuberend","Neuberg","Neubeuern","Neubiberg","Neubörger","Neubrandenburg","Neubrunn","Neubukow","Neubulach","Neuburg","Neuburg a.d.Donau","Neuburg a.d.Kammel","Neuburg a.Inn","Neuburg am Rhein","Neuching","Neudenau","Neudorf-Bornstein","Neudrossenfeld","Neuenbrook","Neuenburg am Rhein","Neuenbürg","Neuendeich","Neuendettelsau","Neuendorf","Neuendorf b. Elmshorn","Neuendorf-Sachsenbande","Neuengönna","Neuengörs","Neuenhagen bei Berlin","Neuenhaus","Neuenkirchen","Neuenkirchen-Vörden","Neuenmarkt","Neuenrade","Neuensalz","Neuensorger Forst","Neuenstadt am Kocher","Neuenstein","Neuental","Neuerburg","Neuerkirch","Neufahrn b.Freising","Neufahrn i.NB","Neufeld","Neufelderkoog","Neuffen","Neufra","Neufraunhofen","Neuhardenberg","Neuharlingersiel","Neuhaus (Oste)","Neuhaus a.d.Pegnitz","Neuhaus a.Inn","Neuhaus am Rennweg","Neuhäusel","Neuhausen","Neuhausen auf den Fildern","Neuhausen ob Eck","Neuhausen/Erzgeb.","Neuhausen/Spree / Kopance/Sprjewja","Neuheilenbach","Neuhemsbach","Neuhof","Neuhof a.d.Zenn","Neuhofen","Neuhütten","Neukalen","Neukamperfehn","Neukieritzsch","Neukirch","Neukirch/Lausitz","Neukirchen","Neukirchen b.Hl.Blut","Neukirchen b.Sulzbach-Rosenberg","Neukirchen vorm Wald","Neukirchen-Balbini","Neukirchen-Vluyn","Neukirchen/Erzgeb.","Neukirchen/Pleiße","Neukloster","Neulehe","Neuleiningen","Neuler","Neulewin","Neulingen","Neulußheim","Neumagen-Dhron","Neumark","Neumarkt i.d.OPf.","Neumarkt-Sankt Veit","Neumünster","Neunburg vorm Wald","Neundorf (bei Schleiz)","Neunhofer Forst","Neunkhausen","Neunkirchen","Neunkirchen a.Brand","Neunkirchen a.Sand","Neunkirchen am Potzberg","Neunkirchen-Seelscheid","Neuötting","Neupetershain/Nowe Wiki","Neupotz","Neureichenau","Neuried","Neuruppin","Neusalza-Spremberg","Neusäß","Neuschönau","Neuschoo","Neusitz","Neusorg","Neuss","Neustadt (Dosse)","Neustadt (Hessen)","Neustadt (Wied)","Neustadt a.d.Aisch","Neustadt a.d.Donau","Neustadt a.d.Waldnaab","Neustadt a.Main","Neustadt am Kulm","Neustadt am Rübenberge","Neustadt an der Orla","Neustadt an der Weinstraße","Neustadt b.Coburg","Neustadt in Holstein","Neustadt in Sachsen","Neustadt-Glewe","Neustadt/ Westerwald","Neustadt/Vogtl.","Neustetten","Neustrelitz","Neutraubling","Neutrebbin","Neuweiler","Neuwied","Neuwirtshauser Forst","Neuwittenbek","Neuzelle","Neverin","Neversdorf","Newel","Ney","Nickenich","Nidda","Niddatal","Nidderau","Nideggen","Nieblum","Niebüll","Nieby","Nieden","Niedenstein","Nieder Kostenz","Nieder-Hilbersheim","Nieder-Olm","Nieder-Wiesen","Niederahr","Niederaichbach","Niederalben","Niederalteich","Niederau","Niederaula","Niederbachheim","Niederbergkirchen","Niederbösa","Niederbreitbach","Niederbrombach","Niederburg","Niederdorf","Niederdorfelden","Niederdreisbach","Niederdürenbach","Niedere Börde","Niederelbert","Niederer Fläming","Niedererbach","Niedereschach","Niederfell","Niederfinow","Niederfischbach","Niederfrohna","Niederfüllbach","Niedergebra","Niedergeckler","Niedergörsdorf","Niederhambach","Niederhausen","Niederhausen an der Appel","Niederheimbach","Niederhofen","Niederhorbach","Niederhosenbach","Niederirsen","Niederkassel","Niederkirchen","Niederkirchen bei Deidesheim","Niederkrüchten","Niederkumbd","Niederlangen","Niederlauch","Niederlauer","Niedermohr","Niedermoschel","Niedermurach","Niedernberg","Niederneisen","Niedernhall","Niedernhausen","Niedernwöhren","Niederöfflingen","Niederorschel","Niederotterbach","Niederpierscheid","Niederraden","Niederrieden","Niederroßbach","Niedersayn","Niederscheidweiler","Niederschlettenbach","Niederschönenfeld","Niedersohren","Niederstadtfeld","Niederstaufenbach","Niederstedem","Niedersteinebach","Niederstetten","Niederstotzingen","Niedert","Niedertaufkirchen","Niedertiefenbach","Niedertrebra","Niederviehbach","Niederwallmenach","Niederwambach","Niederweiler","Niederweis","Niederwerrn","Niederwerth","Niederwiesa","Niederwinkling","Niederwörresbach","Niederwürschnitz","Niederzier","Niederzissen","Niefern-Öschelbronn","Nieheim","Niehl","Niemegk","Niemetal","Nienborstel","Nienburg (Saale)","Nienburg (Weser)","Nienbüttel","Niendorf bei Berkenthin","Niendorf/ Stecknitz","Nienhagen","Nienstädt","Nienwohld","Niepars","Niersbach","Nierstein","Niesgrau","Niesky","Nieste","Niestetal","Nievern","Nimritz","Nimshuscheid","Nimsreuland","Nindorf","Nister","Nister-Möhrendorf","Nisterau","Nisterberg","Nistertal","Nittel","Nittenau","Nittendorf","Nitz","Nobitz","Nochern","Nöda","Noer","Nohen","Nohfelden","Nohn","Nomborn","Nonnenhorn","Nonnenkloster","Nonnweiler","Norath","Norddeich","Norddorf auf Amrum","Norden","Nordendorf","Nordenham","Norderbrarup","Norderfriedrichskoog","Norderheistedt","Nordermeldorf","Norderney","Norderstedt","Norderwöhrden","Nordhackstedt","Nordhalben","Nordharz","Nordhastedt","Nordhausen","Nordheim","Nordheim a.Main","Nordheim v.d.Rhön","Nordhofen","Nordhorn","Nordkirchen","Nordleda","Nördlingen","Nordrach","Nordseeinsel Memmert","Nordsehl","Nordstemmen","Nordstrand","Nordwalde","Nordwestuckermark","Norheim","Norken","Norstedt","Nörten-Hardenberg","Nörtershausen","Northeim","Nortmoor","Nortorf","Nortrup","Nörvenich","Nossen","Nossendorf","Nossentiner Hütte","Nostorf","Nothweiler","Nottensdorf","Nottertal-Heilinger Höhen","Nottfeld","Nottleben","Nottuln","Notzingen","Nübbel","Nübel","Nüdlingen","Nufringen","Nümbrecht","Nünchritz","Nünschweiler","Nürburg","Nürnberg","Nürtingen","Nusbaum","Nusplingen","Nusse","Nustrow","Nußbach","Nußbaum","Nußdorf","Nußdorf a.Inn","Nußloch","Nüsttal","Nuthe-Urstromtal","Nuthetal","Nutteln","Nützen","Ober Kostenz","Ober-Flörsheim","Ober-Hilbersheim","Ober-Mörlen","Ober-Olm","Ober-Ramstadt","Oberahr","Oberalben","Oberammergau","Oberarnbach","Oberasbach","Oberau","Oberaudorf","Oberaula","Oberaurach","Oberbachheim","Oberbarnim","Oberbergkirchen","Oberbettingen","Oberbillig","Oberbodnitz","Oberboihingen","Oberbösa","Oberbrombach","Oberdachstetten","Oberderdingen","Oberdiebach","Oberding","Oberdischingen","Oberdolling","Oberdreis","Oberdürenbach","Obere Warnow","Oberehe-Stroheich","Oberelbert","Oberelsbach","Oberelz","Obererbach","Obererbach (Westerwald)","Oberfell","Oberfischbach","Obergeckler","Obergriesbach","Obergröningen","Obergünzburg","Obergurig / Hornja Hórka","Oberhaching","Oberhaid","Oberhambach","Oberharmersbach","Oberharz am Brocken","Oberhausen","Oberhausen an der Appel","Oberhausen an der Nahe","Oberhausen bei Kirn","Oberhausen-Rheinhausen","Oberheimbach","Oberheldrungen","Oberhof","Oberhonnefeld-Gierend","Oberhosenbach","Oberickelsheim","Oberirsen","Oberkail","Oberkirch","Oberkirn","Oberkochen","Oberkotzau","Oberkrämer","Oberlahr","Oberlangen","Oberlascheid","Oberlauch","Oberleichtersbach","Oberlungwitz","Obermaiselstein","Obermarchtal","Obermaßfeld-Grimmenthal","Obermeitingen","Obermichelbach","Obermoschel","Obernbreit","Obernburg a.Main","Oberndorf","Oberndorf a.Lech","Oberndorf am Neckar","Oberneisen","Oberneukirchen","Obernfeld","Obernheim","Obernheim-Kirchenarnbach","Obernhof","Obernholz","Obernkirchen","Obernzell","Obernzenn","Oberöfflingen","Oberoppurg","Oberostendorf","Oberotterbach","Oberottmarshausen","Oberpframmern","Oberpierscheid","Oberpleichfeld","Oberpöring","Oberraden","Oberreichenbach","Oberreidenbach","Oberreute","Oberried","Oberrieden","Oberriexingen","Oberrod","Oberroggenburger Wald","Oberroßbach","Oberrot","Oberroth","Oberscheidweiler","Oberscheinfeld","Oberschleißheim","Oberschlettenbach","Oberschneiding","Oberschöna","Oberschönegg","Oberschwarzach","Oberschweinbach","Obersimten","Obersinn","Obersöchering","Obersontheim","Oberstadion","Oberstadt","Oberstadtfeld","Oberstaufen","Oberstaufenbach","Oberstdorf","Oberstedem","Obersteinebach","Oberstenfeld","Oberstreit","Oberstreu","Obersulm","Obersülzen","Obersüßbach","Obertaufkirchen","Oberteuringen","Oberthal","Oberthulba","Obertiefenbach","Obertraubling","Obertrebra","Obertrubach","Obertshausen","Oberuckersee","Oberursel (Taunus)","Oberviechtach","Oberwallmenach","Oberwambach","Oberweid","Oberweiler","Oberweiler im Tal","Oberweiler-Tiefenbach","Oberweis","Oberwesel","Oberwiera","Oberwies","Oberwiesen","Oberwiesenthal","Oberwolfach","Oberwörresbach","Oberzent","Oberzissen","Obhausen","Obing","Obrigheim","Obrigheim (Pfalz)","Ochsenfurt","Ochsenhausen","Ochtendung","Ochtersum","Ochtrup","Ockenfels","Ockenheim","Ockfen","Ockholm","Odderade","Odelzhausen","Odenbach","Odenthal","Oderaue","Oderberg","Odernheim am Glan","Oderwitz","Odisheim","Oebisfelde-Weferlingen","Oechsen","Oederan","Oederquart","Oedheim","Oelde","Oelixdorf","Oelsberg","Oelsnitz/Erzgeb.","Oelsnitz/Vogtl.","Oer-Erkenschwick","Oerel","Oering","Oerlenbach","Oerlinghausen","Oersberg","Oersdorf","Oeschebüttel","Oesterdeichstrich","Oesterwurth","Oestrich-Winkel","Oettern","Oettersdorf","Oettingen i.Bay.","Oetzen","Oevenum","Oeversee","Offenau","Offenbach am Main","Offenbach an der Queich","Offenbach-Hundheim","Offenberg","Offenburg","Offenbüttel","Offenhausen","Offenheim","Offingen","Offstein","Ofterdingen","Ofterschwang","Oftersheim","Oggelshausen","Ohlenhard","Ohlsbach","Ohlstadt","Ohlweiler","Ohmbach","Ohmden","Ohne","Öhningen","Ohorn","Ohrdruf","Ohrenbach","Öhringen","Ohrum","Olbernhau","Olbersdorf","Ölbronn-Dürrn","Olching","Oldenborstel","Oldenburg (Oldenburg)","Oldenburg in Holstein","Oldenbüttel","Oldendorf","Oldendorf (Luhe)","Oldenhütten","Oldenswort","Oldersbek","Olderup","Oldsum","Olfen","Ollendorf","Öllingen","Ollmuth","Olmscheid","Olpe","Olsberg","Olsbrücken","Olsdorf","Ölsen","Olzheim","Omerz u. Roter Berg","Onsdorf","Opfenbach","Öpfingen","Oppach","Oppenau","Oppenheim","Oppenweiler","Oppershausen","Oppertshausen","Oppurg","Oranienbaum-Wörlitz","Oranienburg","Orbis","Orenhofen","Orfgen","Orlamünde","Orlenbach","Ormont","Ornbau","Orsfeld","Orsingen-Nenzingen","Ortenberg","Ortenburg","Ortrand","Oßling / Wóslink","Osann-Monzel","Osburg","Oschatz","Oschersleben (Bode)","Osdorf","Osing","Osloß","Osnabrück","Ostbevern","Osteel","Ostelsheim","Osten","Ostenfeld (Husum)","Ostenfeld (Rendsburg)","Oster-Ohrstedt","Osterberg","Osterbruch","Osterburg (Altmark)","Osterburken","Osterby","Ostercappeln","Ostereistedt","Osterfeld","Osterheide","Osterhever","Osterhofen","Osterholz-Scharmbeck","Osterhorn","Osternienburger Land","Osterode am Harz","Osterrade","Osterrönfeld","Osterspai","Osterstedt","Osterwald","Osterwieck","Osterzell","Ostfildern","Osthausen-Wülfershausen","Ostheim v.d.Rhön","Osthofen","Ostrach","Ostramondra","Ostrhauderfehn","Östringen","Ostritz","Ostrohe","Oststeinbek","Ötigheim","Ötisheim","Ottenbach","Ottenbüttel","Ottendorf","Ottendorf-Okrilla","Ottenhofen","Ottenhöfen im Schwarzwald","Ottensoos","Ottenstein","Otter","Otterbach","Otterberg","Otterfing","Otterndorf","Ottersberg","Ottersheim","Ottersheim bei Landau","Otterstadt","Ottersweier","Otterwisch","Otting","Ottobeuren","Ottobrunn","Ottrau","Ottweiler","Otzberg","Otzing","Ötzingen","Otzweiler","Ovelgönne","Overath","Owen","Owingen","Owschlag","Oy-Mittelberg","Oybin","Oyten","Padenstedt","Paderborn","Pähl","Pahlen","Painten","Paitzdorf","Palling","Palzem","Pampow","Panker","Panketal","Panschwitz-Kuckau / Pancicy-Kukow","Pantelitz","Panten","Pantenburg","Panzweiler","Papenburg","Papendorf","Papenhagen","Pappenheim","Parchim","Parchtitz","Parkstein","Parkstetten","Parsau","Parsberg","Parsteinsee","Partenheim","Partenstein","Partensteiner Forst","Parthenstein","Paschel","Pasewalk","Paska","Passade","Passau","Passee","Passow","Pastetten","Patersberg","Patersdorf","Pätow-Steegen","Pattensen","Patzig","Paulinenaue","Paunzhausen","Pausa-Mühltroff","Päwesin","Pechbrunn","Peenehagen","Peenemünde","Peffingen","Pegau","Pegestorf","Pegnitz","Peine","Peissen","Peißenberg","Peiting","Peitz/Picnjo","Pellingen","Pellworm","Pelm","Pemfling","Penig","Penkow","Penkun","Pennigsehl","Pentling","Penzberg","Penzin","Penzing","Penzlin","Perach","Perasdorf","Perkam","Perl","Perlacher Forst","Perleberg","Perlesreut","Perlin","Perscheid","Pessin","Petersaurach","Petersberg","Petersdorf","Petershagen","Petershagen/Eggersdorf","Petershausen","Peterslahr","Peterswald-Löffelscheid","Pettendorf","Petting","Pettstadt","Peuschen","Pfaffen-Schwabenheim","Pfaffenhausen","Pfaffenhofen","Pfaffenhofen a.d.Glonn","Pfaffenhofen a.d.Ilm","Pfaffenhofen a.d.Roth","Pfaffenweiler","Pfaffing","Pfaffschwende","Pfakofen","Pfalzfeld","Pfalzgrafenweiler","Pfarrkirchen","Pfarrweisach","Pfatter","Pfedelbach","Pfeffelbach","Pfeffenhausen","Pferdingsleben","Pfinztal","Pfofeld","Pförring","Pforzen","Pforzheim","Pfreimd","Pfronstetten","Pfronten","Pfullendorf","Pfullingen","Pfungstadt","Philippsburg","Philippsheim","Philippsreut","Philippsreuter Wald","Philippsthal (Werra)","Picher","Pickließem","Piding","Pielenhofen","Piesport","Pillig","Pilsach","Pilsting","Pingelshagen","Pinneberg","Pinnow","Pintesfeld","Pinzberg","Pirk","Pirmasens","Pirna","Pirow","Pittenbach","Pittenhart","Plaaz","Plaidt","Planebruch","Planegg","Planetal","Plankenfels","Plankstadt","Plascheid","Plate","Platten","Plattenburg","Plattling","Plau am See","Plaue","Plauen","Plech","Pleckensteiner Wald","Pleckhausen","Pleidelsheim","Plein","Pleinfeld","Pleiskirchen","Pleisweiler-Oberhofen","Pleitersheim","Pleizenhausen","Pleß","Plessa","Plettenberg","Pleystein","Pliening","Pliezhausen","Plochingen","Plön","Plößberg","Plothen","Plötzkau","Plöwen","Plüderhausen","Plütscheid","Pluwig","Pockau-Lengefeld","Pöcking","Pocking","Podelzig","Pogeez","Poggensee","Pohl","Pöhl","Pohle","Pohlheim","Pohnsdorf","Poing","Pokrent","Polch","Pölchow","Pölich","Pölitz","Polle","Pollenfeld","Pollhagen","Polling","Polsingen","Pölzig","Polzow","Pommelsbrunn","Pommerby","Pommern","Pommersfelden","Pomster","Ponitz","Poppenbüll","Poppendorf","Poppenhausen","Poppenhausen (Wasserkuppe)","Poppenricht","Pörmitz","Pörnbach","Porta Westfalica","Pöschendorf","Poseritz","Pößneck","Pösing","Postau","Postbauer-Heng","Posterstein","Postfeld","Postlow","Postmünster","Potsdam","Pottenstein","Pöttmes","Pottum","Poxdorf","Poyenberg","Pracht","Prackenbach","Pragsdorf","Prasdorf","Prath","Prebberede","Prebitz","Preetz","Preischeid","Preist","Prem","Premnitz","Prenzlau","Prerow","Pressath","Presseck","Pressig","Pretzfeld","Preußisch Oldendorf","Prezelle","Priborn","Prichsenstadt","Prien a.Chiemsee","Priepert","Priesendorf","Priestewitz","Prinzenmoor","Prinzhöfte","Pripsleben","Prisdorf","Prislich","Prittriching","Pritzier","Pritzwalk","Probsteierhagen","Probstzella","Prohn","Pronsfeld","Pronstorf","Prosselsheim","Prötzel","Pruchten","Prüll","Prüm","Prümzurlay","Prutting","Püchersreuth","Puchheim","Pudagla","Puderbach","Pulheim","Pullach i.Isartal","Pullenreuth","Puls","Pulsnitz","Pünderich","Pupplinger Au","Pürgen","Puschendorf","Puschwitz / Bóšicy","Putbus","Putgarten","Putlitz","Püttlingen","Putzbrunn","Pyrbaum","Quakenbrück","Quarnbek","Quarnstedt","Quaschwitz","Quedlinburg","Queidersbach","Quendorf","Querenhorst","Querfurt","Quernheim","Quickborn","Quiddelbach","Quierschied","Quirnbach","Quirnbach/ Pfalz","Quirnheim","Quitzdorf am See / Kwetanecy pri jezoru","Raa-Besenbek","Rabel","Raben Steinfeld","Rabenau","Rabenholz","Rabenkirchen-Faulück","Rabenstein/Fläming","Räbke","Räckelwitz / Worklecy","Racksen","Rackwitz","Radbruch","Raddestorf","Rade","Rade b. Hohenwestedt","Rade b. Rendsburg","Radeberg","Radebeul","Radeburg","Radevormwald","Radibor / Radwor","Radolfzell am Bodensee","Raesfeld","Ragow-Merz","Raguhn-Jeßnitz","Rahden","Rain","Rainau","Raisting","Raitenbuch","Ralbitz-Rosenthal / Ralbicy-Róžant","Ralingen","Ralswiek","Ramberg","Rambin","Ramerberg","Ramhusen","Ramin","Rammelsbach","Rammenau","Rammingen","Ramsau b.Berchtesgaden","Ramsen","Ramstedt","Ramstein-Miesenbach","Ramsthal","Randersacker","Randowtal","Rangendingen","Rangsdorf","Ranis","Rankwitz","Rannungen","Ransbach-Baumbach","Ranschbach","Ranstadt","Ransweiler","Rantrum","Rantzau","Rappin","Raschau-Markersbach","Rascheid","Rasdorf","Rastatt","Rastdorf","Rastede","Rastenberg","Rastorf","Rastow","Ratekau","Rathen","Rathenow","Rathjensdorf","Rathmannsdorf","Rathskirchen","Rathsweiler","Ratingen","Ratshausen","Rattelsdorf","Rattenberg","Rattenkirchen","Rattiszell","Ratzeburg","Ratzert","Rätzlingen","Raubach","Raubling","Rauda","Rauen","Rauenberg","Rauhenebrach","Raumbach","Raunheim","Rauschenberg","Rauschwitz","Rausdorf","Ravengiersburg","Ravensburg","Ravenstein","Raversbeuren","Rayerschied","Rech","Rechberghausen","Rechenberg-Bienenmühle","Rechlin","Rechtenbach","Rechtenstein","Rechtmehring","Rechtsupweg","Recke","Reckendorf","Reckenroth","Reckershausen","Recklinghausen","Reddelich","Redefin","Rednitzhembach","Redwitz a.d.Rodach","Reeßum","Rees","Reesdorf","Regen","Regensburg","Regenstauf","Regesbostel","Regis-Breitingen","Regnitzlosau","Rehau","Rehbach","Rehborn","Rehburg-Loccum","Rehden","Rehe","Reher","Rehfelde","Rehhorst","Rehling","Rehlingen","Rehlingen-Siersburg","Rehm-Flehde-Bargen","Rehna","Rehweiler","Reich","Reichartshausen","Reichelsheim (Odenwald)","Reichelsheim (Wetterau)","Reichenau","Reichenbach","Reichenbach am Heuberg","Reichenbach an der Fils","Reichenbach im Vogtland","Reichenbach-Steegen","Reichenbach/O.L.","Reichenberg","Reichenow-Möglin","Reichenschwand","Reichenwalde","Reichersbeuern","Reichertshausen","Reichertsheim","Reichertshofen","Reichling","Reichshof","Reichstädt","Reichsthal","Reichweiler","Reidenhausen","Reifenberg","Reiferscheid","Reiff","Reiffelbach","Reifferscheid","Reil","Reilingen","Reimerath","Reimershagen","Reimlingen","Reinbek","Reinfeld (Holstein)","Reinhardshagen","Reinhardtsdorf-Schöna","Reinheim","Reinholterode","Reinsberg","Reinsbüttel","Reinsdorf","Reinsfeld","Reinstädt","Reinstorf","Reipeldingen","Reipoltskirchen","Reisbach","Reischach","Reiskirchen","Reit im Winkl","Reitwein","Reitzenhain","Reken","Rellingen","Relsberg","Remagen","Remchingen","Remlingen-Semmenstedt","Remlingen","Remmels","Remptendorf","Remscheid","Remse","Remseck am Neckar","Remshalden","Renchen","Rendsburg","Rendswühren","Rengsdorf","Renkenberge","Rennau","Rennerod","Rennertshofen","Renningen","Renquishausen","Renthendorf","Rentweinsdorf","Reppenstedt","Rerik","Rethem (Aller)","Rethwisch","Retschow","Rettenbach","Rettenbach a.Auerberg","Rettenberg","Retterath","Rettersen","Rettershain","Rettert","Retzow","Retzstadt","Reudelsterz","Reurieth","Reußenköge","Reut","Reute","Reuth","Reuth b.Erbendorf","Reutlingen","Rhade","Rhauderfehn","Rhaunen","Rheda-Wiedenbrück","Rhede (Ems)","Rhede","Rheinau","Rheinbach","Rheinberg","Rheinböllen","Rheinbreitbach","Rheinbrohl","Rheine","Rheinfelden (Baden)","Rheinhausen","Rheinmünster","Rheinsberg","Rheinstetten","Rheinzabern","Rhens","Rheurdt","Rhinow","Rhodt unter Rietburg","Rhönblick","Rhumspringe","Ribbesbüttel","Ribnitz-Damgarten","Richtenberg","Rickenbach","Rickert","Rickling","Ried","Riedbach","Riede","Riedelberg","Rieden","Rieden am Forggensee","Riedenberg","Riedenburg","Riedenheim","Riederich","Riedering","Riedhausen","Riedlingen","Riedstadt","Riegel am Kaiserstuhl","Riegelsberg","Riegenroth","Riegsee","Riekofen","Rielasingen-Worblingen","Rieneck","Rieps","Riepsdorf","Riesa","Riesbürg","Rieschweiler-Mühlbach","Rieseby","Rieste","Riesweiler","Rietberg","Rietheim-Weilheim","Riethnordhausen","Rietschen / Recicy","Rietz-Neuendorf","Rietzneuendorf-Staakow","Rimbach","Rimpar","Rimsberg","Rimsting","Rinchnach","Ringe","Ringelai","Ringgau","Ringleben","Ringsberg","Ringsheim","Rinnthal","Rinteln","Rinzenberg","Riol","Rippershausen","Risum-Lindholm","Ritschenhausen","Ritterhude","Rittersdorf","Rittersheim","Ritzerau","Ritzerow","Rivenich","Riveris","Röbel/Müritz","Rochau","Rochlitz","Rockenberg","Rockenhausen","Rockeskyll","Röckingen","Rockstedt","Röckwitz","Rodalben","Rodder","Rodeberg","Rödelhausen","Rödelmaier","Rödelsee","Roden","Rodenäs","Rodenbach","Rodenbach bei Puderbach","Rodenbek","Rodenberg","Rödental","Röderaue","Röderland","Rödermark","Rödern","Rodershausen","Rödersheim-Gronau","Rodewald","Rodewisch","Rodgau","Roding","Rödinghausen","Roduchelstorf","Roes","Roetgen","Röfingen","Rogätz","Roggenburg","Roggendorf","Roggenstorf","Roggentin","Rögling","Rögnitz","Röhl","Rohlstorf","Rohr","Rohr i.NB","Rohrbach","Rohrberg","Rohrbrunner Forst","Rohrdorf","Rohrenfels","Röhrig","Röhrmoos","Röhrnbach","Rohrsen","Roigheim","Roklum","Röllbach","Rollshausen","Rollwitz","Rom","Römerberg","Römershager Forst-Nord","Römershager Forst-Ost","Römerstein","Römhild","Rommersheim","Rommerskirchen","Römnitz","Romrod","Römstedt","Rondeshagen","Ronneburg","Ronnenberg","Ronsberg","Ronshausen","Rorodt","Rossau","Roßbach","Roßbacher Forst","Roßdorf","Roßhaupten","Roßleben-Wiehe","Roßtal","Roßwein","Rosa","Rosbach v. d. Höhe","Roschbach","Rosche","Roscheid","Rosdorf","Roseburg","Rosenau","Rosenbach","Rosenbach/Vogtl.","Rosenberg","Rosendahl","Rosendorf","Rosenfeld","Rosengarten","Rosenheim","Rosenheim (Landkreis Altenkirchen)","Rosenkopf","Rosenow","Rosenthal am Rennsteig","Rosenthal-Bielatal","Rosenthal","Rositz","Roskow","Röslau","Rösrath","Rossin","Rossow","Rostock","Rot am See","Rot an der Rot","Rotenburg (Wümme)","Rotenburg a. d. Fulda","Rotenhain","Rötgesbüttel","Roth","Roth an der Our","Roth bei Prüm","Rötha","Rothemühl","Rothenbach","Röthenbach (Allgäu)","Röthenbach a.d.Pegnitz","Rothenbuch","Rothenbucher Forst","Rothenburg ob der Tauber","Rothenburg/O.L.","Rothenfels","Rothenklempenow","Rothenstein","Röthlein","Rothselberg","Rötsweiler-Nockenthal","Rott","Rott a.Inn","Rottach-Egern","Rottenacker","Röttenbach","Rottenbuch","Rottenburg a.d.Laaber","Rottenburg am Neckar","Rottendorf","Rotter Forst-Nord","Rotter Forst-Süd","Rotthalmünster","Röttingen","Rottweil","Rötz","Rövershagen","Roxheim","Rubenow","Rüber","Rubkow","Rückeroth","Rückersdorf","Rückersdorfer Forst","Rückholz","Rückweiler","Rudelzhausen","Rüdenau","Rüdenhausen","Ruderatshofen","Rudersberg","Rüdersdorf bei Berlin","Rüdershausen","Ruderting","Rüdesheim","Rüdesheim am Rhein","Rüdnitz","Rudolstadt","Rugendorf","Rügge","Rügland","Rühen","Ruhla","Ruhland","Ruhmannsfelden","Rühn","Ruhner Berge","Ruhpolding","Rühstädt","Ruhstorf a.d.Rott","Ruhwinkel","Rukieten","Rullstorf","Rülzheim","Rumbach","Rümmelsheim","Rümmingen","Rumohr","Rümpel","Runding","Runkel","Ruppach-Goldhausen","Ruppertsberg","Ruppertsecken","Ruppertshofen","Ruppertshüttener Forst","Ruppertsweiler","Ruppichteroth","Ruschberg","Rüscheid","Rüsselsheim am Main","Rüssingen","Rust","Rustenfelde","Rutesheim","Rüthen","Rüthnick","Ruthweiler","Rüting","Rutsweiler am Glan","Rutsweiler an der Lauter","Ruttersdorf-Lotschen","Saal","Saal a.d.Donau","Saal a.d.Saale","Saalburg-Ebersdorf","Saaldorf-Surheim","Saalfeld/Saale","Saalstadt","Saara","Saarbrücken","Saarburg","Saarlouis","Saarwellingen","Sachsen b.Ansbach","Sachsenhagen","Sachsenheim","Sachsenkam","Sachsenwald (Forstgutsbez.)","Saerbeck","Saffig","Sagard","Sahms","Sailauf","Sailaufer Forst","Salach","Salching","Saldenburg","Salem","Salgen","Sallgast","Salm","Salmtal","Salz","Salzatal","Salzbergen","Salzburg","Salzgitter","Salzhausen","Salzhemmendorf","Salzkotten","Salzwedel","Salzweg","Samerberg","Samern","Samtens","Sand a.Main","Sandau (Elbe)","Sandberg","Sandbostel","Sande","Sandersdorf-Brehna","Sandesneben","Sandhausen","Sangerhausen","Sanitz","Sankt Alban","Sankt Aldegund","Sankt Annen","Sankt Augustin","Sankt Englmar","Sankt Goar","Sankt Goarshausen","Sankt Johann","Sankt Julian","Sankt Katharinen","Sankt Katharinen (Landkreis Neuwied)","Sankt Margarethen","Sankt Martin","Sankt Michaelisdonn","Sankt Oswald","Sankt Oswald-Riedlhütte","Sankt Peter-Ording","Sankt Sebastian","Sankt Thomas","Sankt Wolfgang","Sargenroth","Sarlhusen","Sarmersbach","Sarmstorf","Sarnow","Sarow","Sarstedt","Sarzbüttel","Sasbach","Sasbach am Kaiserstuhl","Sasbachwalden","Sassen","Sassen-Trantow","Sassenberg","Sassenburg","Sassnitz","Saterland","Satow","Satteldorf","Sauensiek","Sauerlach","Sauerthal","Sauldorf","Saulgrub","Saulheim","Saustrup","Sauzin","Saxler","Sayda","Schaafheim","Schaalby","Schacht-Audorf","Schachtebich","Schackendorf","Schafflund","Schafstedt","Schäftlarn","Schalkau","Schalkenbach","Schalkenmehren","Schalkham","Schalkholz","Schalksmühle","Schallbach","Schallodenbach","Schallstadt","Schankweiler","Schapen","Schaprode","Scharbeutz","Scharfbillig","Scharnebeck","Schashagen","Schauenburg","Schauenstein","Schauerberg","Schaufling","Schauren","Schechen","Schechingen","Scheden","Scheer","Scheeßel","Schefflenz","Scheggerott","Scheibenberg","Scheibenhardt","Scheid","Scheidegg","Scheiditz","Scheidt","Scheinfeld","Scheitenkorb","Schelklingen","Schellenberger Forst","Schellerten","Schellhorn","Schellweiler","Schemmerhofen","Schenefeld","Schenkelberg","Schenkenberg","Schenkendöbern/Derbno","Schenkenzell","Schenklengsfeld","Schermbeck","Schernfeld","Scherstetten","Scheßlitz","Scheuerfeld","Scheuern","Scheuring","Scheyern","Schieder-Schwalenberg","Schieren","Schierensee","Schierling","Schiersfeld","Schiesheim","Schiffdorf","Schifferstadt","Schiffweiler","Schilda","Schildetal","Schillingen","Schillingsfürst","Schillsdorf","Schiltach","Schiltberg","Schimberg","Schindhard","Schinkel","Schiphorst","Schipkau","Schirgiswalde-Kirschau","Schirmitz","Schirnding","Schkeuditz","Schkölen","Schkopau","Schladen-Werla","Schladt","Schlagsdorf","Schlaitdorf","Schlammersdorf","Schlangen","Schlangenbad","Schlat","Schlaubetal","Schleching","Schlechtsart","Schlehdorf","Schleich","Schleid","Schleiden","Schleife / Slepo","Schleifreisen","Schleiz","Schlemmin","Schlepzig/Slopišca","Schlesen","Schleswig","Schlettau","Schleusegrund","Schleusingen","Schlichtenberger Wald","Schlichting","Schlieben","Schliengen","Schlier","Schlierbach","Schlierschied","Schliersee","Schlitz","Schlöben","Schloen-Dratow","Schloß Holte-Stukenbrock","Schloßböckelheim","Schloßvippach","Schlotfeld","Schluchsee","Schlüchtern","Schlüsselfeld","Schmalenberg","Schmalensee","Schmalfeld","Schmalkalden","Schmallenberg","Schmalstede","Schmatzin","Schmedeswurth","Schmeheim","Schmellerforst","Schmelz","Schmidgaden","Schmidmühlen","Schmidthachenbach","Schmiechen","Schmiedehausen","Schmieritz","Schmilau","Schmißberg","Schmitshausen","Schmitt","Schmitten im Taunus","Schmittweiler","Schmogrow-Fehrow/Smogorjow-Prjawoz","Schmölln-Putzkau","Schmölln","Schmorda","Schnabelwaid","Schnackenburg","Schnaitsee","Schnaittach","Schnaittenbach","Schnakenbek","Schnarup-Thumby","Schnaudertal","Schneckenhausen","Schneckenlohe","Schneeberg","Schnega","Schneizlreuth","Schnelldorf","Schneppenbach","Schneverdingen","Schnorbach","Schnürpflingen","Schoden","Schöffengrund","Schöfweg","Scholen","Schollbrunn","Schollene","Schöllkrippen","Schöllkrippener Forst","Schöllnach","Schömberg","Schömerich","Schonach im Schwarzwald","Schönaich","Schönau","Schönau (Pfalz)","Schönau a.d.Brend","Schönau a.Königssee","Schönau im Schwarzwald","Schönau-Berzdorf a. d. Eigen","Schönbach","Schönbeck","Schönbek","Schönberg","Schönberg (Holstein)","Schönborn","Schönbrunn","Schönbrunn i.Steigerwald","Schönbrunner Wald","Schönburg","Schöndorf","Schondorf am Ammersee","Schondra","Schönebeck (Elbe)","Schöneberg","Schöneck","Schöneck/Vogtl.","Schönecken","Schönefeld","Schöneiche bei Berlin","Schönenberg","Schönenberg-Kübelberg","Schönermark","Schönewalde","Schönewörde","Schönfeld","Schongau","Schöngeising","Schöngleina","Schönhagen","Schönhausen","Schönhausen (Elbe)","Schönheide","Schönhorst","Schöningen","Schönkirchen","Schönsee","Schönstedt","Schonstett","Schöntal","Schönthal","Schonungen","Schönwald","Schönwald im Schwarzwald","Schönwalde","Schönwalde am Bungsberg","Schönwalde-Glien","Schönwölkau","Schopfheim","Schopfloch","Schopp","Schöppenstedt","Schöppingen","Schöps","Schöpstal","Schorfheide","Schorndorf","Schornsheim","Schorssow","Schortens","Schossin","Schotten","Schraden","Schramberg","Schraplau","Schrecksbach","Schretstaken","Schriesheim","Schrobenhausen","Schrozberg","Schrum","Schuby","Schuld","Schulendorf","Schülldorf","Schüller","Schülp","Schülp b. Nortorf","Schülp b. Rendsburg","Schulzendorf","Schürdt","Schürensöhlen","Schuttertal","Schutterwald","Schüttorf","Schutz","Schutzbach","Schwaan","Schwaara","Schwabach","Schwabbruck","Schwabenheim an der Selz","Schwabhausen","Schwäbisch Gmünd","Schwäbisch Hall","Schwabmünchen","Schwabsoien","Schwabstedt","Schwaförden","Schwaig b.Nürnberg","Schwaigen","Schwaigern","Schwaikheim","Schwalbach","Schwalbach am Taunus","Schwall","Schwallungen","Schwalmstadt","Schwalmtal","Schwanau","Schwandorf","Schwanebeck","Schwanewede","Schwanfeld","Schwangau","Schwanheide","Schwanheim","Schwanstetten","Schwarme","Schwarmstedt","Schwartbuck","Schwarz","Schwarza","Schwarzach","Schwarzach a.Main","Schwarzach b.Nabburg","Schwarzatal","Schwarzbach","Schwarzburg","Schwarzen","Schwarzenbach","Schwarzenbach a.d.Saale","Schwarzenbach a.Wald","Schwarzenbek","Schwarzenberg/Erzgeb.","Schwarzenborn","Schwarzenbruck","Schwarzenfeld","Schwarzerden","Schwarzheide","Schwarzhofen","Schwasdorf","Schwebheim","Schwedelbach","Schwedeneck","Schwedt/Oder","Schwegenheim","Schweich","Schweickershausen","Schweigen-Rechtenbach","Schweighausen","Schweighofen","Schweindorf","Schweinfurt","Schweinschied","Schweisweiler","Schweitenkirchen","Schweix","Schwelm","Schwendi","Schwenningen","Schwentinental","Schwepnitz","Schweppenhausen","Schwerbach","Schwerin","Schweringen","Schwerinsdorf","Schwerstedt","Schwerte","Schwesing","Schwetzingen","Schwieberdingen","Schwielochsee/Gójacki Jazor","Schwielowsee","Schwienau","Schwifting","Schwindegg","Schwirzheim","Schwissel","Schwobfeld","Schwollen","Schwörstadt","Schwülper","Sebnitz","Seck","Seckach","Seddiner See","Seebach","Seeblick","Seeburg","Seedorf","Seefeld","Seeg","Seegebiet Mansfelder Land","Seehausen (Altmark)","Seehausen a.Staffelsee","Seeheim-Jugenheim","Seehof","Seekirch","Seeland","Seelbach","Seelbach (Westerwald)","Seelbach bei Hamm (Sieg)","Seelen","Seelingstädt","Seelitz","Seelow","Seelze","Seeon-Seebruck","Seesbach","Seesen","Seeshaupt","Seester","Seestermühe","Seeth","Seeth-Ekholt","Seevetal","Seewald","Seffern","Sefferweich","Seggebruch","Segnitz","Sehestedt","Sehlde","Sehlem","Sehlen","Sehmatal","Sehnde","Seibersbach","Seifen","Seiffen/Erzgeb.","Seifhennersdorf","Seinsfeld","Seinsheim","Seisla","Seitenroda","Seitingen-Oberflacht","Seiwerath","Selb","Selbach (Sieg)","Selbitz","Selchenbach","Selent","Selfkant","Seligenstadt","Selk","Selke-Aue","Sellerich","Sellin","Selm","Selmsdorf","Selpin","Selsingen","Selters (Taunus)","Selters (Westerwald)","Selzen","Sembach","Semberg","Semlow","Senden","Sendenhorst","Senftenberg/Zly Komorow","Sengenthal","Sengerich","Senheim","Sennfeld","Senscheid","Sensweiler","Serba","Serrig","Sersheim","Sessenbach","Sessenhausen","Seßlach","Seth","Setzingen","Seubersdorf i.d.OPf.","Seukendorf","Seulingen","Sevenig (Our)","Sevenig bei Neuerburg","Sexau","Seybothenreuth","Sibbesse","Sickerode","Sickte","Siebeldingen","Siebenbach","Siebenbäumen","Siebeneichen","Siedenbollentin","Siedenbrünzow","Siedenburg","Siefersheim","Siegbach","Siegburg","Siegelsbach","Siegen","Siegenburg","Siegsdorf","Siehdichum","Siek","Sielenbach","Siemz-Niendorf","Sien","Sienhachenbach","Sierksdorf","Sierksrade","Sierscheid","Siershahn","Siesbach","Sietow","Sieversdorf-Hohenofen","Sievershütten","Sieverstedt","Siggelkow","Sigmaringen","Sigmaringendorf","Sigmarszell","Silberstedt","Silbitz","Silz","Silzen","Simbach a.Inn","Simbach","Simmelsdorf","Simmerath","Simmern","Simmern/ Hunsrück","Simmersfeld","Simmershofen","Simmertal","Simmozheim","Simonsberg","Simonswald","Sindelfingen","Sindelsdorf","Singen (Hohentwiel)","Singhofen","Sinn","Sinntal","Sinsheim","Sinspelt","Sinzheim","Sinzig","Sinzing","Sippersfeld","Sipplingen","Sirksfelde","Sittensen","Sitters","Sitzendorf","Söchtenau","Soderstorf","Soest","Sögel","Sohland a. d. Spree","Söhlde","Sohren","Söhrewald","Sohrschied","Sölden","Solingen","Solkwitz","Sollerup","Solling (Landkreis Northeim)","Söllingen","Sollstedt","Sollwitt","Solms","Solnhofen","Soltau","Soltendieck","Sommerach","Sommerau","Sömmerda","Sommerhausen","Sommerkahl","Sommerland","Sommerloch","Sommersdorf","Sonderhofen","Sondershausen","Sondheim v.d.Rhön","Sonneberg","Sonneborn","Sönnebüll","Sonnefeld","Sonnen","Sonnenberg","Sonnenberg-Winnenberg","Sonnenbühl","Sonnenstein","Sonnewalde","Sonnschied","Sonsbeck","Sontheim","Sontheim an der Brenz","Sonthofen","Sontra","Soos","Sophienhamm","Sören","Sörgenloch","Sörth","Sörup","Sosberg","Sottrum","Soyen","Spabrücken","Spahnharrenstätte","Spaichingen","Spall","Spalt","Spangdahlem","Spangenberg","Spantekow","Spardorf","Sparneck","Spatzenhausen","Spay","Spechbach","Speicher","Speichersdorf","Speinshart","Speinsharter Forst","Spelle","Spenge","Spesenroth","Spessart","Speyer","Spiegelau","Spiegelberg","Spiekeroog","Spiesen-Elversberg","Spiesheim","Spirkelbach","Splietsdorf","Sponheim","Sponholz","Spornitz","Spraitbach","Sprakebüll","Sprakensehl","Spreenhagen","Spreetal / Sprjewiny Dol","Spreewaldheide/Blosanska Góla","Spremberg/Grodk","Sprendlingen","Springe","Sprockhövel","Sprötau","St. Blasien","St. Egidien","St. Georgen im Schwarzwald","St. Ingbert","St. Johann","St. Leon-Rot","St. Märgen","St. Peter","St. Wendel","St.Bernhard","St.Gangloff","Stäbelow","Stade","Stadecken-Elsheim","Stadelhofen","Stadland","Stadlern","Stadt Wehlen","Stadtallendorf","Stadtbergen","Stadthagen","Stadtilm","Stadtkyll","Stadtlauringen","Stadtlohn","Stadtoldendorf","Stadtprozelten","Stadtroda","Stadtsteinach","Stadum","Staffhorst","Stafstedt","Stahlberg","Stahlhofen","Stahlhofen am Wiesensee","Stahnsdorf","Staig","Stakendorf","Stallwang","Stammbach","Stammham","Stamsried","Standenbühl","Stangheck","Stapel","Stapelfeld","Starkenberg","Starkenburg","Starnberg","Starnberger See","Starzach","Staßfurt","Stauchitz","Staudach-Egerndach","Staudernheim","Staudt","Staufen im Breisgau","Staufenberg","Staven","Stavenhagen","Stavern","Stebach","Stechlin","Stechow-Ferchesar","Stedesand","Stedesdorf","Steenfeld","Steffeln","Steffenberg","Steffenshagen","Stegaurach","Stegen","Steigra","Steimbke","Steimel","Stein","Stein-Bockenheim","Stein-Neukirch","Stein-Wingert","Steina","Steinach","Steinacher Forst r.d.Saale","Steinachsrangen","Steinalben","Steinau","Steinau an der Straße","Steinbach","Steinbach (Taunus)","Steinbach a.Wald","Steinbach am Donnersberg","Steinbach am Glan","Steinbach-Hallenberg","Steinberg","Steinberg am See","Steinbergkirche","Steinborn","Steinburg","Steindorf","Steinebach an der Wied","Steinebach/ Sieg","Steineberg","Steinefrenz","Steinen","Steinenbronn","Steineroth","Steinfeld","Steinfeld (Oldenburg)","Steinfurt","Steingaden","Steinhagen","Steinhausen an der Rottum","Steinheim am Albuch","Steinheim an der Murr","Steinheim","Steinheuterode","Steinhöfel","Steinhöring","Steinhorst","Steinigtwolmsdorf","Steiningen","Steinkirchen","Steinmauern","Steinreich","Steinsberg","Steinsfeld","Steinweiler","Steinwenden","Steinwiesen","Steißlingen","Stelle","Stelle-Wittenwurth","Stelzenberg","Stemmen","Stemshorn","Stemwede","Stendal","Stepenitztal","Stephanskirchen","Stephansposching","Sterley","Sternberg","Sternenfels","Sterup","Stetten","Stetten am kalten Markt","Stettfeld","Steyerberg","Stiefenhofen","Stimpfach","Stinstedt","Stipsdorf","Stipshausen","Stockach","Stockelsdorf","Stockem","Stockhausen-Illfurth","Stockheim","Stöckse","Stocksee","Stockstadt a.Main","Stockstadt am Rhein","Stockum-Püschen","Stödtlen","Stoetze","Stoffenrieder Forst","Stolberg (Rhld.)","Stolk","Stollberg/Erzgeb.","Stollbergerforst","Stolpe","Stolpe an der Peene","Stolpe auf Usedom","Stolpen","Stoltebüll","Stoltenberg","Stolzenau","Storbeck-Frankendorf","Stördorf","Störkathen","Storkow (Mark)","Störnstein","Stößen","Stötten a.Auerberg","Stöttwang","Straelen","Strahlungen","Stralendorf","Stralsund","Strande","Straßberg","Straßenhaus","Straßkirchen","Straßlach-Dingharting","Strasburg (Uckermark)","Straubenhardt","Straubing","Straufhain","Straupitz (Spreewald)/Tšupc (Blota)","Strausberg","Straußfurt","Strehla","Streithausen","Strickscheid","Striegistal","Strohkirchen","Strohn","Stromberg","Strotzbüsch","Strübbel","Struckum","Strukdorf","Strullendorf","Struppen","Strüth","Struvenhütten","Struxdorf","Stubben","Stubbendorf","Stubenberg","Stüdenitz-Schönermark","Stuer","Stühlingen","Stuhr","Stulln","Stürzelbach","Stutensee","Stuttgart","Stützengrün","Stuvenborn","Südbrookmerland","Südeichsfeld","Süderau","Süderbrarup","Suderburg","Süderdeich","Süderdorf","Süderende","Süderfahrenstedt","Südergellersen","Süderhackstedt","Süderhastedt","Süderheistedt","Süderhöft","Süderholz","Süderlügum","Südermarsch","Südharz","Südheide","Südliches Anhalt","Südlohn","Südmüritz","Sudwalde","Sugenheim","Suhl","Suhlendorf","Sukow","Sukow-Levitzow","Sülfeld","Sulingen","Sülm","Sülstorf","Sulz am Neckar","Sulza","Sulzbach","Sulzbach (Taunus)","Sulzbach a.Main","Sulzbach an der Murr","Sulzbach-Laufen","Sulzbach-Rosenberg","Sulzbach/ Saar","Sulzbachtal","Sulzberg","Sulzburg","Sulzdorf a.d.Lederhecke","Sulzemoos","Sülzetal","Sulzfeld","Sülzfeld","Sulzfeld a.Main","Sulzfelder Forst","Sulzheim","Sulzthal","Sünching","Sundern (Sauerland)","Sundhagen","Sundhausen","Süpplingen","Süpplingenburg","Surberg","Surwold","Süsel","Süßen","Sustrum","Suthfeld","Swisttal","Sydower Fließ","Syke","Sylt","Syrgenstein","Taarstedt","Taben-Rodt","Tacherting","Taching a.See","Tackesdorf","Täferrot","Tagmersheim","Talheim","Talkau","Talling","Tambach-Dietharz/Thür. Wald","Tamm","Tangerhütte","Tangermünde","Tangstedt","Tann (Rhön)","Tann","Tanna","Tannenberg","Tännesberg","Tannhausen","Tannheim","Tantow","Tapfheim","Tappenbeck","Tappendorf","Tarbek","Tarmstedt","Tarnow","Tarp","Tasdorf","Tastungen","Tating","Tauberbischofsheim","Tauberrettersheim","Taucha","Tauche","Tauer/Turjej","Taufkirchen","Taufkirchen (Vils)","Taunusstein","Taura","Tautenburg","Tautendorf","Tautenhain","Tawern","Techelsdorf","Techentin","Tecklenburg","Tegau","Tegernheim","Tegernsee","Teichland/Gatojce","Teichwitz","Teisendorf","Teising","Teisnach","Teistungen","Teldau","Telgte","Tellig","Tellingstedt","Teltow","Temmels","Temmen-Ringenwalde","Temnitzquell","Temnitztal","Templin","Tengen","Teningen","Tensbüttel-Röst","Tensfeld","Teschenmoschel","Tespe","Tessin b. Boizenburg","Tessin","Testorf-Steinfort","Tetenbüll","Tetenhusen","Teterow","Tettau","Tettenweis","Tettnang","Teublitz","Teuchern","Teugn","Teunz","Teupitz","Teuschnitz","Teutschenthal","Thaden","Thaining","Thale","Thaleischweiler-Fröschen","Thalfang","Thalhausen","Thalheim/Erzgeb.","Thallichtenberg","Thallwitz","Thalmassing","Thalmässing","Thalwenden","Thandorf","Thannhausen","Thanstein","Tharandt","Thedinghausen","Theilenhofen","Theilheim","Theisbergstegen","Theisseil","Thelkow","Themar","Theres","Thermalbad Wiesenbad","Theuma","Thiendorf","Thierhaupten","Thierschneck","Thiersheim","Thierstein","Tholey","Thomasburg","Thomm","Thonhausen","Thörlingen","Thörnich","Thuine","Thulendorf","Thum","Thumby","Thundorf i.UFr.","Thüngen","Thüngersheim","Thür","Thürkow","Thurmansbang","Thurnau","Thyrnau","Tiddische","Tiefenbach","Tiefenbronn","Tiefenthal","Tielen","Tielenhemme","Timmaspe","Timmendorfer Strand","Tinningstedt","Tirpersdorf","Tirschenreuth","Tissa","Tiste","Titisee-Neustadt","Titting","Tittling","Tittmoning","Titz","Toddin","Todenbüttel","Todendorf","Todenroth","Todesfelde","Todtenweis","Todtmoos","Todtnau","Töging a.Inn","Tolk","Tömmelsdorf","Tönisvorst","Tonna","Tonndorf","Tönning","Töpen","Topfstedt","Toppenstedt","Torgau","Torgelow am See","Torgelow","Tornesch","Tostedt","Tosterglope","Tottleben","Traben-Trarbach","Trabitz","Train","Traisen","Traitsching","Tramm","Trappenkamp","Trappstadt","Trassem","Trassenheide","Traunreut","Traunstein","Trausnitz","Trautskirchen","Travenbrück","Travenhorst","Traventhal","Trebbin","Trebel","Treben","Trebendorf / Trjebin","Trebgast","Trebra","Trebsen/Mulde","Trebur","Trechtingshausen","Treffelstein","Treffurt","Treia","Treis-Karden","Tremsbüttel","Trendelburg","Trennewurth","Trent","Treplin","Treuchtlingen","Treuen","Treuenbrietzen","Triberg im Schwarzwald","Tribsees","Triebel/Vogtl.","Triefenstein","Trier","Trierscheid","Trierweiler","Triftern","Triglitz","Trimbs","Trimport","Trinwillershagen","Trippstadt","Triptis","Trittau","Trittenheim","Tröbitz","Tröbnitz","Tröchtelborn","Trochtelfingen","Trockenborn-Wolfersdorf","Trogen","Troisdorf","Trollenhagen","Tröndel","Trossin","Trossingen","Tröstau","Tröstauer Forst-Ost","Tröstauer Forst-West","Trostberg","Trulben","Trunkelsberg","Tschernitz/Cersk","Tschirn","Tübingen","Tuchenbach","Tülau","Tümlauer Koog","Tunau","Tuningen","Tuntenhausen","Türkenfeld","Türkheim","Turnow-Preilack/Turnow-Psiluk","Tussenhausen","Tüßling","Tutow","Tüttendorf","Tüttleben","Tuttlingen","Tutzing","Tützpatz","Twedt","Twist","Twistetal","Twistringen","Tyrlaching","Übach-Palenberg","Übereisenbach","Überherrn","Überlingen","Übersee","Ubstadt-Weiher","Uchte","Üchtelhausen","Uckerfelde","Ückeritz","Uckerland","Udenheim","Uder","Üdersdorf","Udestedt","Udler","Uebigau-Wahrenbrück","Ueckermünde","Uedem","Uehlfeld","Uehrde","Uelitz","Uelsby","Uelsen","Uelversheim","Uelvesbüll","Uelzen","Uersfeld","Ueß","Uetersen","Uettingen","Uetze","Uffenheim","Uffing a.Staffelsee","Uhingen","Uhldingen-Mühlhofen","Uhler","Ühlingen-Birkendorf","Uhlstädt-Kirchhasel","Ulm","Ulmen","Ulmet","Ulrichstein","Ulsnis","Umkirch","Ummanz","Ummendorf","Ummern","Ummerstadt","Umpferstedt","Undeloh","Undenheim","Ungerhausen","Ungerhauser Wald","Unkel","Unkenbach","Unlingen","Unna","Unnau","Unsleben","Unstrut-Hainich","Unstruttal","Unterammergau","Unterbodnitz","Unterbreizbach","Unterdießen","Unterdietfurt","Unteregg","Untereisesheim","Unterensingen","Unterer Wald","Unterföhring","Untergriesbach","Untergruppenbach","Unterhaching","Unterjeckenbach","Unterkirnach","Unterleinleiter","Untermarchtal","Untermaßfeld","Untermeitingen","Untermerzbach","Untermünkheim","Unterneukirchen","Unterpleichfeld","Unterreichenbach","Unterreit","Unterroggenburger Wald","Unterroth","Unterschleißheim","Unterschneidheim","Unterschwaningen","Untershausen","Untersiemau","Unterspreewald","Unterstadion","Untersteinach","Unterthingau","Unterwachingen","Unterwaldhausen","Unterweißbach","Unterwellenborn","Unterwössen","Untrasried","Unzenberg","Upahl","Upgant-Schott","Uphusum","Uplengen","Uppershausen","Urbach","Urbar","Urleben","Urmersbach","Urmitz","Ursberg","Urschmitt","Ursensollen","Urspringen","Ürzig","Usch","Usedom","Userin","Usingen","Uslar","Ustersbach","Utarp","Utecht","Utendorf","Utersum","Utscheid","Uttenreuth","Uttenweiler","Üttfeld","Utting am Ammersee","Utzedel","Utzenfeld","Utzenhain","Utzerath","Üxheim","Vaale","Vaalermoor","Vacha","Vachdorf","Vachendorf","Vahlberg","Vahlbruch","Vahlde","Vaihingen an der Enz","Vallendar","Valley","Valwig","Varel","Varrel","Vastorf","Vaterstetten","Vechelde","Vechta","Veelböken","Veilsdorf","Veitsbronn","Veitshöchheim","Veitsrodt","Velbert","Velburg","Velden","Veldensteinerforst","Veldenz","Velen","Velgast","Vellahn","Vellberg","Vellmar","Velpke","Velten","Veltheim (Ohe)","Vendersheim","Venningen","Ventschow","Verchen","Verden (Aller)","Veringenstadt","Verl","Versmold","Vestenbergsgreuth","Vetschau/Spreewald / Wetošow/Blota","Vettelschoß","Vettweiß","Viechtach","Vielank","Vielbach","Vielitzsee","Vierden","Viereck","Viereth-Trunstadt","Vierherrenborn","Vierhöfen","Vierkirchen","Vierlinden","Viernheim","Viersen","Vilgertshofen","Villenbach","Villingen-Schwenningen","Villingendorf","Villmar","Vilsbiburg","Vilseck","Vilsheim","Vilshofen an der Donau","Vinningen","Viöl","Virneburg","Visbek","Visselhövede","Vlotho","Voerde (Niederrhein)","Vogelsang","Vogelsang-Warsin","Vogelsberg","Vögelsen","Vogt","Vogtareuth","Vogtei","Vogtsburg im Kaiserstuhl","Vohburg a.d.Donau","Vohenstrauß","Vöhl","Vöhrenbach","Vöhringen","Voigtsdahlum","Voigtsdorf","Volkach","Volkenschwand","Volkerode","Völkersweiler","Volkertshausen","Volkerzen","Volkesfeld","Völklingen","Volkmannsdorf","Volkmarsen","Vollburg","Vollersode","Vollersroda","Vollerwiek","Vollmersbach","Vollmershain","Vollmersweiler","Vollrathsruhe","Vollstedt","Völpke","Völschow","Volsemenhusen","Voltlage","Volxheim","Vorbach","Vorbeck","Vorderweidenthal","Vordorf","Vordorfer Forst","Vorra","Vörstetten","Vorwerk","Vreden","Vrees","Waabs","Waake","Waakirchen","Waal","Wabern","Wachau","Wachenheim","Wachenheim an der Weinstraße","Wachenroth","Wachstedt","Wachtberg","Wachtendonk","Wächtersbach","Wacken","Wackerow","Wackersberg","Wackersdorf","Waddeweitz","Wadern","Wadersloh","Wadgassen","Waffenbrunn","Wagenfeld","Wagenhausen","Wagenhoff","Wagersrott","Waghäusel","Waging a.See","Waginger See","Wahlbach","Wahlenau","Wahlhausen","Wahlheim","Wahlrod","Wahlstedt","Wahlstorf","Wahnwegen","Wahrenholz","Waiblingen","Waibstadt","Waidacher Forst","Waidhaus","Waidhofen","Waigandshain","Waigolshausen","Wain","Waischenfeld","Wakendorf I","Wakendorf II","Walchum","Wald","Wald-Michelbach","Waldachtal","Waldalgesheim","Waldaschaff","Waldaschaffer Forst","Waldböckelheim","Waldbreitbach","Waldbröl","Waldbronn","Waldbrunn","Waldbrunn (Westerwald)","Waldburg","Waldbüttelbrunn","Walddorfhäslach","Waldeck","Waldems","Waldenbuch","Waldenburg","Walderbach","Waldershof","Waldesch","Waldfensterer Forst","Waldfeucht","Waldfischbach-Burgalben","Waldgrehweiler","Waldhambach","Waldhäuserwald","Waldheim","Waldhof-Falkenstein","Waldhufen","Waldkappel","Waldkirch","Waldkirchen","Waldkraiburg","Waldlaubersheim","Waldleiningen","Waldmohr","Waldmühlen","Waldmünchen","Waldorf","Waldrach","Waldrohrbach","Waldsassen","Waldsee","Waldshut-Tiengen","Waldsieversdorf","Waldsolms","Waldstetten","Waldthurn","Waldweiler","Walhausen","Walheim","Walkendorf","Walkenried","Walkertshofen","Walksfelde","Walldorf","Walldürn","Wallen","Wallenborn","Wallendorf","Wallenfels","Wallenhorst","Wallerfangen","Wallerfing","Wallersdorf","Wallersheim","Wallerstein","Wallertheim","Wallgau","Wallhalben","Wallhausen","Wallmenroth","Wallmerod","Wallsbüll","Wallscheid","Wallstawe","Walluf","Walow","Walpernhain","Walpertskirchen","Walschleben","Walsdorf","Walshausen","Walsheim","Walsleben","Walsrode","Waltenhausen","Waltenhofen","Walterschen","Waltersdorf","Waltershausen","Walting","Waltrop","Walzbachtal","Wanderup","Wandlitz","Wanfried","Wang","Wangelau","Wangelnstedt","Wangels","Wangen","Wangen im Allgäu","Wangerland","Wangerooge","Wankendorf","Wanna","Wannweil","Wanzleben-Börde","Wapelfeld","Warberg","Warburg","Wardenburg","Warder","Wardow","Waren (Müritz)","Warendorf","Warin","Warlitz","Warlow","Warmensteinach","Warmensteinacher Forst-Nord","Warmsen","Warmsroth","Warnau","Warngau","Warnkenhagen","Warnow","Warpe","Warrenzin","Warringholz","Warsow","Warstein","Wartenberg","Wartenberg-Rohrbach","Warthausen","Wartmannsroth","Warwerort","Wasbek","Wasbüttel","Wäschenbeuren","Wasenbach","Wassenach","Wassenberg","Wasserburg (Bodensee)","Wasserburg a.Inn","Wasserliesch","Wasserlosen","Wasserthaleben","Wassertrüdingen","Wasungen","Wathlingen","Wattenbek","Wattendorf","Wattenheim","Watzerath","Wawern","Waxweiler","Wechingen","Wechselburg","Weddelbrook","Weddingstedt","Wedel","Wedemark","Wedendorfersee","Weede","Weener","Wees","Weesby","Weeze","Wefensleben","Wegberg","Wegeleben","Wegscheid","Wehingen","Wehnde","Wehr","Wehrbleck","Wehretal","Wehrheim","Wehringen","Weibern","Weibersbrunn","Weichering","Weichs","Weida","Weiden","Weiden i.d.OPf.","Weidenbach","Weidenberg","Weidenhahn","Weidenstetten","Weidenthal","Weidhausen b.Coburg","Weiding","Weidingen","Weigendorf","Weigenheim","Weigler","Weihenzell","Weiherhammer","Weihmichl","Weikersheim","Weil","Weil am Rhein","Weil der Stadt","Weil im Schönbuch","Weilar","Weilbach","Weilburg","Weilen unter den Rinnen","Weiler","Weiler bei Bingen","Weiler bei Monzingen","Weiler-Simmerberg","Weilerbach","Weilersbach","Weilerswist","Weilheim","Weilheim an der Teck","Weilheim i.OB","Weilmünster","Weilrod","Weiltingen","Weimar (Lahn)","Weimar","Weinähr","Weinbach","Weinböhla","Weingarten (Baden)","Weingarten (Pfalz)","Weingarten","Weinheim","Weinolsheim","Weinsberg","Weinsheim","Weinstadt","Weira","Weissach","Weissach im Tal","Weißbach","Weißdorf","Weißenberg / Wóspork","Weißenborn","Weißenborn/Erzgeb.","Weißenbrunn","Weißenburg i.Bay.","Weißendorf","Weißenfels","Weißenhorn","Weißenohe","Weißensberg","Weißensee","Weißenstadt","Weißenstadter Forst-Nord","Weißenstadter Forst-Süd","Weißenthurm","Weißkeißel / Wuskidz","Weißwasser/O.L.","Weischlitz","Weisel","Weisen","Weisenbach","Weisendorf","Weisenheim am Berg","Weisenheim am Sand","Weiskirchen","Weismain","Weisweil","Weitefeld","Weitendorf","Weitenhagen","Weitersbach","Weitersborn","Weitersburg","Weiterstadt","Weitersweiler","Weitnau","Weitramsdorf","Welcherath","Welchweiler","Welden","Welgesheim","Welkenbach","Welle","Wellen","Wellendingen","Wellheim","Welling","Welmbüttel","Welschbillig","Welschenbach","Welschneudorf","Welt","Welterod","Weltersburg","Welver","Welzheim","Welzow/Wjelcej","Wembach","Wemding","Wendeburg","Wendelsheim","Wendelstein","Wenden","Wendisch Baggendorf","Wendisch Evern","Wendisch Rietz","Wendlingen am Neckar","Wendorf","Wendtorf","Weng","Wennbüttel","Wennigsen (Deister)","Wenningstedt-Braderup (Sylt)","Wensin","Wentorf (Amt Sandesneben)","Wentorf bei Hamburg","Wenzen","Wenzenbach","Wenzendorf","Wenzlow","Werbach","Werben (Elbe)","Werben/Wjerbno","Werda","Werdau","Werder","Werder (Havel)","Werdohl","Werdum","Werkhausen","Werl","Werlte","Wermelskirchen","Wermsdorf","Wernau (Neckar)","Wernberg-Köblitz","Wernburg","Werne","Werneck","Wernersberg","Werneuchen","Wernigerode","Werningshausen","Weroth","Werpeloh","Werra-Suhl-Tal","Wershofen","Wertach","Wertheim","Werther","Werther (Westf.)","Wertingen","Wesselburen","Wesselburener Deichhausen","Wesselburenerkoog","Wesseling","Wesseln","Wessobrunn","Weßling","Wesel","Weselberg","Wesenberg","Wesendorf","Wesertal","Weste","Westendorf","Westensee","Wester-Ohrstedt","Westerau","Westerborstel","Westerburg","Westerdeichstrich","Westergellersen","Westerheim","Westerhever","Westerholt","Westerholz","Westerhorn","Westerkappeln","Westermoor","Westerngrund","Westernohe","Westerrade","Westerrönfeld","Westerstede","Westerstetten","Westertimke","Westerwalsede","Westgreußen","Westhausen","Westheide","Westheim","Westheim (Pfalz)","Westhofen","Westoverledingen","Westre","Wethau","Wetschen","Wettenberg","Wetter (Hessen)","Wetter (Ruhr)","Wetterzeube","Wettin-Löbejün","Wettlingen","Wettringen","Wettrup","Wettstetten","Wetzlar","Wewelsfleth","Weyarn","Weyer","Weyerbusch","Weyhausen","Weyhe","Weyher in der Pfalz","Wichmar","Wickede (Ruhr)","Wickenrodt","Widdern","Wiebelsheim","Wieck a. Darß","Wied","Wiedemar","Wieden","Wiedenborstel","Wiedensahl","Wiedergeltingen","Wiefelstede","Wiegendorf","Wiehl","Wiek","Wielen","Wielenbach","Wiemersdorf","Wiemerstedt","Wiendorf","Wienhausen","Wiernsheim","Wierschem","Wiersdorf","Wiershop","Wiesau","Wiesbach","Wiesbaden","Wiesbaum","Wiesemscheid","Wiesen","Wiesenau","Wiesenaue","Wiesenbach","Wiesenbronn","Wiesenburg/Mark","Wiesener Forst","Wiesenfeld","Wiesenfelden","Wiesengrund/Lukojce","Wiesensteig","Wiesent","Wiesenthal","Wiesenthau","Wiesentheid","Wiesenttal","Wieseth","Wiesloch","Wiesmoor","Wiesthal","Wiesweiler","Wietmarschen","Wietze","Wietzen","Wietzendorf","Wiggensbach","Wilburgstetten","Wildau","Wildberg","Wildeck","Wildenberg","Wildenfels","Wildeshausen","Wildflecken","Wildpoldsried","Wildsteig","Wilgartswiesen","Wilhelmsburg","Wilhelmsdorf","Wilhelmsfeld","Wilhelmshaven","Wilhelmsthal","Wilhermsdorf","Wilkau-Haßlau","Willanzheim","Willebadessen","Willenscharen","Willich","Willingen","Willingen (Upland)","Willingshausen","Willmars","Willmenrod","Willmering","Willroth","Willstätt","Willwerscheid","Wilnsdorf","Wilsdruff","Wilsecker","Wilstedt","Wilster","Wilsum","Wilthen","Wiltingen","Wilzenberg-Hußweiler","Wimbach","Wimmelburg","Wimsheim","Wincheringen","Windach","Windberg","Windbergen","Windeby","Windeck","Windelsbach","Winden","Winden im Elztal","Windesheim","Windhagen","Windischeschenbach","Windischleuba","Windorf","Windsbach","Wingerode","Wingst","Winhöring","Winkel (Eifel)","Winkelbach","Winkelhaid","Winkelhofer Forst","Winkelsett","Winklarn","Winnemark","Winnen","Winnenden","Winnerath","Winnert","Winnigstedt","Winningen","Winnweiler","Winringen","Winseldorf","Winsen","Winsen (Aller)","Winsen (Luhe)","Winterbach","Winterbach (Pfalz)","Winterberg","Winterborn","Winterburg","Winterhausen","Winterlingen","Winterrieden","Winterscheid","Wintersheim","Winterspelt","Winterwerb","Wintrich","Winzer","Winzerwald","Wipfeld","Wipperfürth","Wippingen","Wirdum","Wirft","Wirfus","Wirges","Wirsberg","Wirscheid","Wirschweiler","Wissen","Wißmannsdorf","Wisch","Wischhafen","Wismar","Wistedt","Witsum","Wittbek","Wittdün auf Amrum","Wittelshofen","Witten","Wittenbeck","Wittenberg","Wittenberge","Wittenbergen","Wittenborn","Wittenburg","Wittendörp","Wittenförden","Wittenhagen","Witterda","Wittgert","Wittibreut","Wittichenau / Kulow","Wittighausen","Wittingen","Wittislingen","Wittlich","Wittlingen","Wittmar","Wittmoldt","Wittmund","Wittnau","Wittorf","Wittstock/Dosse","Witzeeze","Witzenhausen","Witzhave","Witzin","Witzleben","Witzmannsberg","Witzwort","Wöbbelin","Wobbenbüll","Woggersin","Wohlde","Wohltorf","Wohnste","Wohratal","Wöhrden","Wokuhl-Dabelow","Wolde","Woldegk","Woldert","Wolfach","Wolfegg","Wolfenbüttel","Wölferlingen","Wolferlohe","Wolfersdorf","Wölfersheim","Wolferstadt","Wolfertschwenden","Wolfhagen","Wolframs-Eschenbach","Wolfratshausen","Wolfratshauser Forst","Wolfsburg","Wolfschlugen","Wolfsegg","Wolfsheim","Wolfstein","Wolgast","Wolken","Wolkenstein","Wollbach","Wollbrandshausen","Wollershausen","Wollin","Wollmerath","Wöllstadt","Wöllstein","Wolmersdorf","Wölmersen","Wolmirsleben","Wolmirstedt","Wolnzach","Wolpertshausen","Wolpertswende","Wölpinghausen","Wolsdorf","Wolsfeld","Woltersdorf","Womrath","Wonfurt","Wonneberg","Wonsees","Wonsheim","Woppenroth","Woringen","Worms","Wörnersberg","Wörnitz","Worpswede","Wörrstadt","Wört","Worth","Wörth","Wörth a.d.Donau","Wörth a.d.Isar","Wörth a.Main","Wörth am Rhein","Wörthsee","Wrangelsburg","Wrestedt","Wriedel","Wriezen","Wrist","Wrixum","Wrohm","Wülfershausen a.d.Saale","Wülfrath","Wulfsen","Wulfsmoor","Wulften am Harz","Wulkenzin","Wülknitz","Wundersleben","Wünschendorf/Elster","Wunsiedel","Wunstorf","Wuppertal","Wurmannsquick","Wurmberg","Wurmlingen","Wurmsham","Würrich","Würselen","Wurster Nordseeküste","Wurzbach","Würzburg","Wurzen","Würzweiler","Wüschheim","Wust-Fischbeck","Wüstenrot","Wusterhausen/Dosse","Wusterhusen","Wustermark","Wusterwitz","Wüstheuterode","Wustrow","Wustrow (Wendland)","Wustvieler Forst","Wutach","Wutha-Farnroda","Wutöschingen","Wyhl am Kaiserstuhl","Wyk auf Föhr","Xanten","Zaberfeld","Zachenberg","Zahna-Elster","Zaisenhausen","Zandt","Zangberg","Zapel","Zapfendorf","Zarnewanz","Zarpen","Zarrendorf","Zarrentin am Schaalsee","Zechin","Zedlitz","Zehdenick","Zehna","Zehnhausen bei Rennerod","Zehnhausen bei Wallmerod","Zehrental","Zeil a.Main","Zeilarn","Zeiskam","Zeithain","Zeitlarn","Zeitlofs","Zeitz","Zell","Zell (Mosel)","Zell a.Main","Zell am Harmersbach","Zell im Fichtelgebirge","Zell im Wiesental","Zell unter Aichelberg","Zella-Mehlis","Zellertal","Zellingen","Zeltingen-Rachtig","Zemitz","Zemmer","Zempin","Zendscheid","Zenting","Zepelin","Zerbst/Anhalt","Zerf","Zernien","Zernitz-Lohm","Zerrenthin","Zerzabelshofer Forst","Zeschdorf","Zetel","Zettemin","Zettingen","Zettlitz","Zeulenroda-Triebes","Zeuthen","Zeven","Zichow","Zickhusen","Ziegendorf","Ziegenhain","Ziegenrück","Zielitz","Ziemetshausen","Zierenberg","Zierow","Ziertheim","Zierzow","Ziesar","Ziesendorf","Ziethen","Zilshausen","Ziltendorf","Zimmern","Zimmern ob Rottweil","Zimmern unter der Burg","Zimmernsupra","Zimmerschied","Zingst","Zinnowitz","Zirchow","Zirkow","Zirndorf","Zirzow","Zislow","Zittau","Zölkow","Zolling","Zöllnitz","Zörbig","Zorneding","Zornheim","Zöschingen","Zossen","Zotzenheim","Zschepplin","Zschopau","Zschorlau","Zückshuter Forst","Zülow","Zülpich","Zurow","Zusamaltheim","Züsch","Zusmarshausen","Züsow","Züssow","Zuzenhausen","Zweibrücken","Zweifelscheid","Zweiflingen","Zwenkau","Zwickau","Zwiefalten","Zwiesel","Zwingenberg","Zwönitz"],"nationalitaet":["afghanisch","ägyptisch","äquatorialguineisch","äthiopisch","albanisch","algerisch","amerikanisch","andorranisch","angolanisch","antiguanisch","argentinisch","armenisch","aserbaidschanisch","australisch","bahamaisch","bahrainisch","bangladeschisch","barbadisch","belarussisch","belgisch","belizisch","beninisch","bhutanisch","bolivianisch","bosnisch","botsuanisch","brasilianisch","britisch","bruneiisch","bulgarisch","burkinisch","burundisch","chilenisch","chinesisch","costa-ricanisch","dänisch","deutsch","dominicanisch","dominikanisch","dschibutisch","ecuadorianisch","eritreisch","estnisch","eswatinisch","fidschianisch","finnisch","französisch","gabunisch","gambisch","georgisch","ghanaisch","grenadisch","griechisch","guatemaltekisch","guineisch","guinea-bissauisch","guyanisch","haitianisch","herzegowinisch","honduranisch","indisch","indonesisch","irakisch","iranisch","irisch","isländisch","israelisch","italienisch","ivorisch","jamaikanisch","japanisch","jemenitisch","jordanisch","kapverdisch","kasachisch","katarisch","kenianisch","kirgisisch","kiribatisch","kolumbianisch","komorisch","kongolesisch","kosovarisch","kroatisch","kubanisch","kuwaitisch","laotisch","lesothisch","lettisch","libanesisch","liberianisch","libysch","liechtensteinisch","litauisch","lucianisch","luxemburgisch","madagassisch","malawisch","malaysisch","maledivisch","malisch","maltesisch","marokkanisch","marshallisch","mauretanisch","mauritisch","mazedonisch","mexikanisch","mikronesisch","moldauisch","monegassisch","mongolisch","montenegrinisch","mosambikanisch","myanmarisch","namibisch","nauruisch","nepalesisch","neuseeländisch","nicaraguanisch","niederländisch","nigrisch","nigerianisch","norwegisch","nordkoreanisch","omanisch","österreichisch","pakistanisch","palauisch","palästinensisch","panamaisch","papua-neuguineisch","paraguayisch","peruanisch","philippinisch","polnisch","portugiesisch","puerto-ricanisch","ruandisch","rumänisch","russisch","salomonisch","sambisch","samoanisch","san-marinesisch","são-toméisch","saudi-arabisch","schottisch","schwedisch","schweizerisch","senegalesisch","serbisch","seychellisch","sierra-leonisch","simbabwisch","singapurisch","slowakisch","slowenisch","somalisch","spanisch","sri-lankisch","südafrikanisch","sudanesisch","südsudanesisch","surinamisch","swasiländisch","syrisch","tadschikisch","tansanisch","thailändisch","timorisch","tibetisch","togoisch","tongaisch","tschadisch","tschechisch","tunesisch","türkisch","turkmenisch","tuvaluisch","taiwanisch","ugandisch","ukrainisch","ungarisch","uruguayisch","usbekisch","vanuatuisch","vatikanisch","venezolanisch","vietnamesisch","vincentisch","zentralafrikanisch","zyprisch"],"land":["Afghanistan","Ägypten","Albanien","Algerien","Andorra","Angola","Antigua und Barbuda","Äquatorialguinea","Argentinien","Armenien","Aserbaidschan","Äthiopien","Australien","Bahamas","Bahrain","Bangladesch","Barbados","Belarus","Belgien","Belize","Benin","Bhutan","Bolivien","Bosnien und Herzegowina","Botsuana","Brasilien","Brunei","Bulgarien","Burkina Faso","Burundi","Cabo Verde","Chile","China","Costa Rica","Côte d’Ivoire","Dänemark","Deutschland","Dominica","Dominikanische Republik","Dschibuti","Ecuador","El Salvador","Eritrea","Estland","Eswatini","Fidschi","Finnland","Frankreich","Gabun","Gambia","Georgien","Ghana","Grenada","Griechenland","Guatemala","Guinea","Guinea-Bissau","Guyana","Haiti","Honduras","Indien","Indonesien","Irak","Iran","Irland","Island","Israel","Italien","Jamaika","Japan","Jemen","Jordanien","Kambodscha","Kamerun","Kanada","Kasachstan","Katar","Kenia","Kirgisistan","Kiribati","Kolumbien","Komoren","Kongo, Demokratische Republik","Kongo, Republik","Korea, Demokratische Volksrepublik (Nordkorea)","Korea, Republik (Südkorea)","Kroatien","Kuba","Kuwait","Laos","Lesotho","Lettland","Libanon","Liberia","Libyen","Liechtenstein","Litauen","Luxemburg","Madagaskar","Malawi","Malaysia","Malediven","Mali","Malta","Marokko","Marshallinseln","Mauretanien","Mauritius","Mexiko","Mikronesien","Moldau","Monaco","Mongolei","Montenegro","Mosambik","Myanmar","Namibia","Nauru","Nepal","Neuseeland","Nicaragua","Niederlande","Niger","Nigeria","Nordmazedonien","Norwegen","Oman","Österreich","Osttimor","Pakistan","Palästina","Palau","Panama","Papua-Neuguinea","Paraguay","Peru","Philippinen","Polen","Portugal","Ruanda","Rumänien","Russland","Salomonen","Sambia","Samoa","San Marino","São Tomé und Príncipe","Saudi-Arabien","Schweden","Schweiz","Senegal","Serbien","Seychellen","Sierra Leone","Simbabwe","Singapur","Slowakei","Slowenien","Somalia","Spanien","Sri Lanka","St. Kitts und Nevis","St. Lucia","St. Vincent und die Grenadinen","Südafrika","Sudan","Südsudan","Suriname","Syrien","Tadschikistan","Tansania","Thailand","Togo","Tonga","Trinidad und Tobago","Tschad","Tschechien","Tunesien","Türkei","Turkmenistan","Tuvalu","Uganda","Ukraine","Ungarn","Uruguay","Usbekistan","Vanuatu","Vatikanstadt","Venezuela","Vereinigte Arabische Emirate","Vereinigte Staaten","Vereinigtes Königreich","Vietnam","Zentralafrikanische Republik","Zypern"],"titel":["Dr.","Dr. med.","Dr. phil.","Dr. rer. nat.","Dr.-Ing.","Prof.","Prof. Dr.","PD Dr.","B.A.","B.Sc.","M.A.","M.Sc.","Dipl.-Ing.","Dipl.-Kfm.","Staatsexamen (Lehramt)"],"geschlecht":["weiblich","männlich","divers","unbekannt"],"familienstand":["ledig","verheiratet","getrennt","geschieden","verwitwet","eingetragene Lebenspartnerschaft","aufgehobene Lebenspartnerschaft"],"anrede":["Sehr geehrte Damen und Herren","Sehr geehrte Frau","Sehr geehrter Herr","Hallo","Sehr geehrtes Team"],"religion":["buddhistisch","evangelisch (protestantisch)","hinduistisch","islamisch","jüdisch","ohne Religionszugehörigkeit / konfessionslos","orthodox (christlich-orthodox)","römisch-katholisch"]};
/* v162/v165: der eingebettete Auszug des Excel-Blattes „Daten" (oben) war bisher NUR dem
   Posteingang bekannt - im Stammdaten-Menü fehlten dieselben Werte. Statt eine fünfte Kopie
   anzulegen, wird der lange Rest hier an die kuratierte Kurzliste der Stammdaten angehängt: die im
   Betreuungsalltag häufigen Werte stehen oben, vollständig bleibt es trotzdem.
   v165 - NUTZERWUNSCH, wörtlich: „PLZ Gericht soll ebenso alle Postleitzahlen enthalten als
   Vorschlag wie die anderen Postleitzahlen-Felder auch!" Bis v164 blieben plz und ort hier bewusst
   außen vor, mit der Begründung, eine Postleitzahl sei kein Auswahlwert. Der Nutzer widerspricht:
   der Posteingang bot 27.614 Postleitzahlen an, das Stammdaten-Menü nichts - genau diese
   Ungleichheit war der gemeldete Fehler. Jetzt hängen beide an DERSELBEN Konstante.
   WARUM HIER UND NICHT IN stammdaten-suggest-v160: INBOX_DATEN_FALLBACK ist ein const auf
   Blockebene dieses Bausteins (Block 192); stammdaten-suggest-v160 ist Block 100 und läuft vorher,
   von dort ist die Konstante zur Ladezeit nicht erreichbar. Eine Kopie dort würde ~380 KB kosten
   UND einen zweiten Pflegeort schaffen - genau der Silo-Fehler, den v162 abgeräumt hat.
   Ein Hebel füllt sechs Schlüssel: sd_plz, sd_ort, ab_plz, ab_ort, ba_postal, ba_city.
   Die Zähigkeit langer Listen ist vorher abgestellt worden (fin-combo-v1 v165: Anzeigegrenze 200,
   Panel erst ab 2 Zeichen) - ohne diese Bremse stünde „PLZ Gericht" beim Antippen 143 ms. */
(function(){try{
  const s=window.__stammdatenSuggestions;if(!s)return;
  ['nationalitaet','land','plz','ort'].forEach(function(k){
    const kurz=Array.isArray(s[k])?s[k]:[];
    const voll=(typeof INBOX_DATEN_FALLBACK!=='undefined'&&Array.isArray(INBOX_DATEN_FALLBACK[k]))?INBOX_DATEN_FALLBACK[k]:[];
    if(!voll.length)return;
    const gesehen=new Set(kurz.map(v=>String(v).toLowerCase()));
    s[k]=kurz.concat(voll.filter(v=>!gesehen.has(String(v).toLowerCase())));
  });
  if(typeof window.__stammdatenSyncFinCombo==='function')window.__stammdatenSyncFinCombo();
}catch(_e){}})();
function inboxHiFachOpts(){try{const cat=(typeof ADDRESSBOOK_CATEGORIES!=='undefined'?ADDRESSBOOK_CATEGORIES:[]).find(c=>c&&c.id==='gesundheit');const r=(cat&&(cat.rolle||cat.roles))||[];return [...new Set(r.map(String))].sort((a,b)=>a.localeCompare(b,'de',{sensitivity:'base'}));}catch(_e){return [];}}
/* Serverseitige FinCombo-Schlüssel für Posteingangsfelder. Der Posteingang hatte diese Werte bisher
   in eigene <datalist>-Kopien umgewandelt. Dadurch griffen weder spätere Büro-Overrides noch die
   einheitliche Suche/Anzeige der zentralen Combobox. Nur Felder mit einem fachlich identischen,
   registrierten Katalog stehen hier; echte Freitexte bleiben bewusst frei. */
function inboxSectionFieldComboKey(section,key,fields){
  if(key==='category'){
    if(section==='handkasse'){
      const type=String((Array.isArray(fields)?fields:[]).find(f=>f&&f.path==='type')?.newValue||'').toLowerCase();
      return type==='einnahme'?'luIncomeCats':'luExpenseCats';
    }
    if(section==='assets.begin'||section==='assets.end')return'vaAssetCats';
    if(section==='assets.debtsBegin'||section==='assets.debtsEnd')return'vaDebtCats';
    if(section==='livelihood.income')return'luIncomeCats';
    if(section==='livelihood.expenses')return'luExpenseCats';
    if(section==='benefits')return'sd_benefits_kategorie';
  }
  if(section==='benefits'&&key==='benefitName')return'sd_sgb_leistung';
  if(section==='benefits'&&key==='basis')return'sd_sgb_grundlage';
  if(section==='benefits'&&key==='provider')return'sd_institution';
  if(key==='frequency'&&/^livelihood\./.test(section||''))return'luFreq';
  if(section==='livelihood.income'&&key==='provider')return'sd_institution';
  if(key==='status'&&section==='livelihood.expenses')return'luStatus';
  if(key==='field'&&section==='healthInfo.doctors')return'hiFach';
  if(section==='identifiers'&&key==='type')return'sd_idart';
  if(section==='identifiers'&&key==='status'){
    const type=String((Array.isArray(fields)?fields:[]).find(f=>f&&f.path==='type')?.newValue||'').toLowerCase();
    if(type.includes('aufenthaltstitel')||type.includes('aufenthaltsgestattung')||type.includes('duldung'))return'sd_aufenthaltsstatus';
    if(type.includes('beitragsservice')||type.includes('sozialverwaltungsstelle'))return'sd_beitragsstatus';
    return'sd_idstatus';
  }
  if(section==='insurances'&&key==='type')return'sd_versicherungsart';
  if(section==='banks'&&key==='type')return'sd_kontoart';
  if(section==='assetManagement'&&key==='type')return'sd_verfuegungsart';
  if(section==='assetManagement'&&key==='method')return'sd_verfuegungsweg';
  if(key==='institution'&&['insurances','banks','assets.begin','assets.end','assets.debtsBegin','assets.debtsEnd'].includes(section))return'sd_institution';
  if(section==='socialNetwork'){
    return({role:'sd_rolle',detail:'sd_rollendetail',salutation:'ab_salutation',title:'sd_titel',institution:'sd_institution',house:'sd_hausnummer',postal:'sd_plz',city:'sd_ort',status:'sd_status_sozialesnetzwerk'})[key]||'';
  }
  return'';
}
function inboxScalarFieldComboKey(path){
  return({
    'person.salutation':'sd_anrede','person.title':'sd_titel','person.gender':'sd_geschlecht',
    'person.maritalStatus':'sd_familienstand','person.nationality':'sd_nationalitaet','person.nationality2':'sd_nationalitaet',
    'person.birthPlace':'sd_ort','person.birthCountry':'sd_land','person.country':'sd_land','person.religion':'sd_religion',
    'person.house':'sd_hausnummer','person.houseNumber':'sd_hausnummer','person.houseLetter':'sd_hausbuchstabe',
    'person.postal':'sd_plz','person.postalCode':'sd_plz','person.city':'sd_ort','person.institution':'sd_institution',
    'care.authorityCity':'sd_ort','care.courtCity':'sd_ort','health.careLevel':'sd_pflegegrad',
    'health.disabilityDegree':'sd_gdb','health.valueStamp':'sd_wertmarke','healthInfo.bloodType':'sd_blutgruppe','accommodation.type':'sd_unterkunftsart',
    'accommodation.heating':'sd_heizung','accommodation.hotWaterPreparation':'sd_warmwasser'
  })[path]||'';
}
// Sortierte Optionen für ein Listen-Sektions-Feld (oder null, wenn keine Original-Combobox existiert).
// Quelle: window.__finComboData (kuratierte Listen der Fach-Module) – s. sd_*-Schlüssel.
function inboxSectionFieldOptions(section,key){
  if(key==='category'){
    if(section==='assets.begin'||section==='assets.end')return inboxFlattenCombo('vaAssetCats');
    if(section==='assets.debtsBegin'||section==='assets.debtsEnd')return inboxFlattenCombo('vaDebtCats');
    if(section==='livelihood.income')return inboxFlattenCombo('luIncomeCats');
    if(section==='livelihood.expenses')return inboxFlattenCombo('luExpenseCats');
    if(section==='benefits')return inboxFlattenCombo('sd_benefits_kategorie');
  }
  // Leistung/Rechtsgrundlage: dieselben Quellen wie im Stammdaten-Modul (STAMMDATEN_SUGGEST_MAP_V160
  // verdrahtet benefitName→sgb_leistung, basis→sgb_grundlage). Fehlten hier – Nutzerfund: „Feld
  // Leistung hat keine Vorschläge". Über inboxDatenSheetOpts, weil die Werte aus dem „Daten"-Blatt
  // kommen (Datenprüfung C32:C37/B32:B37 → Daten!A172:A233 bzw. A102:A108) und NICHT als sd_*-Liste
  // in __finComboData stehen, solange keine Mappe importiert wurde.
  if(section==='benefits'&&key==='benefitName')return inboxDatenSheetOpts('sgb_leistung');
  if(section==='benefits'&&key==='basis')return inboxDatenSheetOpts('sgb_grundlage');
  if(key==='frequency'&&/^livelihood\./.test(section||''))return INBOX_FREQ_OPTS;
  if(key==='status'&&section==='livelihood.expenses')return inboxFlattenCombo('luStatus');
  if(key==='field'&&section==='healthInfo.doctors')return inboxHiFachOpts();
  if(section==='insurances'&&key==='type')return inboxFlattenCombo('sd_versicherungsart');
  if(section==='banks'&&key==='type')return inboxFlattenCombo('sd_kontoart');
  if(section==='assetManagement'&&key==='type')return inboxFlattenCombo('sd_verfuegungsart');
  if(section==='assetManagement'&&key==='method')return inboxFlattenCombo('sd_verfuegungsweg');
  if(section==='socialNetwork'&&key==='role')return inboxFlattenCombo('sd_rolle');
  if(section==='socialNetwork'&&key==='detail')return inboxFlattenCombo('sd_rollendetail');
  if(section==='socialNetwork'&&key==='status')return inboxFlattenCombo('sd_status_sozialesnetzwerk');
  if(section==='socialNetwork'&&key==='postal')return inboxDatenSheetOpts('plz');
  if(section==='socialNetwork'&&key==='city')return inboxDatenSheetOpts('ort');
  return null;
}
// Sortierte Optionen für ein skalares Stammdatenfeld (oder null). WERTE aus dem „Daten"-Blatt der
// Stammdatenblatt-Arbeitsmappe (inboxDatenSheetOpts → window.__stammdatenSuggestions). Nur Geschlecht/
// Familienstand haben eine kleine feste Rückfalliste, Blutgruppe eine feste Liste (kein Datenblatt-Feld).
function inboxScalarFieldOptions(path){
  if(path==='person.title')return inboxDatenSheetOpts('titel');
  if(path==='person.gender'){const o=inboxDatenSheetOpts('geschlecht');return o.length?o:INBOX_GENDER_OPTS;}
  if(path==='person.maritalStatus'){const o=inboxDatenSheetOpts('familienstand');return o.length?o:INBOX_MARITAL_OPTS;}
  if(path==='person.nationality'||path==='person.nationality2')return inboxDatenSheetOpts('nationalitaet');
  if(path==='person.birthCountry'||path==='person.country')return inboxDatenSheetOpts('land');
  if(path==='person.religion')return inboxDatenSheetOpts('religion');
  if(path==='person.postal')return inboxDatenSheetOpts('plz');
  if(path==='person.city'||path==='care.authorityCity'||path==='care.courtCity')return inboxDatenSheetOpts('ort');
  if(path==='health.careLevel')return inboxFlattenCombo('sd_pflegegrad');
  if(path==='health.disabilityDegree')return inboxFlattenCombo('sd_gdb');
  if(path==='accommodation.type')return inboxFlattenCombo('sd_unterkunftsart');
  if(path==='accommodation.heating')return inboxFlattenCombo('sd_heizung');
  if(path==='accommodation.hotWaterPreparation')return inboxFlattenCombo('sd_warmwasser');
  if(path==='healthInfo.bloodType')return INBOX_BLOODTYPE_OPTS;
  return null;
}
// Original-Comboboxen für Kontakt-Felder (Adressbuch-Kategorien/Rollen/Anreden) und Genehmigungsart.
function inboxContactCategoryOpts(){try{return (typeof ADDRESSBOOK_CATEGORIES!=='undefined'?ADDRESSBOOK_CATEGORIES:[]).map(c=>c.label).filter(Boolean);}catch(_e){return [];}}
function inboxContactRoleOpts(){try{const set=new Set();(typeof ADDRESSBOOK_CATEGORIES!=='undefined'?ADDRESSBOOK_CATEGORIES:[]).forEach(c=>(c.rolle||[]).forEach(r=>r&&set.add(r)));return [...set].sort((a,b)=>a.localeCompare(b,'de',{sensitivity:'base'}));}catch(_e){return [];}}
function inboxContactSalutationOpts(){try{const set=new Set();(typeof ADDRESSBOOK_ANREDE_DEFAULT!=='undefined'?ADDRESSBOOK_ANREDE_DEFAULT:[]).forEach(a=>a&&set.add(a));(typeof ADDRESSBOOK_CATEGORIES!=='undefined'?ADDRESSBOOK_CATEGORIES:[]).forEach(c=>(Array.isArray(c.anrede)?c.anrede:[]).forEach(a=>a&&set.add(a)));return [...set];}catch(_e){return [];}}
// datalist-Fragment (list-Attribut + <datalist>) für ein Feld – leer, wenn keine Optionen.
function inboxDatalistFor(doc,i,key,opts){return inboxListRef(doc,i,key,opts||[]);}
// D42: Auswahllisten fuer „Bedarfe & Wille" – Quelle ist das Modul selbst (und damit die
// systemweit gepflegten Vorschlagslisten). Ist das Modul nicht geladen, bleiben es freie Felder.
function inboxGdpOptions(){
  try{
    const b=window.__goalDecisionPlanningBridge;
    const o=(b&&typeof b.options==='function')?b.options():null;
    return {areas:(o&&o.areas)||[],statuses:(o&&o.statuses)||[],priorities:(o&&o.priorities)||[]};
  }catch(_e){return {areas:[],statuses:[],priorities:[]};}
}
const INBOX_BENEFIT_FIELDS=[['category','Art'],['benefitName','Leistung'],['provider','Träger/Stelle'],['fileNumber','Aktenzeichen'],['applicationDate','Antragsdatum'],['validUntil','Gültig bis']];
const INBOX_INSURANCE_FIELDS=[['type','Art'],['institution','Versicherer/Kasse'],['number','Nummer'],['details','Details']];
// Baut die Standard-Feldliste (mit Labels) für eine Listen-Sektion – Vorbelegung fürs Hand-Formular.
function inboxSectionFieldRows(section){
  const defs=INBOX_SECTION_FIELDDEFS[section]||[];
  return defs.map(d=>({path:d[0],label:d[1],oldValue:'',newValue:'',type:d[2]||'text',options:d[3]||null}));
}
// SR-Vorschlag: Standardfelder (Neu-Schuld) fürs Hand-Formular.
function inboxSchuldFields(){return {glaeubiger:'',kategorie:'',aktenzeichen:'',hauptforderung:'',mahnkosten:'',bearbeitungskosten:'',prozesskosten:'',ratenhoehe:'',ratenintervall:'monatlich',status:'offen',forderungsbeginn:'',verwendungszweck:'',iban:'',bic:'',kontoinhaber:'',bankname:''};}
function inboxReadPath(obj,path){try{return String(path||'').split('.').reduce((o,k)=>(o==null?undefined:o[k]),obj)}catch(_e){return undefined}}
function inboxStammLabel(path){const e=INBOX_STAMM_CATALOG.find(x=>x[0]===path);return e?e[1]:path;}
// Kategorie eines skalaren Stammdaten-Pfads – für die gruppierte, durchsuchbare Feld-Combobox im
// Posteingang (ersetzt das lange flache Drop-Down „+ Stammdatenfeld wählen …").
function inboxStammCategory(path){
  if(path.startsWith('care.'))return 'Betreuungsverfahren';
  if(path.startsWith('health.')||path.startsWith('healthInfo.'))return 'Gesundheit';
  if(path.startsWith('accommodation.'))return 'Wohnen';
  if(path.startsWith('person.')){
    const addr=new Set(['street','house','houseLetter','postal','city','postbox','country','institution','email','address']);
    return addr.has(path.split('.')[1])?'Anschrift':'Person';
  }
  return 'Weitere';
}
// Optionen der Feld-Combobox: {path,cat,label,full='Kategorie · Label'} in Katalog-Reihenfolge
// (der Katalog ist bereits nach Kategorien geblockt → die Datalist erscheint gruppiert).
function inboxStammFieldOpts(){return INBOX_STAMM_CATALOG.map(([p,l])=>({path:p,cat:inboxStammCategory(p),label:l,full:inboxStammCategory(p)+' · '+l}));}
// Getippten/gewählten Text auf einen Pfad auflösen (volles „Kat · Label", reines Label oder Teil nach „·").
function inboxStammResolveField(text){
  const t=String(text||'').trim();if(!t)return '';
  const opts=inboxStammFieldOpts();
  let hit=opts.find(o=>o.full===t)||opts.find(o=>o.label===t);
  if(hit)return hit.path;
  const tail=t.includes('·')?t.split('·').pop().trim():t;
  hit=opts.find(o=>o.label===tail);
  return hit?hit.path:'';
}
// Snapshot der aktuellen Stammdaten + Kontakte des GEÖFFNETEN Falls für den Prompt (Vergleichsbasis).
// Ein Listeneintrag als kompakte Zeile: die kanonischen Felder der Sektion, nicht-leer, „ · "-verbunden.
function inboxSnapEntry(section,e){
  const keys=INBOX_SECTION_FIELDS[section]||[];
  return keys.map(k=>{const v=e&&e[k];return (v!=null&&String(v).trim())?String(v).trim():null;}).filter(Boolean).join(' · ');
}
// Token-Schutz: je Liste höchstens so viele Einträge in den Prompt. Gekürzte Listen werden AUSGEWIESEN –
// sonst hielte die KI eine abgeschnittene Liste für vollständig und schlüge Dubletten als „neu" vor.
const INBOX_SNAP_MAX=40;
function inboxSnapBlock(label,arr,fmt){
  const a=Array.isArray(arr)?arr.filter(Boolean):[];
  if(!a.length)return '';
  const shown=a.slice(0,INBOX_SNAP_MAX),rest=a.length-shown.length;
  const rows=shown.map((e,i)=>`  ${i}: ${fmt(e,i)}`).filter(r=>r.trim().length>3);
  if(!rows.length)return '';
  return `\n${label}:\n`+rows.join('\n')+(rest>0?`\n  … ${rest} weitere Einträge hier nicht gelistet (gekürzt)`:'');
}
/* Vergleichsbasis für die KI. Quelle ist state.caseData = der GEÖFFNETE Fall (nicht zwingend der Fall
   des analysierten Dokuments – der Prompt-Rumpf ist bewusst dokument-unabhängig, damit ihn Direkt- und
   JSON-Weg teilen). Deshalb wird der Fall hier NAMENTLICH genannt und die KI ausdrücklich angewiesen,
   die Basis bei einem abweichenden Dokument-Fall zu ignorieren. */
/* Vergleichsbasis-Cache je Fall-Bezeichnung: ein Lauf (auch „KI für alle") holt jeden Zielfall nur
   EINMAL vom Server statt je Dokument erneut. Vor jedem Lauf leeren, damit keine veralteten Falldaten
   in einen späteren Auftrag geraten. */
let inboxSnapCache=new Map();
/* Das BÜRO-GESAMTBILD wird je LAUF einmal gebaut, nicht je Dokument: bei der Sammel-Analyse ruft
   inboxAnalyzeCore je Dokument – ohne diesen Cache würden Kalender, Aufgaben und Adressbuch für jedes
   Dokument erneut geladen, obwohl der Block für alle identisch ist. Gecacht wird das PROMISE, und die
   Zuweisung passiert VOR dem ersten await (sonst bauen parallele Aufrufer doppelt; vgl. den
   Doppellade-Wächter im Unterschriften-Store, der genau an dieser Reihenfolge scheiterte). */
let inboxBueroCache=null;
let inboxDokuCache=new Map();
function inboxSnapCacheClear(){inboxSnapCache=new Map();inboxBueroCache=null;inboxDokuCache=new Map();}
/* Betreuungsverlauf eines Falls. Eigener Lesepfad, weil die Einträge NICHT in caseData liegen:
   online in der Tabelle case_doku_entries (GET /api/cases/:id/doku-entries → {entries}), lokal in
   caseData.documentationEntries. Ohne sie schlug die KI dokuEntries vor, ohne einen einzigen
   bestehenden Vorgang zu kennen – dieselbe Lücke wie zuvor bei Terminen/Aufgaben.
   Cache je Fall-Bezeichnung, geleert von inboxSnapCacheClear() (also je Klick frisch). */
async function inboxDokuFor(label){
  const l=String(label||'').trim();
  if(!l)return [];
  if(inboxDokuCache.has(l))return inboxDokuCache.get(l);
  let list=[];
  try{
    if(inboxIsLocal()){
      const cd=await inboxCaseDataFor({caseLabel:l});
      list=(cd&&Array.isArray(cd.documentationEntries))?cd.documentationEntries:[];
    }else{
      const caseId=await inboxResolveCaseId({caseLabel:l});
      const res=await fetch(`/api/cases/${encodeURIComponent(caseId)}/doku-entries`,{credentials:'same-origin'});
      list=res.ok?(((await res.json()).entries)||[]):[];
    }
  }catch(_e){list=[]}
  inboxDokuCache.set(l,list);
  return list;
}
/* KERN der fallunabhängigen Analyse: caseData des Falls, zu dem das DOKUMENT gehört – NICHT die des
   zufällig geöffneten Falls. Damit analysiert der Posteingang Post zu JEDEM Fall, ohne dass der Nutzer
   dorthin wechselt. Reihenfolge:
     1. Dokument gehört zum geöffneten Fall → live aus state (frischester Stand, auch ungespeichertes),
     2. LOKAL → window.caseRegistry: jeder Eintrag hält den VOLLEN State seines Falls (entry.state, s.
        updateActiveCaseSnapshot ~22640) → rein lesend, KEIN Fallwechsel (switchToCase) nötig,
     3. ONLINE → Zielfall über inboxResolveCaseId + GET /stammdaten (sd.data == caseData).
   Rückgabe null = keine Basis ermittelbar → der Aufrufer schreibt das EHRLICH in den Prompt, statt
   stillschweigend die Daten des falschen Falls mitzugeben. */
async function inboxCaseDataFor(doc){
  try{
    if(inboxDocIsOpenCase(doc))return (typeof state!=='undefined'&&state&&state.caseData)?state.caseData:null;
    const label=String(doc&&doc.caseLabel||'').trim();
    if(!label)return null;
    if(inboxSnapCache.has(label))return inboxSnapCache.get(label);
    let cd=null;
    if(inboxIsLocal()){
      // inboxCaseLabels() speist den Fall-Wähler lokal aus GENAU dieser Registry (~34098) → derselbe Schlüssel.
      const e=(window.caseRegistry||[]).find(x=>x&&String(x.label||'')===label);
      cd=(e&&e.state&&e.state.caseData)?e.state.caseData:null;
    }else{
      const caseId=await inboxResolveCaseId(doc);
      const sd=await (await fetch(`/api/cases/${encodeURIComponent(caseId)}/stammdaten`,{credentials:'same-origin'})).json();
      cd=(sd&&sd.data)?sd.data:null;
    }
    inboxSnapCache.set(label,cd);
    return cd;
  }catch(_e){return null}
}
/* Fall-Basis für EIN Dokument – von beiden KI-Wegen (Direkt + JSON) genutzt, damit sie nicht
   auseinanderlaufen. Seit dem BÜRO-GESAMTBILD normalerweise nur noch ein VERWEIS dorthin: die Daten
   jedes Falls stehen dort ohnehin schon, ein zweites Mal je Dokument wären sie bei 10 Dokumenten
   zehnfacher Ballast (und stünden nach dem Cache-Break, also jedes Mal neu bezahlt).
   ZWEI Fälle brauchen die Daten trotzdem inline, weil der Verweis sonst ins Leere zeigt:
     - der Fall ist ARCHIVIERT: inboxCaseLabels() filtert archivierte heraus (~34322), ein Dokument
       kann aber sehr wohl zu einem inzwischen archivierten Fall gehören,
     - die Fall-Liste war nicht ladbar (leerer Cache).
   Rückgabe '' = keine Basis ermittelbar → inboxBuildPrompt/-JobPayload sagen das dem Modell ehrlich. */
async function inboxDocSnapshot(doc){
  const label=String(doc&&doc.caseLabel||'').trim();
  const labels=Array.isArray(inboxCaseLabelsCache)?inboxCaseLabelsCache:[];
  if(!label)return `
Dieses Dokument ist noch KEINEM Fall zugeordnet. Bestimme den Fall (Feld caseLabel) anhand des BÜRO-GESAMTBILDS oben – vergleiche Namen, Aktenzeichen und Anschriften ALLER dort gelisteten Fälle – und nutze dann den Abschnitt „FALL: <Bezeichnung>" dieses Falls als Vergleichsbasis. Lässt sich kein Fall eindeutig bestimmen: caseLabel leer lassen, oldValue="" und KEIN mode="aenderung"/"loeschen" vorschlagen.`;
  if(labels.includes(label))return `
Die vorhandenen Daten dieses Falls stehen oben im BÜRO-GESAMTBILD unter „FALL: ${label}". Nutze GENAU diesen Abschnitt für oldValue, für die Entscheidung neu/aenderung/loeschen und für die Dublettenprüfung. Ordnest du das Dokument einem ANDEREN Fall zu (Feld caseLabel), gilt entsprechend dessen Abschnitt.`;
  const cd=await inboxCaseDataFor(doc);
  if(!cd)return '';
  const doku=await inboxDokuFor(label);
  return `
Hinweis: Der Fall „${label}" ist im BÜRO-GESAMTBILD oben NICHT gelistet (z. B. bereits archiviert). Seine Daten stehen deshalb hier:`+inboxStammSnapshot(cd,label,true,doku);
}
/* Die FAKTEN eines Falls als Text – REINE Funktion der übergebenen caseData, OHNE Überschrift. Bewusst
   KEIN Zugriff auf state oder die Modul-APIs des geöffneten Falls (__srListDebts u. a.): die lesen immer
   den offenen Fall und würden bei einem fremden Fall wieder den falschen Stand einspielen.
   Getrennt von der Überschrift, weil derselbe Rumpf an ZWEI Stellen gebraucht wird: einmal je Fall im
   BÜRO-GESAMTBILD (inboxBueroSnapshot) und einmal als Einzelfall-Basis (inboxStammSnapshot). */
function inboxCaseFacts(cd,dokuEntries){
  try{
    if(!cd||typeof cd!=='object')return '';
    const lines=INBOX_STAMM_CATALOG.map(([p,l])=>{const val=inboxReadPath(cd,p);return (val!=null&&String(val).trim())?`- ${l} (${p}): ${String(val).trim()}`:null;}).filter(Boolean);
    // Nur-Lesen-Fakten (s. INBOX_STAMM_READONLY): sichtbar für Zuordnung/Dublettenprüfung, aber KEIN
    // Ziel für stammdatenChanges – der Prompt sagt das unten ausdrücklich.
    const ro=INBOX_STAMM_READONLY.map(([p,l])=>{const v=inboxReadPath(cd,p);return (v!=null&&String(v).trim())?`- ${l} (${p}): ${String(v).trim()}`:null;}).filter(Boolean)
      .concat(INBOX_STAMM_READONLY_ARR.map(([p,l])=>{const v=inboxReadPath(cd,p);const a=Array.isArray(v)?v.filter(x=>String(x||'').trim()):[];return a.length?`- ${l} (${p}): ${a.join(', ')}`:null;}).filter(Boolean));
    const contacts=(Array.isArray(cd.contacts)?cd.contacts:[]).filter(c=>c&&!c.__merged).map(c=>{const nm=[c.firstName,c.lastName].filter(Boolean).join(' ')||c.institution||'';const r=c.role||c._category||'';return nm?`- ${nm}${r?' ('+r+')':''}`:null;}).filter(Boolean);
    const taskAreas=(cd.care&&Array.isArray(cd.care.taskAreaDetails)?cd.care.taskAreaDetails:[]).map(x=>({name:String(x&&x.name||'').trim(),c:!!(x&&x.consentReservation)})).filter(x=>x.name);
    let out='';
    if(lines.length)out+=`\n\nStammdaten (Vergleichsbasis für oldValue; NUR vorschlagen, wenn der Brief eine ABWEICHENDE Angabe klar nennt):\n${lines.join('\n')}`;
    if(ro.length)out+=`\n\nWeitere bekannte Angaben – NUR zur Einordnung und Zuordnung. Diese Felder werden aus anderen Quellen berechnet und sind KEIN gültiger path für stammdatenChanges; eine Änderung daran gehört in den jeweiligen Kanal (Versicherung → section="insurances", Merkzeichen/Gericht → nicht über den Posteingang):\n${ro.join('\n')}`;
    if(taskAreas.length)out+=`\n\nAufgabenkreise (Vergleichsbasis für taskAreaChanges; „(EV)“ = mit Einwilligungsvorbehalt):\n${taskAreas.map(x=>`- ${x.name}${x.c?' (EV)':''}`).join('\n')}`;
    if(contacts.length)out+=`\n\nBereits bekannte Kontakte (Absender NUR als NEUEN Kontakt vorschlagen, wenn er hier fehlt; sonst mode='aenderung'):\n${contacts.join('\n')}`;
    // Listen-Sektionen: ohne sie konnte die KI nur „neu" vorschlagen und erzeugte Dubletten (Nutzerfund).
    let secs='';
    for(const sec of Object.keys(INBOX_SECTION_FIELDS))secs+=inboxSnapBlock(`[${sec}] ${INBOX_SECTION_LABELS[sec]||sec}`,inboxArrAtPath(cd,sec),e=>inboxSnapEntry(sec,e));
    if(secs)out+=`\n\nVorhandene Listeneinträge (für stammdatenChanges): schlage NICHTS als mode="neu" vor, was hier inhaltlich schon steht – dann mode="aenderung" (oder gar nichts).${secs}`;
    // Schulden / Fristen / Genehmigungen / Vorsorge DIREKT aus cd lesen (NICHT über __srListDebts &
    // Co. – die greifen auf den geöffneten Fall zu und lieferten bei fremdem Dokument-Fall den falschen
    // Stand). Feldnamen wie in den Modulen: srData()=schuldenregulierung, frData()=fristen, apData()=approvals.
    const arr=k=>Array.isArray(cd[k])?cd[k]:[];
    let mods='';
    mods+=inboxSnapBlock('Schuldenregulierung (für schuldenChanges)',arr('schuldenregulierung'),d=>[d&&d.glaeubiger,d&&d.aktenzeichen,d&&d.hauptforderung?d.hauptforderung+' €':'',d&&d.status].filter(Boolean).join(' · '));
    mods+=inboxSnapBlock('Fristen (für fristChanges)',arr('fristen'),f=>[f&&f.title,f&&f.dueDate?'fällig '+f.dueDate:'',f&&f.category].filter(Boolean).join(' · '));
    mods+=inboxSnapBlock('Genehmigungsvorgänge (für genehmigung)',arr('approvals'),a=>[a&&a.category,a&&a.matter,a&&a.status].filter(Boolean).join(' · '));
    /* Vorsorge steht an ZWEI Stellen: im Vorsorge-Modul (cd.provisions) und im Stammdatenblatt
       (cd.healthInfo.<statusKey>, Zuordnung via window.__provisionSheetMap). Gemessen am echten
       Bestand sind sie NICHT deckungsgleich – in 3 von 4 befüllten Fällen ist provisions leer, obwohl
       das Blatt „Vorsorgevollmacht: vorhanden" führt. Vorher las die Basis nur provisions und war für
       18 echte Angaben blind. Beide Quellen werden daher gezeigt und die Herkunft benannt: die
       Vokabulare unterscheiden sich („nicht vorhanden" vs. „Nicht-vorhanden"), ein stilles
       Zusammenführen würde einen Gleichstand behaupten, den es nicht gibt. */
    const provObj=(cd.provisions&&typeof cd.provisions==='object')?cd.provisions:{};
    const hi=(cd.healthInfo&&typeof cd.healthInfo==='object')?cd.healthInfo:{};
    const sheet=(()=>{try{return (typeof window.__provisionSheetMap==='function')?window.__provisionSheetMap():[]}catch(_e){return []}})();
    const provKeys=[...new Set([...Object.keys(provObj),...sheet.map(s=>s.provKey)])];
    const prov=provKeys.map(k=>{
      const p=provObj[k]||{};
      const lb=(INBOX_VORSORGE_TYPES.find(t=>t[0]===k)||[k,k])[1];
      const st=String(p.status||'').trim();
      const sm=sheet.find(s=>s.provKey===k);
      const blatt=sm?String(hi[sm.statusKey]||'').trim():'';
      const ort=sm?String(hi[sm.locKey]||'').trim():'';
      const blattEcht=blatt&&blatt!=='unbekannt';
      if(st)return `${lb} (${k}): ${st}${p.fileNumber?' · Az. '+p.fileNumber:''}${blattEcht?` · Stammdatenblatt sagt: ${blatt}`:''}`;
      if(blattEcht)return `${lb} (${k}): ${blatt} — bislang NUR im Stammdatenblatt erfasst, im Vorsorge-Modul noch kein Eintrag${ort?' · Ablage: '+ort:''}`;
      return null;
    }).filter(Boolean);
    mods+=inboxSnapBlock('Vorsorge & Verfügungen (für vorsorgeChanges)',prov,x=>x);
    // Betreuungsverlauf: liegt NICHT in caseData, sondern in einem eigenen Speicher (online Tabelle
    // case_doku_entries, lokal caseData.documentationEntries) – deshalb hereingereicht statt hier
    // gelesen. Ohne ihn schlug die KI dokuEntries vor, ohne einen einzigen bestehenden zu kennen.
    // Neueste zuerst: die 40er-Kappung von inboxSnapBlock soll die jüngsten Vorgänge behalten.
    if(Array.isArray(dokuEntries)&&dokuEntries.length){
      const d=dokuEntries.slice().sort((a,b)=>String((b&&b.year)||'').localeCompare(String((a&&a.year)||'')));
      mods+=inboxSnapBlock('Betreuungsverlauf / Falldokumentation (für dokuEntries – neueste zuerst)',d,
        e=>[e&&e.year,e&&e.actorGroup,e&&e.actor,e&&e.type,e&&e.detail,e&&e.freeDetail,e&&e.contactType,e&&e.note].filter(Boolean).join(' · '));
    }
    if(mods)out+=`\n\nWeitere vorhandene Einträge – ebenfalls NICHT doppelt vorschlagen:${mods}`;
    return out;
  }catch(_e){return ''}
}
/* Einzelfall-Basis MIT Überschrift. Seit dem Büro-Gesamtbild nur noch als Rückfall gebraucht (siehe
   inboxDocSnapshot): normalerweise stehen die Daten jedes Falls ohnehin oben im Gesamtbild, und das
   Dokument verweist nur dorthin, statt sie ein zweites Mal mitzuschleppen.
   zugeordnet=false → das Dokument hat (noch) KEINEN Fall; inboxDocIsOpenCase behandelt das per
   App-Konvention als „gehört zum geöffneten Fall", also ist die Basis hier der OFFENE Fall. Das muss
   die Überschrift ehrlich sagen – sonst hielte die KI fremde Daten für die des Dokument-Falls. */
function inboxStammSnapshot(cd,label,zugeordnet,doku){
  const body=inboxCaseFacts(cd,doku);
  if(!body)return '';
  const who=String(label||'').trim();
  return (zugeordnet
    ? `\n\n=== VERGLEICHSBASIS – vorhandene Daten des Falls${who?` „${who}"`:''} (Stand jetzt) ===
Diese Daten gehören zu GENAU DEM Fall, dem dieses Dokument zugeordnet ist. Nutze sie für oldValue, für die Entscheidung neu/aenderung und für die Dublettenprüfung. Ordnest du das Dokument einem ANDEREN Fall zu (Feld caseLabel), passt diese Basis nicht mehr: dann oldValue="" lassen und KEIN mode="aenderung"/"loeschen" vorschlagen.`
    : `\n\n=== VERGLEICHSBASIS – vorhandene Daten des GEÖFFNETEN Falls${who?` „${who}"`:''} (Stand jetzt) ===
ACHTUNG: Dieses Dokument ist noch KEINEM Fall zugeordnet. Unten stehen NUR die Daten des gerade geöffneten Falls${who?` „${who}"`:''}. Nutze sie ausschließlich, wenn du das Dokument (Feld caseLabel) genau diesem Fall zuordnest. Ordnest du es einem anderen Fall zu oder bleibt caseLabel leer: oldValue="" lassen und KEIN mode="aenderung"/"loeschen" vorschlagen.`)+body;
}
/* ===== BÜRO-GESAMTBILD (Nutzerwunsch, wörtlich: „Um Termine, Aufgaben, Adressen, Stammdaten,
   Gesundheitsdaten usw. hinsichtlich benötigter Änderungen oder Löschungen oder Neueintragungen
   einzuschätzen, benötigt die KI ja alle Daten aller Fälle und alle Kalender, Aufgaben usw!")
   Ersetzt die frühere Datenminimierung (nur die Daten des Dokument-eigenen Falls). Tragende Gründe:
     - Der Betreuer hat EINEN Kalender: ob ein vorgeschlagener Termin kollidiert, ist ohne die Termine
       ALLER Fälle nicht entscheidbar.
     - Dieselbe Stelle (Gericht, Heim, Rechtspflegerin) taucht in vielen Fällen auf – Dubletten- und
       Änderungserkennung braucht den fallübergreifenden Blick.
     - Ein noch NICHT zugeordnetes Dokument war vorher blind: es bekam nur den zufällig offenen Fall.
   Der Block steht VOR dem AI_CACHE_BREAK: er ist für jedes Dokument eines Laufs identisch, wird also
   einmal bezahlt und danach gecacht – und er wächst NICHT mit der Dokumentenzahl.
   Gemessen am echten Bestand (13 Fälle, 90 Termine, 53 Aufgaben): ~38 KB ≈ 11.000 Tokens. Die Deckel
   unten sind reine Ausreißer-Sicherungen für ein stark gewachsenes Büro, kein Normalfall. */
const INBOX_BUERO_MAX_CHARS=300000;   // ~85k Tokens; darüber wird gekürzt UND das ausgewiesen
const INBOX_BUERO_EVENT_MAX=500;
// Zeitfenster für Termine/Aufgaben: ein Jahr zurück (für „steht schon im Kalender?") bis zwei Jahre
// voraus (für Kollisionen). Serien haben oft ein altes Startdatum, laufen aber weiter → immer behalten.
const INBOX_BUERO_PAST_DAYS=365, INBOX_BUERO_FUTURE_DAYS=730;
function inboxEvLine(e){
  const s=String(e.startAt||''),d=s.slice(0,10),en=String(e.endAt||'');
  const zeit=e.allDay?'ganztägig':s.slice(11,16);
  const bis=(!e.allDay&&en&&en.slice(0,10)===d)?'–'+en.slice(11,16):(en&&en.slice(0,10)&&en.slice(0,10)!==d?' bis '+en.slice(0,10):'');
  return [`${d}${zeit?' '+zeit:''}${bis}`,e.title,e.location,e.caseLabel?`[Fall: ${e.caseLabel}]`:'[kein Fall]',e.recurrence,e.note].filter(Boolean).join(' · ');
}
function inboxTdLine(t){
  return [t.dueAt?'fällig '+String(t.dueAt).slice(0,10):'ohne Frist',t.title,t.caseLabel?`[Fall: ${t.caseLabel}]`:'[kein Fall]',(t.priority&&t.priority!=='normal')?'Priorität '+t.priority:'',t.recurrence,t.note].filter(Boolean).join(' · ');
}
function inboxInWindow(iso,rec){
  if(rec)return true;                    // Serie läuft weiter, egal wie alt der Startpunkt ist
  const t=new Date(String(iso||'')).getTime();
  if(!Number.isFinite(t))return true;    // ohne verwertbares Datum lieber drin lassen als still schlucken
  const now=Date.now();
  return t>=now-INBOX_BUERO_PAST_DAYS*86400000&&t<=now+INBOX_BUERO_FUTURE_DAYS*86400000;
}
function inboxBueroSnapshot(){
  if(inboxBueroCache)return inboxBueroCache;
  inboxBueroCache=inboxBueroSnapshotBuild();   // synchron zuweisen, DANN erst awaiten (s. o.)
  return inboxBueroCache;
}
async function inboxBueroSnapshotBuild(){
  try{
    const labels=Array.isArray(inboxCaseLabelsCache)?inboxCaseLabelsCache.slice():[];
    // Fälle der Reihe nach: inboxCaseDataFor liefert für den OFFENEN Fall den Live-Stand aus state
    // (auch Ungespeichertes), sonst Registry (lokal) bzw. Server (online) – und cacht je Label.
    const faelle=[];
    for(const l of labels){
      const cd=await inboxCaseDataFor({caseLabel:l});
      // Der Betreuungsverlauf kostet online einen Abruf je Fall. Das ist vertretbar, weil das
      // Gesamtbild je LAUF nur einmal gebaut wird (inboxBueroCache) – nicht je Dokument.
      const doku=cd?await inboxDokuFor(l):[];
      const facts=cd?inboxCaseFacts(cd,doku):'';
      faelle.push(`\n--- FALL: ${l} ---`+(facts||(cd?'\n(keine auswertbaren Daten hinterlegt)':'\n(Daten derzeit nicht abrufbar)')));
    }
    let ct={events:[],todos:[]};
    try{if(typeof window.__calTodoAllForInbox==='function')ct=await window.__calTodoAllForInbox();}catch(_e){}
    const evAll=(ct.events||[]).filter(e=>inboxInWindow(e.startAt,e.recurrence)).sort((a,b)=>String(a.startAt).localeCompare(String(b.startAt)));
    const ev=evAll.slice(0,INBOX_BUERO_EVENT_MAX);
    const tdAll=(ct.todos||[]).filter(t=>!t.done).filter(t=>inboxInWindow(t.dueAt,t.recurrence)).sort((a,b)=>String(a.dueAt||'9999').localeCompare(String(b.dueAt||'9999')));
    const td=tdAll.slice(0,INBOX_BUERO_EVENT_MAX);
    let buero=[];
    try{if(typeof window.__baBueroContacts==='function'){
      buero=(await window.__baBueroContacts()||[]).map(c=>{const nm=[c.firstName,c.lastName].filter(Boolean).join(' ')||c.institution||'';return nm?`- ${nm}${c.role?' ('+c.role+')':''}${c.city?' · '+c.city:''}`:null;}).filter(Boolean);
    }}catch(_e){}
    let out=`\n\n=== BÜRO-GESAMTBILD – ALLE Fälle, ALLE Termine, ALLE Aufgaben (Stand jetzt) ===
Dies ist der vollständige Datenbestand des Büros. Nutze ihn für:
- ZUORDNUNG: welchem Fall gehört das Dokument (Feld caseLabel)? Vergleiche Namen, Aktenzeichen, Anschriften und Kontakte aller Fälle.
- oldValue und die Entscheidung neu/aenderung/loeschen: die bisherigen Werte des betroffenen Falls stehen unter „FALL: <Bezeichnung>".
- DUBLETTEN: schlage nichts als „neu" vor, was hier schon steht – auch nicht bei Terminen, Aufgaben und Kontakten.
- TERMIN-KOLLISIONEN: der Betreuer hat EINEN Kalender für alle Fälle. Kollidiert ein vorgeschlagener Termin mit einem bestehenden (auch aus einem ANDEREN Fall), weise in der Notiz (note) darauf hin.
WICHTIG: Schlage Änderungen IMMER nur für den Fall vor, zu dem das jeweilige Dokument gehört. Die Daten der übrigen Fälle stehen hier zur Einordnung, zur Zuordnung und zur Dublettenprüfung – nicht, um sie zu ändern.${faelle.join('\n')||'\n(keine Fälle vorhanden)'}`;
    out+=`\n\n--- TERMINE – alle Fälle, ein gemeinsamer Kalender (${evAll.length}${evAll.length>ev.length?`, davon ${ev.length} gelistet`:''}) ---\n`
      +(ev.length?ev.map(e=>'- '+inboxEvLine(e)).join('\n'):'(keine Termine im Zeitfenster)')
      +(evAll.length>ev.length?`\n… ${evAll.length-ev.length} weitere Termine hier nicht gelistet (gekürzt)`:'');
    out+=`\n\n--- OFFENE AUFGABEN – alle Fälle (${tdAll.length}${tdAll.length>td.length?`, davon ${td.length} gelistet`:''}) ---\n`
      +(td.length?td.map(t=>'- '+inboxTdLine(t)).join('\n'):'(keine offenen Aufgaben im Zeitfenster)')
      +(tdAll.length>td.length?`\n… ${tdAll.length-td.length} weitere Aufgaben hier nicht gelistet (gekürzt)`:'');
    if(buero.length)out+=`\n\n--- BÜROWEITES ADRESSBUCH – fallübergreifende Stellen (für contactChanges mit target="buero") ---\n${buero.join('\n')}`;
    /* Bürostammdaten + Bestände der Büro-Module (Schlussaudit): fünf der neun Aktionen schreiben in
       genau diese Speicher (buero.profile/finance/invoice/mileage/vehicle) – ohne Ist-Stand konnte die
       KI weder „abweichend?" (buero.profile) noch „schon erfasst?" (RE-Nummer, Kennzeichen) beurteilen.
       Lesepfade: fetchProfile/inboxLoadVehicles können beide Modi selbst; die Listen lokal aus
       bueroLocal, online über DIESELBEN GET-Routen, in die inboxActionWrite schreibt. Alles läuft nur
       einmal je Lauf (dieser Block ist über inboxBueroCache gecacht). */
    let prof=null,fin=[],inv=[],trips=[],vehs=[];
    try{prof=(window.__officeProfile&&window.__officeProfile.fetchProfile)?await window.__officeProfile.fetchProfile():null;}catch(_e){}
    try{
      if(inboxIsLocal()){
        const bl=window.bueroLocal||{};
        fin=bl.financeEntries||[];inv=bl.invoiceEntries||[];trips=bl.mileageTrips||[];
      }else{
        const j=async(u,k)=>{try{const r=await fetch(u,{credentials:'same-origin'});return r.ok?(((await r.json())[k])||[]):[]}catch(_e){return []}};
        fin=await j('/api/finance/entries','entries');inv=await j('/api/invoices','invoices');trips=await j('/api/mileage/trips','trips');
      }
      vehs=await inboxLoadVehicles();
    }catch(_e){}
    const profZeilen=(prof&&typeof prof==='object')?INBOX_OFFICE_FIELDS.map(([k,l])=>{const v=prof[k];return (v!=null&&String(v).trim())?`- ${l} (${k}): ${String(v).trim()}`:null;}).filter(Boolean):[];
    if(profZeilen.length)out+=`\n\n--- BÜRO-STAMMDATEN – Vergleichsbasis für die Aktion buero.profile (field/value NUR bei einer laut Brief ABWEICHENDEN Angabe) ---\n${profZeilen.join('\n')}`;
    let bm='';
    bm+=inboxSnapBlock('Finanzen – bereits erfasst (für buero.finance)',fin,e=>[e.kind,e.posten,e.partner,(e.summeGesamt!=null&&String(e.summeGesamt).trim()!=='')?e.summeGesamt+' €':'',e.frequenz,e.datum].filter(Boolean).join(' · '));
    bm+=inboxSnapBlock('Rechnungen – bereits erfasst (für buero.invoice)',inv,e=>[e.reNummer?'RE '+e.reNummer:'',e.empfaenger,e.verwendungszweck,(e.summe!=null&&String(e.summe).trim()!=='')?e.summe+' €':'',e.reDatum].filter(Boolean).join(' · '));
    bm+=inboxSnapBlock('Fahrten – bereits erfasst (für buero.mileage)',trips,e=>[e.datum,e.fahranlass,e.caseLabel?`[Fall: ${e.caseLabel}]`:'',(e.kilometer!=null&&String(e.kilometer).trim()!=='')?e.kilometer+' km':''].filter(Boolean).join(' · '));
    bm+=inboxSnapBlock('Fahrzeuge (für buero.mileage/buero.vehicle)',vehs,v=>String(v&&v.label||''));
    if(bm)out+=`\n\n--- BÜRO-MODULE – bereits erfasste Einträge (NICHT doppelt vorschlagen) ---${bm}`;
    // Kürzen ist die letzte Reißleine – aber NIE still: eine abgeschnittene Liste, die die KI für
    // vollständig hält, erzeugt genau die Dubletten, die dieser Block verhindern soll.
    if(out.length>INBOX_BUERO_MAX_CHARS)out=out.slice(0,INBOX_BUERO_MAX_CHARS)+`\n\n… ACHTUNG: Das Büro-Gesamtbild wurde hier abgeschnitten (Längenbegrenzung). Der Datenbestand ist UNVOLLSTÄNDIG dargestellt – sei bei „neu" gegenüber möglichen Dubletten entsprechend vorsichtig.`;
    return out;
  }catch(_e){return ''}
}
/* Prompt-RUMPF: die komplette Anweisung OHNE den dokumentspezifischen Anhang (Dateiname + OCR-Text).
   Bewusst dokument-unabhängig, damit ihn beide KI-Wege teilen: die Direktverbindung hängt je Dokument
   den Anhang an (inboxBuildPrompt), der JSON-Weg legt ihn EINMAL als „anweisung" ins Auftrags-JSON und
   listet die Dokumente separat (siehe inboxAiJobPayload). */
function inboxPromptBody(caseLabels,buero){
  const v=inboxDokuVocab();
  const dokuLists=v.type?`

Vorgabelisten für dokuEntries (exakte Schreibweise übernehmen, GENAU einen Wert je Feld wählen):
Akteursgruppe (actorGroup): ${(v.actorGroup||[]).join(', ')}
Akteursdetails (actor): ${(v.actor||[]).join(', ')}
Vorgangsart (type): ${(v.type||[]).join(', ')}
Vorgangsdetails (detail): ${(v.detail||[]).join(', ')}
Kontaktart (contactType): ${(v.contactType||[]).join(', ')}`:'';
  return window.__aiTpl('inbox.system') + `${caseLabels.length?caseLabels.map(l=>`- ${l}`).join('\n'):'(keine Fälle bekannt)'}${buero||`

(Kein Büro-Gesamtbild verfügbar – die vorhandenen Daten sind unbekannt: oldValue="" lassen und KEIN mode="aenderung"/"loeschen" vorschlagen.)`}

Aufgaben:
1. caseLabel: Ordne das Dokument, NUR wenn eindeutig erkennbar, EINEM der bekannten Fälle zu (exakte Bezeichnung aus der Liste); sonst leer lassen. Ziehe dafür das BÜRO-GESAMTBILD heran: nicht nur der Name der betreuten Person, auch Aktenzeichen, Anschrift, Geburtsdatum, Kontakte oder ein genannter Vorgang können den Fall eindeutig identifizieren. Passt der Brief zu KEINEM Fall (z. B. reine Büropost), bleibt caseLabel leer.
2. sender: Absender (Behörde/Firma/Person, kurz und prägnant).
3. shortDesc: Kurzbeschreibung des Inhalts in MAXIMAL 3 Wörtern (für den Dateinamen, z. B. "Bescheid Grundsicherung").
4. receivedDate: Datum des Schreibens im Format YYYY-MM-DD (wenn nicht erkennbar, leer lassen).
5. summary: prägnante Zusammenfassung in 3-6 Sätzen (sachlich, wichtigste Fristen, Beträge, Forderungen und Konsequenzen nennen).
6. retention: Aufbewahrungs-Empfehlung, GETRENNT nach Papier-Original und digitaler Ablage.
   - paper = "erforderlich" NUR, wenn das Papier-ORIGINAL aus rechtlichen Gründen physisch aufbewahrt werden muss (streng sein!): notarielle Urkunden, gerichtliche Beschlüsse/Bestellungsurkunden, Verträge mit Originalunterschrift (z. B. Miet-/Heim-/Pflegeverträge), Testamente/Erbscheine, Vorsorgevollmachten/Patientenverfügungen, Bürgschaften, Wertpapiere/Sparbücher, Vollstreckungstitel/-bescheide. Sonst IMMER "nicht_erforderlich" (Bescheide, normale Behörden-/Firmenpost, Rechnungen und Werbung brauchen KEIN Papier-Original).
   - digital = "aufbewahren" großzügig für alles, was für Betreuung, Rechnungslegung oder Nachvollziehbarkeit relevant sein kann (Bescheide, Behörden-/Firmenschriftverkehr, Rechnungen/Belege, Kontoauszüge, Nachweise, auch die o. g. Originale zusätzlich als Scan); nur "nicht_noetig" bei reiner Werbung, unverlangten Angeboten oder reinen Eingangsbestätigungen/Duplikaten ohne eigenständigen Wert.
   - reason = kurze Begründung in einem Satz.
7. frist: prüfe, ob das Schreiben eine RECHTSMITTEL- oder ANTRAGSFRIST auslöst.
   - type = "widerspruch" bei einem anfechtbaren Verwaltungsbescheid mit Rechtsbehelfsbelehrung (Widerspruchsfrist, i. d. R. 1 Monat ab Bekanntgabe/Bescheiddatum) - z. B. Bescheide zu Grundsicherung/Bürgergeld, Wohngeld, Pflegegrad, Schwerbehinderung, Rente, Beitrag.
   - type = "antrag" bei einer sonstigen Handlungs-/Antragsfrist (z. B. "bis zum … einreichen/antworten/zahlen").
   - type = "keine", wenn keine erkennbare Frist vorliegt.
   - reason = kurze Begründung + genannte Frist/Datum, falls im Text angegeben.
7b. genehmigung: prüfe, ob das Schreiben ein BETREUUNGSGERICHTLICH GENEHMIGUNGSPFLICHTIGES Geschäft betrifft (BGB, Reform 2023: u. a. Wohnungsauflösung/Kündigung Mietvertrag, größere Vermögensverfügung/Grundstücksgeschäft, freiheitsentziehende Unterbringung/Maßnahme (§ 1831), ärztliche Zwangsmaßnahme (§ 1832), Einwilligung in gefährliche Heilbehandlung/Operation (§ 1829), Erbausschlagung, Darlehen/Bürgschaft, Heimvertrag/Wechsel der Wohnform, Schenkung, Prozessführung/Vergleich).
   - pflichtig = "ja" (klar genehmigungspflichtig), "unklar" (könnte es sein / mehr Prüfung nötig) oder "nein".
   - art = die passendste Genehmigungsart als kurzer Text (z. B. "Heimvertrag / Wechsel der Wohnform"), sonst "".
   - vorgang = kurze konkrete Beschreibung des Geschäfts (1 Satz), sonst "".
   - reason = maßgebliche Abwägungsgründe / Fundstelle im Text (1-2 Sätze).
8. Vorschläge ableiten - erfinde nichts, nur was sich klar aus dem Text ergibt (leere Arrays sind ausdrücklich erlaubt):
   - events: konkrete Termine aus dem Schreiben (title, date YYYY-MM-DD, time HH:MM falls genannt, endTime HH:MM falls ein Ende genannt ist, allDay "ja" bei ganztägigen Terminen ohne Uhrzeit sonst "nein", location = Ort/Anschrift, onlineUrl = Link bei Video-/Telefontermin, note). Nicht genannte Felder leer lassen.
     Prüfe gegen die Liste „TERMINE" im BÜRO-GESAMTBILD: (a) steht der Termin dort inhaltlich schon (gleicher Zeitpunkt, gleicher Anlass), schlage ihn NICHT erneut vor; (b) überschneidet er sich zeitlich mit einem bestehenden Termin – auch mit dem eines ANDEREN Fall – dann schlage ihn trotzdem vor, weise aber in note ausdrücklich auf die Kollision hin und nenne den kollidierenden Termin. Der Betreuer hat nur EINEN Kalender für alle Fälle.
   - todos: zu erledigende Aufgaben inkl. Fristen (dueDate YYYY-MM-DD, priority high/normal/low). Nicht vorschlagen, was unter „OFFENE AUFGABEN" im BÜRO-GESAMTBILD inhaltlich schon steht.
   - followUps: Wiedervorlagen / interne Rückläufe, wenn eine Sache zu einem späteren Zeitpunkt aktiv geprüft, nachgefragt oder nachgehalten werden muss (z. B. "Rückmeldung abwarten", "Unterlagen nachreichen prüfen", "Bescheid in 2 Wochen kontrollieren"). Nutze followUps statt todos, wenn noch keine konkrete externe Handlung zu erledigen ist, sondern eine Erinnerung zur erneuten Prüfung. dueDate = Wiedervorlagedatum, wenn erkennbar oder sinnvoll ableitbar; sonst leer. Nicht doppelt zu todos/fristen vorschlagen.
   - goalDecisionChanges: Vorschläge für das Modul "Bedarfe & Wille". Wunsch, Ziel, Bedarf, Maßnahme, Entscheidung und Prüfung immer als getrennte Einträge vorschlagen. mode ist neu, aenderung oder loeschen; entryType ist exakt einer dieser englischen Werte: wish (Wunsch), goal (Ziel), need (Bedarf), measure (Maßnahme), decision (Entscheidung), review (Überprüfung) - NIE das deutsche Wort. Bei Änderung oder Löschung targetTitle möglichst exakt aus dem bestehenden Fallkontext übernehmen. title, description, area, status, priority, responsible, targetDate, reviewDate, source, progress und reason nur mit belegten Angaben füllen. Nichts erfinden und verschiedene Arten nicht zusammenfassen.
   - dokuEntries: VOLLSTÄNDIGE Einträge für den Betreuungsverlauf - klassifiziere actorGroup/actor/type/detail/contactType${v.type?' anhand der unten angegebenen Vorgabelisten':''}; freeDetail = 1-2 sachliche Sätze zum Vorgang bzw. der konkrete Inhalt des Vorgangs; note bleibt leer. Prüfe gegen „Betreuungsverlauf / Falldokumentation" im BÜRO-GESAMTBILD: Ist derselbe Vorgang dort schon festgehalten, schlage ihn NICHT erneut vor.
   - personalContacts: NUR wenn das Dokument einen TATSÄCHLICH stattgefundenen persönlichen Kontakt mit der betreuten Person EINDEUTIG belegt (z. B. Besuchsbericht, Gesprächsnotiz, Hausbesuch-Vermerk, Protokoll einer Helferkonferenz mit der betreuten Person). Je Kontakt {date: YYYY-MM-DD des Kontakts, art: genau eine von „Hausbesuch / Persönliches Gespräch / Besuch in der Einrichtung / Telefonischer Kontakt / Angehörigen-/Betreuungsgespräch / Helferkonferenz / Fallbesprechung“, note: kurzer sachlicher Vermerk}. Dient dem Kontaktmonitor (§ 1863 BGB). Nur BELEGTE Kontakte – KEINE nur geplanten/angekündigten; im Zweifel LEER lassen.
   - documentsToCreate: Dokumente, die als Reaktion erstellt werden müssen. docType = Dokumentart aus der Liste (Standard "Freidokument" für freie Schreiben wie Widersprüche, Anträge, Ablehnungen, Mitteilungen); title = kurze, konkrete Bezeichnung des Schreibens (z. B. "Widerspruch Fahrpreisnacherhebung"); reason = Begründung/Stichpunkte mit den wichtigsten Fakten (Beträge, Fristen, Vorgangs-/Aktenzeichen).
     Verfügbare Dokumentarten: ${inboxDocTypes().join(', ')}${dokuLists}
9. stammdatenChanges: schlage Änderungen/Ergänzungen der Falldaten vor, wenn der Brief eine geänderte/neue Angabe klar nennt - betrifft STAMMDATEN, KASSENBUCH, VERMÖGENSAUFSTELLUNG, LEBENSUNTERHALT, GESUNDHEIT und die nächste RECHNUNGSLEGUNG. Je THEMENKOMPLEX genau EIN Eintrag (topic = kurzer Titel, z. B. "Pflegegrad", "Anschrift", "Grundsicherung", "Rentenbescheid", "Kontostand", "Arztbrief", "Rechnungslegung").
   - ÄNDERUNG bestehender Einzelfelder: mode="aenderung", section="", fields=[{path, label, oldValue (bisheriger Wert aus der Vergleichsbasis oben, sonst ""), newValue}]. Nutze NUR diese erlaubten Pfade:
${INBOX_STAMM_CATALOG.map(([p,l])=>`     - ${p} = ${l}`).join('\n')}
     Die im Gesamtbild unter „Weitere bekannte Angaben" gezeigten Felder (${INBOX_STAMM_READONLY.concat(INBOX_STAMM_READONLY_ARR).map(([p])=>p).join(', ')}) sind hier bewusst NICHT erlaubt: sie werden aus anderen Quellen berechnet und ein direkter Patch würde beim nächsten Ableiten überschrieben. Sie dienen nur der Einordnung. Ändert der Brief z. B. die Krankenkasse, nutze mode="aenderung" mit section="insurances".
   - NEUER LISTENEINTRAG (Bescheid/Buchung/Wert/Diagnose usw.): mode="neu", section=<eine der folgenden>, fields = je ein Eintrag mit path aus der Feldliste DIESER Sektion (label passend, oldValue="", newValue=Wert):
${Object.keys(INBOX_SECTION_FIELDS).map(sec=>`     - ${sec} (${INBOX_SECTION_LABELS[sec]||sec}): ${INBOX_SECTION_FIELDS[sec].join(', ')}`).join('\n')}
     Hinweise: Beträge als Zahl mit Punkt als Dezimaltrennzeichen; Kassenbuch type = "einnahme" oder "ausgabe"; Datumsangaben YYYY-MM-DD. Beispiele: Heim-/Pflegerechnung → section="handkasse" (type="ausgabe"); Rentenbescheid → section="livelihood.income"; Kontoauszug/Kontostand → section="assets.begin" bzw. "assets.end"; Arztbrief/Diagnose → section="healthInfo.diagnoses"; Medikationsplan → section="healthInfo.medications". Nächste Rechnungslegung → mode="aenderung", path="care.nextAccountingDue".
   - GEÄNDERTER Listeneintrag: mode="aenderung" + section, wenn der Brief einen Eintrag betrifft, der oben unter „Vorhandene Listeneinträge" schon steht (z. B. neuer Betrag zu einer bestehenden Leistung). fields = nur die geänderten Felder.
   - ENTFALLENER Listeneintrag: mode="loeschen" + section, wenn der Brief eine Position klar beendet/aufhebt (z. B. Konto aufgelöst, Leistung eingestellt, Vertrag gekündigt). fields darf leer bleiben; WELCHEN Eintrag es trifft, wählt der Nutzer selbst in der Zeile aus – nenne den Eintrag nur in reason.
   - reason = kurze Begründung/Fundstelle. Erfinde nichts; leeres Array, wenn keine Änderung erkennbar.
10. contactChanges: ist der ABSENDER (oder eine im Brief genannte relevante Stelle/Person) noch NICHT als Kontakt bekannt, schlage einen NEUEN Kontakt vor (mode="neu"); ist er bekannt mit geänderten Daten, mode="aenderung"; ist er nachweislich entfallen (Stelle aufgelöst, Zuständigkeit endet, Person verstorben), mode="loeschen" – WELCHEN Kontakt es trifft, bestätigt der Nutzer in der Zeile.
   - target: "fall" = Adressbuch DIESES Falls (Standard, z. B. Angehörige, behandelnde Ärzte, der zuständige Sachbearbeiter des Falls). "buero" = büroweites Adressbuch für Stellen, die fallübergreifend gebraucht werden (z. B. Gerichte, Behörden-Zentralen, Banken, Dienstleister des Büros).
   - status: "Aktiv" (Standard) oder "Beendet", wenn die Zuständigkeit/Beziehung laut Brief endet.
   Fülle so viele Adressverzeichnis-Felder wie erkennbar: category (z. B. "Behörde", "Arzt", "Gericht", "Angehörige", "Rechtsanwalt", "Sonstige"), role, salutation, firstName, lastName, institution, street, house, postal, city, phone, mobile, email, fax, fileNumber. Nicht erkennbare Felder leer lassen. reason = kurze Begründung. Leeres Array, wenn nichts anzulegen/zu ändern ist.
11. taskAreaChanges: NUR wenn das Schreiben den BETREUUNGSUMFANG / die AUFGABENKREISE ändert - d. h. ein Gerichtsbeschluss ERWEITERT oder REDUZIERT die Aufgabenkreise, oder ordnet einen EINWILLIGUNGSVORBEHALT an bzw. hebt ihn auf (z. B. "zusätzlich Aufgabenkreis Gesundheitssorge", "Aufgabenkreis Vermögenssorge entfällt", "Einwilligungsvorbehalt für Vermögensangelegenheiten"). Dann propose="ja" und areas = die VOLLSTÄNDIGE resultierende Liste: übernimm ALLE bisherigen Aufgabenkreise aus der Vergleichsbasis oben, die bestehen bleiben, ENTFERNE gestrichene, FÜGE neue HINZU; setze consentReservation="ja"/"nein" je Aufgabenkreis. Übliche Aufgabenkreise: Gesundheitssorge, Vermögenssorge, Aufenthaltsbestimmung, Wohnungsangelegenheiten, Behördenangelegenheiten, Post- und Fernmeldeverkehr, Vertretung gegenüber Einrichtungen. Ändert der Brief nichts daran (z. B. reiner Bescheid/Rechnung), propose="nein" und areas=[]. Erfinde nichts.
12. schuldenChanges: bei INKASSO- oder GLÄUBIGERSCHREIBEN (Mahnung, Inkassoforderung, Ratenplan, Vollstreckungsankündigung, Kreditkündigung) je Forderung EIN Eintrag für das Modul Schuldenregulierung: glaeubiger (Inkasso/Gläubiger), kategorie (kurze Einordnung fürs Vermögensverzeichnis, z. B. "Forderung / Verbindlichkeit", "Mietschulden", "Hypothekendarlehen / Immobilienkredit"), aktenzeichen, hauptforderung (Zahl mit Punkt), mahnkosten, ratenhoehe + ratenintervall (falls ein Ratenplan genannt ist), status (offen/ratenzahlung/pausiert/erledigt), forderungsbeginn (YYYY-MM-DD), verwendungszweck, iban (IBAN des Gläubigers für die Überweisung, falls angegeben), reason. Leeres Array, wenn es nicht um eine Schuld/Forderung geht. Beträge NICHT erfinden.
13. fristChanges: WEITERE Fristen als eigene bearbeitbare Vorschläge fürs Fristen-Modul - z. B. Abgabefristen für Anfangs-/Jahresbericht/Rechnungslegung, Überprüfungs-/Verlängerungstermine, Behörden-/Nachreichfristen, Steuer-/Gesundheitsfristen. Je Frist: title, category (aus: ${INBOX_FRIST_CATS.map(c=>c[0]).join(', ')}), institution, baseDate (Auslöse-/Bescheiddatum YYYY-MM-DD), dueDate (Fälligkeit YYYY-MM-DD), note. NICHT die bereits unter Punkt 7 (frist) erfasste Widerspruchs-/Antragsfrist wiederholen. Leeres Array, wenn keine weitere Frist erkennbar ist.
14. vorsorgeChanges: NUR wenn der Brief eine VORSORGE-/VERFÜGUNGS-Angelegenheit klar belegt (z. B. Notar bestätigt eine hinterlegte Vorsorgevollmacht, Registrierungsbestätigung des Zentralen Vorsorgeregisters, Patientenverfügung geht ein, Bestattungsvorsorgevertrag, Widerruf). Je betroffener Verfügungsart EIN Eintrag: provKind = ${INBOX_VORSORGE_TYPES.map(t=>t[0]).join(' | ')}; status = einer aus: ${INBOX_VORSORGE_STATUS_OPTS.join(' | ')}; fileNumber = Az./Registernummer, falls genannt; reason = Fundstelle. Leeres Array, wenn der Brief nichts dazu sagt.
   Zur Vergleichsbasis: Vorsorge-Angaben stehen im Büro an zwei Stellen. Steht im BÜRO-GESAMTBILD „bislang NUR im Stammdatenblatt erfasst", ist die Angabe dem Büro BEREITS BEKANNT – schlage sie dann nur vor, wenn der Brief den Status ÄNDERT (z. B. Widerruf) oder ein Az./eine Registernummer ergänzt, nicht um Bekanntes zu wiederholen.
14b. genehmigungChanges: Vorschläge für das Modul "Genehmigungen" als LISTE - eine Zeile je konkretem genehmigungspflichtigem Vorgang (das Feld genehmigung oben trägt weiterhin nur die pauschale Einschätzung ja/nein/unklar). mode = neu, aenderung oder loeschen. art = Art des Geschäfts (z. B. Wohnungskündigung, Heimvertrag, Vermögensanlage, Erbausschlagung), vorgang = knappe Beschreibung des konkreten Vorgangs aus dem Schreiben, status = erwogen, beantragt, genehmigt, abgelehnt, erledigt oder nicht_erforderlich (bei einem Gerichtsbeschluss, der die Genehmigung erteilt: genehmigt). NUR befüllen, wenn das Dokument einen konkreten Vorgang benennt - sonst leeres Array.
15. actions: schlage eine ARBEITSSCHRITT-Aktion NUR vor, wenn der Brief sie eindeutig auslöst. Verfügbar:
${Object.keys(INBOX_ACTIONS).map(k=>`     - ${k} = ${(INBOX_ACTIONS[k]&&INBOX_ACTIONS[k].label)||k}`).join('\n')}
   Beispiele: Bestellungsurkunde/Beschluss über eine NEUE Betreuung → "case.new"; Aufhebung/Tod/Abgabe des Verfahrens → "case.archive"; Anforderung einer Betreuungsübersicht durch das Gericht → "case.uebersicht"; Rückfrage/Prüfung zu BEENDETEN, bereits archivierten Betreuungen (z. B. Behörde fragt nach einer früheren Betreuung, Nachweis über abgeschlossene Verfahren) → "case.archivliste"; Bürokosten-Rechnung an das Büro (nicht an den Betreuten!) → "buero.finance"; ein zu stellender Vergütungsantrag → "buero.invoice"; Fahrtkosten-/Kilometerabrechnung → "buero.mileage". note = 1 Satz, was zu tun ist; reason = Fundstelle. Erfinde nichts; leeres Array ist der Normalfall.
   felder: Befülle die Eingabemaske der Aktion DIREKT aus dem Brief – nur, was der Brief klar hergibt; ALLE übrigen Schlüssel als "" liefern. Datumsfelder im Format YYYY-MM-DD (Ausnahme: birthDate als TT.MM.JJJJ), Beträge als Zahl mit Punkt, Fall-Felder mit der EXAKTEN Fall-Bezeichnung aus der Liste oben. Felder je Aktion:
${Object.keys(INBOX_ACTION_FIELDS).map(ak=>`     - ${ak}: `+INBOX_ACTION_FIELDS[ak].filter(fd=>fd.type!=='vehicle'&&fd.type!=='driver').map(fd=>{
  if(fd.options)return `${fd.key} (${fd.options.map(o=>o[0]).join('|')})`;
  if(fd.type==='date')return `${fd.key} (YYYY-MM-DD)`;
  if(fd.type==='num')return `${fd.key} (Zahl)`;
  if(fd.type==='caseselect')return `${fd.key} (exakte Fall-Bezeichnung)`;
  return `${fd.key} (${fd.label})`;
}).join(', ')).join('\n')}
   Fahrzeug und Fahrer (buero.mileage) wählt der Nutzer selbst; case.uebersicht und case.archivliste haben keine Eingabemaske. Prüfe gegen „BÜRO-STAMMDATEN" und „BÜRO-MODULE" im BÜRO-GESAMTBILD: buero.profile nur bei einer ABWEICHENDEN Angabe (field = der Schlüssel, value = neuer Wert); buero.finance/buero.invoice/buero.vehicle NICHT vorschlagen, wenn derselbe Vorgang dort schon erfasst ist (z. B. gleiche RE-Nummer, gleiches Kennzeichen); KEIN case.new für eine Person, die schon als Fall in der Liste steht.
Hinweis zur Bearbeitung: Der Nutzer kann JEDEN dieser Vorschläge vor der Übernahme anpassen und zu jedem Modul (Stammdaten, Vermögen, Lebensunterhalt, Gesundheit, Kassenbuch, Schuldenregulierung, Fristen, Genehmigungen, Vorsorge & Verfügungen, Aufgabenkreise, Kontakte, Termine, Aufgaben, Wiedervorlagen, Dokumentation, Dokumente) auch von Hand neue Einträge anlegen bzw. bestehende ändern/löschen. Schlage nur vor, was der Brief klar hergibt.`;
}
// Voller Prompt für die Direktverbindung = Rumpf + dokumentspezifischer Anhang. Die 12.000-Zeichen-
// Kappung gilt NUR hier (Token-/Kostenschutz der Direkt-API); der JSON-Weg exportiert den Text
// ungekürzt, weil der externe Chatbot kein solches Limit von uns braucht.
// buero = BÜRO-GESAMTBILD (alle Fälle/Termine/Aufgaben) – gehört in den STATISCHEN Rumpf vor dem
// Cache-Break: für jedes Dokument eines Laufs identisch, also einmal bezahlt statt je Dokument.
// snapshot = Fall-Basis DIESES Dokuments – nach dem Cache-Break, weil je Dokument verschieden. Das ist
// seit dem Gesamtbild meist nur ein kurzer Verweis dorthin (siehe inboxDocSnapshot).
function inboxBuildPrompt(doc,ocrText,caseLabels,snapshot,buero){
  return inboxPromptBody(caseLabels,buero)+`
${window.AI_CACHE_BREAK||''}
Dateiname der Datei: ${doc.fileName||''}
Fall dieses Dokuments: ${doc.caseLabel||'(keinem Fall zugeordnet)'}${snapshot||`

(Keine Vergleichsbasis verfügbar – die bisherigen Daten dieses Falls sind unbekannt. oldValue="" lassen, KEIN mode="aenderung"/"loeschen" vorschlagen.)`}

OCR-TEXT:
"""
${String(ocrText||'').slice(0,12000)}
"""`;
}
/* Prompt-Caching: alles VOR dem AI_CACHE_BREAK-Marker (Anweisungen, Fall-Liste, Excel-
   Wertelisten) ist bei der Sammel-Analyse fuer JEDES Dokument identisch. Anthropic cached
   diesen Praefix ueber cache_control (siehe ai-router-script-v1); OpenAI/IONOS/Gemini cachen
   identische Praefixe automatisch - deshalb stehen die dynamischen Teile (Dateiname, OCR)
   bewusst am ENDE des Prompts. Die statische dokuLists-Passage wurde dafuer VOR den
   Dateinamen gezogen. */
// doc wird für inboxActionDefaults gebraucht (Aktions-Formulare werden aus dem Dokument vorbelegt).
function inboxNormalizeSuggestions(out,doc){
  doc=doc||{};
  const list=[];
  // Defaults müssen zu __inboxSugAdd(event) passen (mode/matchId/connectionId/calendarRef), sonst fehlen
  // der KI-Zeile Felder, die die Hand-Zeile hat, und der Speicherort-Wähler stünde leer da.
  (Array.isArray(out.events)?out.events:[]).forEach(e=>list.push({kind:'event',accepted:true,applied:false,alsoDoku:true,mode:'neu',matchId:'',title:String(e.title||'').trim(),date:String(e.date||'').slice(0,10),time:String(e.time||'').slice(0,5),endTime:String(e.endTime||'').slice(0,5),allDay:e.allDay==='ja'||e.allDay===true,location:String(e.location||'').trim(),onlineUrl:String(e.onlineUrl||'').trim(),note:String(e.note||'').trim(),connectionId:'local',calendarRef:''}));
  (Array.isArray(out.todos)?out.todos:[]).forEach(t=>list.push({kind:'todo',accepted:true,applied:false,alsoDoku:true,title:String(t.title||'').trim(),dueDate:String(t.dueDate||'').slice(0,10),priority:['high','normal','low'].includes(t.priority)?t.priority:'normal',note:String(t.note||'').trim()}));
  (Array.isArray(out.followUps)?out.followUps:[]).forEach(w=>list.push({kind:'followup',accepted:true,applied:false,alsoDoku:true,mode:'neu',matchId:'',title:String(w.title||w.reason||'').trim(),dueDate:String(w.dueDate||'').slice(0,10),priority:['high','normal','low'].includes(w.priority)?w.priority:'normal',note:String(w.note||'').trim(),reason:String(w.reason||'').trim()}));
  (Array.isArray(out.dokuEntries)?out.dokuEntries:[]).forEach(d=>list.push({kind:'doku',accepted:true,applied:false,actorGroup:String(d.actorGroup||'').trim(),actor:String(d.actor||'').trim(),type:String(d.type||'').trim(),detail:String(d.detail||'').trim(),contactType:String(d.contactType||'').trim(),freeDetail:String(d.freeDetail||d.note||'').trim(),note:''}));
  (Array.isArray(out.personalContacts)?out.personalContacts:[]).forEach(k=>list.push({kind:'kontakt',accepted:true,applied:false,date:String(k.date||'').slice(0,10),art:String(k.art||'').trim(),note:String(k.note||'').trim()}));
  (Array.isArray(out.goalDecisionChanges)?out.goalDecisionChanges:[]).forEach(g=>{
    const entryType=['wish','goal','need','measure','decision','review'].includes(g.entryType)?g.entryType:'goal';
    const mode=['aenderung','loeschen'].includes(g.mode)?g.mode:'neu';
    const smart=g.smart&&typeof g.smart==='object'?g.smart:{};
    const decision=g.decision&&typeof g.decision==='object'?g.decision:{};
    list.push({kind:'gdp',accepted:true,applied:false,mode,matchId:String(g.targetId||''),targetTitle:String(g.targetTitle||''),entryType,title:String(g.title||'').trim(),description:String(g.description||'').trim(),area:String(g.area||'').trim(),status:String(g.status||'').trim(),priority:String(g.priority||'').trim(),responsible:String(g.responsible||'').trim(),targetDate:String(g.targetDate||'').slice(0,10),reviewDate:String(g.reviewDate||'').slice(0,10),source:String(g.source||'').trim(),progress:Number(g.progress)||0,favorite:!!g.favorite,smart:{formulation:String(smart.formulation||''),specific:String(smart.specific||''),measurable:String(smart.measurable||''),attractive:String(smart.attractive||''),realistic:String(smart.realistic||''),timeBound:String(smart.timeBound||'')},decision:{question:String(decision.question||''),will:String(decision.will||''),options:String(decision.options||''),support:String(decision.support||''),result:String(decision.result||''),reasoning:String(decision.reasoning||''),decisionDate:String(decision.decisionDate||'').slice(0,10)},reason:String(g.reason||'').trim()});
  });
  const docTypes=inboxDocTypes();
  (Array.isArray(out.documentsToCreate)?out.documentsToCreate:[]).forEach(d=>list.push({kind:'doc',accepted:true,applied:false,docType:docTypes.includes(String(d.docType||'').trim())?String(d.docType).trim():'Freidokument',title:String(d.title||'').trim(),reason:String(d.reason||'').trim()}));
  // Stammdaten-Änderungen (Nutzerwunsch): je Themenkomplex ein Eintrag mit gebündelten Feldänderungen.
  (Array.isArray(out.stammdatenChanges)?out.stammdatenChanges:[]).forEach(sc=>{
    const section=(sc.section==='')?'':(INBOX_SECTION_SET.has(sc.section)?sc.section:'');
    // 'loeschen' nur für Listen-Sektionen sinnvoll; ohne section fällt es auf 'aenderung' zurück.
    const mode=(sc.mode==='neu')?'neu':((sc.mode==='loeschen'&&section)?'loeschen':'aenderung');
    /* Pfad-Prüfung IM CODE, nicht nur im Prompt. Vorher stand die Regel („Nutze NUR diese erlaubten
       Pfade") allein im Text – und die KI kannte die gesperrten Pfade gar nicht, konnte sie also kaum
       vorschlagen. Seit die Vergleichsbasis auch die berechneten Felder ZEIGT (health.insurer,
       care.courtName, health.marksText …), ist genau das wahrscheinlich geworden: ein Patch darauf
       würde gespeichert und beim nächsten Ableiten still überschrieben – der Nutzer hielte die
       Änderung für übernommen. Ein still verworfenes Feld ist das kleinere Übel als ein still
       verlorener Wert. Ohne section gilt der Skalar-Katalog, mit section die Feldliste der Sektion. */
    const erlaubt=f=>section?(INBOX_SECTION_FIELDS[section]||[]).includes(f.path):INBOX_STAMM_CATALOG.some(([p])=>p===f.path);
    const fields=(Array.isArray(sc.fields)?sc.fields:[]).map(f=>({path:String(f.path||'').trim(),label:String(f.label||'').trim(),oldValue:String(f.oldValue||'').trim(),newValue:String(f.newValue||'').trim()})).filter(f=>f.path&&f.newValue!=='').filter(erlaubt);
    // Beim Löschen gibt es KEINE Feldwerte – die Zeile lebt allein vom Eintrags-Picker, den der Nutzer
    // bedient (matchIdx bewusst leer: die KI kennt die Indizes des Zielfalls nicht sicher).
    if(mode==='loeschen')list.push({kind:'stammdaten',accepted:true,applied:false,topic:String(sc.topic||'').trim()||(INBOX_SECTION_LABELS[section]||'Stammdaten'),section,mode,matchIdx:'',fields:inboxSectionFieldRows(section),reason:String(sc.reason||'').trim()});
    else if(fields.length)list.push({kind:'stammdaten',accepted:true,applied:false,topic:String(sc.topic||'').trim()||'Stammdaten',section,mode,fields,reason:String(sc.reason||'').trim()});
  });
  // Adressverzeichnis-Kontakte (Nutzerwunsch): neuer Kontakt oder Änderung.
  (Array.isArray(out.contactChanges)?out.contactChanges:[]).forEach(cc=>{
    // matchId bleibt leer: den konkreten Kontakt wählt/bestätigt der Nutzer über den Picker der Zeile.
    const rec={kind:'contact',accepted:true,applied:false,mode:['aenderung','loeschen'].includes(cc.mode)?cc.mode:'neu',target:cc.target==='buero'?'buero':'fall',matchId:'',status:cc.status==='Beendet'?'Beendet':'Aktiv',category:String(cc.category||'').trim(),role:String(cc.role||'').trim(),salutation:String(cc.salutation||'').trim(),firstName:String(cc.firstName||'').trim(),lastName:String(cc.lastName||'').trim(),institution:String(cc.institution||'').trim(),street:String(cc.street||'').trim(),house:String(cc.house||'').trim(),postal:String(cc.postal||'').trim(),city:String(cc.city||'').trim(),phone:String(cc.phone||'').trim(),mobile:String(cc.mobile||'').trim(),email:String(cc.email||'').trim(),fax:String(cc.fax||'').trim(),fileNumber:String(cc.fileNumber||'').trim(),reason:String(cc.reason||'').trim()};
    if(rec.lastName||rec.institution)list.push(rec);
  });
  // Aufgabenkreise/Betreuungsumfang (Nutzerwunsch): resultierende Gesamtliste als EIN Vorschlag.
  const ta=out.taskAreaChanges;
  if(ta&&typeof ta==='object'&&ta.propose==='ja'){
    const seen=new Set();
    const areas=(Array.isArray(ta.areas)?ta.areas:[]).map(a=>({name:String(a&&a.name||'').trim(),consentReservation:(a&&a.consentReservation)==='ja'||(a&&a.consentReservation)===true})).filter(a=>{const k=a.name.toLowerCase();if(!a.name||seen.has(k))return false;seen.add(k);return true;});
    if(areas.length)list.push({kind:'taskareas',accepted:true,applied:false,reason:String(ta.reason||'').trim(),areas});
  }
  // Schuldenregulierung (neue Schuld aus Gläubiger-/Inkassoschreiben).
  (Array.isArray(out.schuldenChanges)?out.schuldenChanges:[]).forEach(sc=>{
    const gl=String(sc.glaeubiger||'').trim();const haupt=String(sc.hauptforderung||'').trim();
    if(!gl&&!haupt)return;
    list.push({kind:'schuld',accepted:true,applied:false,mode:'neu',matchId:'',glaeubiger:gl,kategorie:String(sc.kategorie||'').trim(),aktenzeichen:String(sc.aktenzeichen||'').trim(),hauptforderung:haupt,mahnkosten:String(sc.mahnkosten||'').trim(),bearbeitungskosten:'',prozesskosten:'',ratenhoehe:String(sc.ratenhoehe||'').trim(),ratenintervall:['täglich','wöchentlich','14-tägig','monatlich','vierteljährlich','halbjährlich','jährlich'].includes(sc.ratenintervall)?sc.ratenintervall:'monatlich',status:['offen','ratenzahlung','pausiert','erledigt'].includes(sc.status)?sc.status:'offen',forderungsbeginn:String(sc.forderungsbeginn||'').slice(0,10),verwendungszweck:String(sc.verwendungszweck||'').trim(),iban:String(sc.iban||'').trim().replace(/\s+/g,''),bic:'',kontoinhaber:'',bankname:'',notizen:'',reason:String(sc.reason||'').trim()});
  });
  // Fristen als bearbeitbare Vorschläge (neben der Widerspruchs-/Antragsfrist unter „frist").
  (Array.isArray(out.fristChanges)?out.fristChanges:[]).forEach(fc=>{
    const title=String(fc.title||'').trim();const due=String(fc.dueDate||'').slice(0,10);
    if(!title&&!due)return;
    list.push({kind:'frist',accepted:true,applied:false,alsoDoku:true,mode:'neu',matchId:'',title,category:INBOX_FRIST_CATS.some(c=>c[0]===fc.category)?fc.category:'sonstige',institution:String(fc.institution||'').trim(),baseDate:String(fc.baseDate||'').slice(0,10),dueDate:due,interval:'',note:String(fc.note||'').trim(),reason:''});
  });
  // Vorsorge & Verfügungen (caseData.provisions): Defaults wie __inboxSugAdd('vorsorge') – mode 'set'
  // (Setzen/Aktualisieren) bzw. 'entfernen' bei „nicht vorhanden"/„widerrufen" bewusst NICHT automatisch:
  // Entfernen bleibt Handarbeit, die KI setzt nur den Status.
  (Array.isArray(out.vorsorgeChanges)?out.vorsorgeChanges:[]).forEach(vc=>{
    const k=String(vc&&vc.provKind||'').trim();
    if(!INBOX_VORSORGE_TYPES.some(t=>t[0]===k))return;
    const st=String(vc.status||'').trim();
    if(!INBOX_VORSORGE_STATUS_OPTS.includes(st))return;
    list.push({kind:'vorsorge',accepted:true,applied:false,mode:'set',provKind:k,status:st,fileNumber:String(vc.fileNumber||'').trim(),reason:String(vc.reason||'').trim()});
  });
  // Genehmigungen (2026-07-26): Die Plan-Leiste bietet die Zeile an und inboxCardHTML zeigt die
  // Gruppe - ohne diesen Block blieb sie nach jeder KI-Analyse leer, weil das Schema nur die
  // pauschale Klassifikation kannte. Zeilenform identisch zum Hand-Preset.
  (Array.isArray(out.genehmigungChanges)?out.genehmigungChanges:[]).forEach(gc=>{
    const art=String(gc&&gc.art||'').trim(), vorgang=String(gc&&gc.vorgang||'').trim();
    if(!art&&!vorgang)return;                       /* ohne Inhalt keine Zeile */
    const mode=['neu','aenderung','loeschen'].includes(String(gc.mode))?String(gc.mode):'neu';
    const st=String(gc.status||'').trim();
    const stOk=['erwogen','beantragt','genehmigt','abgelehnt','erledigt','nicht_erforderlich'].includes(st)?st:'erwogen';
    list.push({kind:'genehmigung',accepted:true,applied:false,mode,matchId:'',art,vorgang,status:stOk,reason:String(gc.reason||'').trim()});
  });
  // Aktionen (Fälle/Büro): actionKey muss in INBOX_ACTIONS stehen; Formular wie bei der Hand-Zeile aus
  // dem Dokument vorbelegen, Modus = der für die Aktion vorgesehene Standard (direkt/vorbereiten).
  (Array.isArray(out.actions)?out.actions:[]).forEach(a=>{
    const ak=String(a&&a.actionKey||'').trim();
    const def=INBOX_ACTIONS[ak];
    if(!def)return;
    list.push({kind:'action',accepted:true,applied:false,actionKey:ak,mode:def.defaultMode||'direkt',note:String(a.note||'').trim()||String(a.reason||'').trim(),form:inboxActionFelderMerge(ak,doc,a&&a.felder),reason:String(a.reason||'').trim()});
  });
  return list.filter(s=>s.title||s.note||s.type||s.kind==='gdp'||s.kind==='stammdaten'||s.kind==='contact'||s.kind==='taskareas'||s.kind==='schuld'||s.kind==='frist'||s.kind==='genehmigung'||s.kind==='vorsorge'||s.kind==='action'||s.kind==='followup');
}
/* Formate im Posteingang (Nutzerwunsch: nicht nur PDF/Bild – es kommen auch Tabellen, Word, E-Mails).
   Zwei Wege: PDF/Bilder brauchen echte OCR (pdf.js + Tesseract), alle anderen tragen ihren Text bereits
   maschinenlesbar in sich → reine Textextraktion. Dafür werden die im KI-Anlagen-Pfad BEREITS
   vorhandenen, bibliotheksfreien Extraktoren wiederverwendet (aiExtractZipOfficeV45/aiExtractWorkbookV45/
   aiStripRtfV45/aiPrintableTextV45, ~6320-6350) – aber ohne deren dataUrl-Aufbau, im Posteingang wird
   nur der Text gebraucht. Legacy-Binärformate (.doc/.xls/.ppt) und .msg haben KEINEN Extraktor: sie
   lassen sich ablegen/umbenennen/herunterladen, liefern aber keinen Textauszug (und damit keine KI). */
const INBOX_ACCEPT='.pdf,image/*,.docx,.doc,.odt,.rtf,.txt,.md,.xlsx,.xlsm,.xls,.ods,.csv,.pptx,.ppt,.odp,.eml,.msg,.html,.htm,.xml,.json';
function inboxFileExt(file){const m=String((file&&file.name)||'').toLowerCase().match(/\.([a-z0-9]+)$/);return m?m[1]:''}
// Braucht die Datei echte Bilderkennung? (PDF/Bild → OCR-Pipeline, sonst → Textextraktion)
function inboxNeedsOcr(file){
  const ext=inboxFileExt(file),mime=String((file&&file.type)||'');
  return ext==='pdf'||mime==='application/pdf'||mime.startsWith('image/')||['png','jpg','jpeg','gif','webp','bmp','tif','tiff','heic','heif'].includes(ext);
}
// Text aus Office-/Text-/E-Mail-Dateien lokal lesen ('' wenn kein Extraktor greift). Wirft nicht.
async function inboxExtractText(file){
  const ext=inboxFileExt(file),mime=String((file&&file.type)||'');
  if(['xlsx','xlsm'].includes(ext)&&typeof aiExtractWorkbookV45==='function')return await aiExtractWorkbookV45(file);
  if(['docx','pptx','odt','ods','odp'].includes(ext)&&typeof aiExtractZipOfficeV45==='function')return await aiExtractZipOfficeV45(file,await file.arrayBuffer(),ext);
  if(['txt','md','csv','json','xml','html','htm','yaml','yml','ini','log','tex','eml'].includes(ext)||mime.startsWith('text/'))return await file.text();
  if(ext==='rtf'&&typeof aiStripRtfV45==='function')return aiStripRtfV45(await file.text());
  if(['doc','xls','ppt'].includes(ext))return ''; // kein Extraktor für die alten Binärformate
  if(typeof aiPrintableTextV45==='function')return aiPrintableTextV45(new Uint8Array(await file.arrayBuffer()))||'';
  return '';
}
// Gemeinsame lokale OCR-Passage (Hybrid-Pipeline: pdf.js + Tesseract). Setzt doc.ocrText,
// liefert true bei Erfolg. Nutzt einen frei waehlbaren Statusbutton fuer die Zwischenmeldungen.
async function inboxRunLocalOcr(doc,statusBtn){
  const file=await inboxGetFile(doc);
  if(!file){toast('Datei ist in dieser Sitzung nicht mehr verfügbar - bitte erneut hochladen.');return false}
  const toastId='inbox-ocr-'+String(doc.id||file.name||Date.now());
  try{window.__workToast&&window.__workToast.start(toastId,{title:'OCR: Posteingang',message:String(file.name||'Datei')+' wird gelesen …',progress:.02});}catch(_e){}
  // Word/Excel/ODF/Text/CSV/RTF/E-Mail: direkt lesen statt OCR – kein Tesseract-Laden, kein
  // createImageBitmap (das warf bei diesen Formaten und ließ „OCR konnte keinen Text erkennen" stehen).
  if(!inboxNeedsOcr(file)){
    try{window.__workToast&&window.__workToast.update(toastId,{title:'OCR: Posteingang',message:'Text wird gelesen …',progress:.35});}catch(_e){}
    let t='';
    try{t=await inboxExtractText(file)||''}catch(_e){t=''}
    if(t&&typeof aiTrimTextV45==='function'){const tr=aiTrimTextV45(t);if(tr&&tr.text)t=tr.text}
    doc.ocrText=t;
    try{window.__workToast&&window.__workToast.success(toastId,'Text wurde gelesen.',{title:'OCR: Posteingang'});}catch(_e){}
    return !!doc.ocrText;
  }
  try{window.__workToast&&window.__workToast.update(toastId,{title:'OCR: Posteingang',message:'OCR läuft …',progress:.08});}catch(_e){}
  // Fortschrittsanzeige (Nutzerwunsch, analog zur Rechnungslegung): die Hybrid-OCR-Pipeline
  // (accLocalOcrTextV1575) schreibt ihren Fortschritt laufend in das uebergebene Objekt
  // (ocrProgress/ocrStatus). Wir pollen es und aktualisieren die Button-Beschriftung live.
  const prog={};
  try{Object.defineProperty(prog,'__ocrToastId',{value:toastId,configurable:true});Object.defineProperty(prog,'__ocrToastTitle',{value:'OCR: Posteingang',configurable:true});}catch(_e){}
  try{
    if(typeof accEnsureLocalOcrV1575==='function')await accEnsureLocalOcrV1575();
    const r=await window.accLocalOcrTextV1575(file,prog);
    doc.ocrText=(r&&r.text)||'';
  }catch(_e){doc.ocrText='';try{window.__workToast&&window.__workToast.error(toastId,'OCR konnte keinen Text erkennen.',{title:'OCR: Posteingang'});}catch(__e){}}
  return !!doc.ocrText;
}
// Nutzerwunsch: getrennte Buttons je Dokument - "Texterkennung (OCR)" fuehrt NUR die lokale
// Texterkennung aus (keine KI, kein Datenversand), damit der Nutzer selbst entscheidet, welches
// System er nutzt.
window.__inboxOcr=async function(id){
  const doc=inboxFindDoc(id);
  if(!doc)return;
  const btn=document.getElementById(`inboxOcrBtn-${id}`);
  const aBtn=document.getElementById(`inboxAnalyzeBtn-${id}`);
  if(btn){btn.disabled=true;}
  if(aBtn)aBtn.disabled=true;
  try{
    const ok=await inboxRunLocalOcr(doc,btn);
    if(!ok){toast('OCR konnte keinen Text erkennen.');await inboxPersist(doc);return}
    if(doc.status==='neu')doc.status='ocr';
    // Lokale (KI-freie) Vorschläge aus Dateiname + OCR-Text (Nutzerwunsch): Absender, Datum,
    // Kurzbeschreibung, Fall vorbelegen, soweit noch leer.
    try{inboxCaseLabelsCache=await inboxCaseLabels();}catch(_e){}
    const guessed=inboxLocalGuess(doc,true);
    await inboxPersist(doc);
    await renderInboxModal();
    toast(`Texterkennung (OCR) abgeschlossen${guessed?' – Absender/Datum/Kurzbeschreibung vorgeschlagen':''}.`);
  }finally{
    const b2=document.getElementById(`inboxOcrBtn-${id}`);if(b2)b2.disabled=false;
    const a2=document.getElementById(`inboxAnalyzeBtn-${id}`);if(a2)a2.disabled=false;
  }
};
// Gemeinsamer Analyse-Kern (Einzel- UND Sammel-Analyse): fuehrt bei Bedarf zuerst die lokale OCR
// aus, ruft dann die KI und uebernimmt Felder/Vorschlaege in das Dokument. Wirft bei Fehlern.
async function inboxAnalyzeCore(doc,c,statusBtn){
  const toastId='inbox-ai-'+String(doc.id||Date.now());
  try{window.__workToast&&window.__workToast.start(toastId,{title:'KI: Posteingang',message:'Dokumentanalyse wird vorbereitet …',progress:.05});}catch(_e){}
  if(!doc.ocrText){
    const ok=await inboxRunLocalOcr(doc,statusBtn);
    if(!ok){await inboxPersist(doc);throw new Error('OCR konnte keinen Text erkennen.')}
  }
  try{window.__workToast&&window.__workToast.update(toastId,{title:'KI: Posteingang',message:'KI analysiert das Dokument …',progress:.45});}catch(_e){}
  await inboxAiPrepare();
  await aiRunOriginalsChoice('inbox',{bigBlock:true,moduleLabel:'Dokumentenerkennung Posteingang',remember:true});
  // Büro-Gesamtbild (alle Fälle/Termine/Aufgaben) + Fall-Basis dieses Dokuments. Beides schlägt nie
  // hart fehl: bleibt es leer, sagt der Prompt ehrlich, dass die bisherigen Daten unbekannt sind.
  const buero=await inboxBueroSnapshot();
  const snap=await inboxDocSnapshot(doc);
  window.__aiModuleKey='inbox';const inboxSupp=await aiModuleOriginalsV45('inbox',()=>inboxGetFile(doc));let out=await providerCall(inboxBuildPrompt(doc,doc.ocrText,inboxCaseLabelsCache,snap,buero),inboxSchema(),c,[],'extract',inboxSupp);
  if(typeof out==='string'){try{out=JSON.parse(out)}catch(_e){out=null}}
  if(!out||typeof out!=='object')throw new Error('KI-Antwort konnte nicht gelesen werden.');
  inboxApplyAiResult(doc,out);
  await inboxPersist(doc);
  try{window.__workToast&&window.__workToast.success(toastId,'KI-Analyse abgeschlossen.',{title:'KI: Posteingang'});}catch(_e){}
}
/* Vorbedingungen für inboxApplyAiResult: Excel-Wertelisten (Doku-Vorbelegungen) + Fall-Labels. Ohne
   sie würde `caseLabel` verworfen (Whitelist-Prüfung) und der Doku-Eintrag leer bleiben. Wird von
   BEIDEN KI-Wegen benutzt (Direktverbindung und JSON-Weg). */
async function inboxAiPrepare(){
  await inboxEnsureDokuVocab();
  inboxCaseLabelsCache=await inboxCaseLabels();
}
/* Sieht das Objekt überhaupt nach einem Posteingangs-Ergebnis aus? (Der Fallbeginn-JSON-Import nimmt
   blind ALLES an und meldet dann grün „übernommen" bei leerem Ergebnis – diesen Fehler hier bewusst
   NICHT nachbauen.) */
/* Die erkannten Schlüssel werden AUS DEM SCHEMA abgeleitet, nicht danebengeschrieben. Vorher war es
   eine handgepflegte Zwillingsliste – und die war prompt veraltet: `vorsorgeChanges` und `actions`
   fehlten, obwohl sie längst im Schema stehen. Eine Antwort, die NUR eine dieser beiden Arten
   enthält, wäre dadurch als „kein Posteingangs-Ergebnis" abgewiesen worden. */
function inboxAiResultKeys(){
  try{return Object.keys(inboxSchema().properties||{})}catch(_e){return ['caseLabel','sender','summary']}
}
function inboxLooksLikeAiResult(o){return !!(o&&typeof o==='object'&&!Array.isArray(o)&&inboxAiResultKeys().some(k=>k in o));}
/* Wendet eine KI-Antwort auf EIN Dokument an. Gemeinsam genutzt von der Direkt-Analyse (providerCall)
   und vom JSON-Weg (extern erzeugtes Ergebnis, siehe __inboxAiJsonImport*) – so können die beiden Wege
   nicht auseinanderlaufen. Erwartet ein bereits geparstes Objekt; Vorbedingungen siehe inboxAiPrepare.
   Frist/Genehmigung werden bewusst NICHT überschrieben, wenn bereits gesetzt. */
function inboxApplyAiResult(doc,out){
  if(out.caseLabel&&inboxCaseLabelsCache.includes(out.caseLabel)){doc.caseLabel=out.caseLabel;const hits=inboxCasesCache.filter(c=>c.label===out.caseLabel);doc.caseId=hits.length===1?hits[0].id:'';}
  if(out.sender)doc.sender=String(out.sender).trim();
  if(out.shortDesc)doc.shortDesc=inboxLimitWords(out.shortDesc,3);
  if(/^\d{4}-\d{2}-\d{2}$/.test(String(out.receivedDate||'')))doc.receivedDate=out.receivedDate;
  doc.summary=String(out.summary||'').trim();
  // Aufbewahrungs-Empfehlung (Nutzerwunsch): getrennt nach Papier-Original und digitaler Ablage,
  // jeweils aus fester Werteliste; ungültige Werte werden verworfen.
  const ret=out.retention||{};
  const paper=['erforderlich','nicht_erforderlich'].includes(ret.paper)?ret.paper:'';
  const digital=['aufbewahren','nicht_noetig'].includes(ret.digital)?ret.digital:'';
  doc.retention=(paper||digital)?{paper,digital,reason:String(ret.reason||'').trim()}:null;
  // Widerspruchs-/Antragsfrist (Nutzerwunsch): erkennt die KI eine Frist UND ist noch keine gesetzt,
  // wird sie automatisch aus dem Bescheiddatum (receivedDate + 1 Monat) abgeleitet. Eine bereits
  // (manuell oder früher) gesetzte Frist wird NICHT überschrieben.
  const fr=out.frist||{};
  const ftype=['widerspruch','antrag'].includes(fr.type)?fr.type:'';
  if(ftype&&!doc.frist){
    const base=/^\d{4}-\d{2}-\d{2}$/.test(String(doc.receivedDate||''))?doc.receivedDate:'';
    doc.frist={type:ftype,baseDate:base,dueDate:base?inboxAddOneMonth(base):'',status:'offen',note:String(fr.reason||'').trim()};
  }
  // Genehmigungspflichtiges Geschäft (Nutzerwunsch, analog zur Frist): erkennt die KI ein
  // genehmigungspflichtiges/unklares Thema UND ist noch keine gesetzt, wird ein Vorschlag abgeleitet
  // (Status „beabsichtigt"/Entwurf). Eine bereits gesetzte Einschätzung wird NICHT überschrieben.
  const gn=out.genehmigung||{};
  const gp=['ja','unklar'].includes(gn.pflichtig)?gn.pflichtig:'';
  if(gp&&!doc.genehmigung){
    doc.genehmigung={pflichtig:gp,art:String(gn.art||'').trim(),vorgang:String(gn.vorgang||'').trim(),reason:String(gn.reason||'').trim(),status:'beabsichtigt'};
  }
  doc.suggestions=inboxNormalizeSuggestions(out,doc);
  // Nutzeranforderung: der Doku-Eintrag "Dokumentenempfang" wird IMMER vorgeschlagen - mit
  // sinnvollen Vorbelegungen aus den Excel-Wertelisten, sofern verfuegbar.
  if(!doc.suggestions.some(s=>s.kind==='doku')){
    const v=inboxDokuVocab();
    const pick=(list,re)=>list?(list.find(x=>re.test(x))||''):'';
    doc.suggestions.push({kind:'doku',accepted:true,applied:false,
      actorGroup:'',actor:'',
      type:pick(v.type,/kommunikation/i),
      detail:'',
      contactType:pick(v.contactType,/brief|fax/i),
      freeDetail:`Schreiben von ${doc.sender||'unbekanntem Absender'} erhalten${doc.shortDesc?` (${doc.shortDesc})`:''}.`,
      note:''});
  }
  doc.status='analysiert';
}
function inboxRequireAIConfig(){
  const c=typeof ensureAIConfig==='function'?ensureAIConfig():null;
  if(!c||typeof aiProviderKeyConfigured!=='function'||!aiProviderKeyConfigured(c.provider)){
    toast('Bitte zuerst die KI-Direktverbindung einrichten (Einstellungen → KI-Direktverbindung).');
    return null;
  }
  return c;
}
// "KI-Analyse" (Einzeldokument) nutzt die KI-Direktverbindung.
window.__inboxAnalyze=async function(id){
  inboxSnapCacheClear(); // je Klick frische Falldaten (der Cache bündelt nur INNERHALB eines Laufs)
  const doc=inboxFindDoc(id);
  if(!doc)return;
  const c=inboxRequireAIConfig();
  if(!c)return;
  const btn=document.getElementById(`inboxAnalyzeBtn-${id}`);
  const oBtn=document.getElementById(`inboxOcrBtn-${id}`);
  if(btn){btn.disabled=true}
  if(oBtn)oBtn.disabled=true;
  try{
    await inboxAnalyzeCore(doc,c,btn);
    await renderInboxModal();
    toast('KI-Analyse abgeschlossen - bitte Vorschläge prüfen und anpassen.');
  }catch(e){
    // Ohne catch verschwand ein Fehler des KI-Aufrufs (ungueltiger Schluessel, Kontingent, 4xx der
    // API) als unhandled rejection in der Konsole - fuer den Nutzer sah es aus wie "Analyse fertig,
    // aber keine Vorschlaege" (gemeldeter Bug). Jetzt klare Rueckmeldung mit der API-Fehlermeldung.
    console.error('Posteingang KI-Analyse fehlgeschlagen:',e);
    try{window.__workToast&&window.__workToast.error('inbox-ai-'+String(doc.id||''),'KI-Analyse fehlgeschlagen: '+String(e&&e.message||e).slice(0,300),{title:'KI: Posteingang'});}catch(_e){}
    toast('KI-Analyse fehlgeschlagen: '+String(e&&e.message||e).slice(0,300),{type:'error'});
  }finally{
    // Der Button ist der Menü-Aufklapper („KI ▾"), nicht mehr die Aktion selbst: nach dem Re-Render
    // trägt er die Beschriftung schon; im Fehlerfall (kein Re-Render) muss sie hier zurückgesetzt
    // werden – sonst bliebe „Analysiere …" stehen.
    const b2=document.getElementById(`inboxAnalyzeBtn-${id}`);
    if(b2){b2.disabled=false;b2.textContent='KI ▾'}
    const o2=document.getElementById(`inboxOcrBtn-${id}`);if(o2)o2.disabled=false;
  }
};

/* --- Sammel-Aktionen (Nutzerwunsch "Eingangs-Workflow": Post scannen -> alles erkennen ->
   alles analysieren -> Schritte planen). Beide arbeiten sequenziell (OCR/KI sind ressourcen-
   intensiv), zeigen den Fortschritt (i/n) im Toolbar-Button und fassen Fehler in EINEM Toast
   zusammen statt je Dokument zu unterbrechen. --- */
function inboxSetBulkButtons(disabled){
  ['inboxBulkOcrBtn','inboxBulkAnalyzeBtn'].forEach(bid=>{const b=document.getElementById(bid);if(b)b.disabled=disabled});
}
window.__inboxOcrAll=async function(){
  const targets=inboxDocs.filter(d=>!d.ocrText);
  if(!targets.length){toast('Alle Dokumente haben bereits erkannten Text.');return}
  const btn=document.getElementById('inboxBulkOcrBtn');
  inboxSetBulkButtons(true);
  try{window.__workToast&&window.__workToast.start('inbox-ocr-all',{title:'OCR: Posteingang',message:`${targets.length} Dokument(e) werden verarbeitet …`,progress:.02});}catch(_e){}
  const fails=[];
  try{
    // Parallele Texterkennung (Nutzerwunsch): bis zu N Dokumente gleichzeitig (jede OCR läuft in
    // ihrem eigenen Worker → mehrere CPU-Kerne). Persistenz danach SEQUENZIELL, um Schreib-Races
    // auf der lokalen Gesamtliste zu vermeiden.
    const N=Math.max(2,Math.min((navigator.hardwareConcurrency||4)-1,4));
    let idx=0,done=0;
    async function runner(){
      while(idx<targets.length){const doc=targets[idx++];
        try{
          const ok=await inboxRunLocalOcr(doc,null);
          if(!ok)fails.push(inboxRenamedName(doc));
          else if(doc.status==='neu')doc.status='ocr';
        }catch(e){console.error(e);fails.push(inboxRenamedName(doc));}
        done++;try{window.__workToast&&window.__workToast.update('inbox-ocr-all',{title:'OCR: Posteingang',message:`Texterkennung ${done}/${targets.length} abgeschlossen`,current:done,total:targets.length});}catch(_e){}
      }
    }
    await Promise.all(Array.from({length:Math.min(N,targets.length)},runner));
    try{inboxCaseLabelsCache=await inboxCaseLabels();}catch(_e){}
    for(const doc of targets){if(doc.ocrText){try{inboxLocalGuess(doc,true);await inboxPersist(doc);}catch(e){console.error(e);}}}
  }finally{
    inboxSetBulkButtons(false);
    const b2=document.getElementById('inboxBulkOcrBtn');if(b2)b2.textContent='Texterkennung für alle (OCR)';
  }
  try{fails.length?window.__workToast.error('inbox-ocr-all',`${fails.length} Dokument(e) konnten nicht erkannt werden.`,{title:'OCR: Posteingang'}):window.__workToast.success('inbox-ocr-all','Texterkennung abgeschlossen.',{title:'OCR: Posteingang'});}catch(_e){}
  await renderInboxModal();
  toast(fails.length?`Texterkennung abgeschlossen - ${targets.length-fails.length} von ${targets.length} erfolgreich. Ohne Text: ${fails.join('; ')}`:`Texterkennung für ${targets.length} Dokument(e) abgeschlossen.`);
};
/* ===== KI-Weg B: JSON-Auftrag für einen externen Chatbot (Nutzerwunsch: Arbeiten OHNE API) =====
   Export: EIN JSON mit fertigem Prompt (`anweisung` = inboxPromptBody), dem Antwort-Schema und den
   erkannten Dokumenttexten – ungekürzt (die 12k-Kappung gilt nur für die Direkt-API).
   Import: das Antwort-JSON läuft durch DIESELBE Anwende-Logik wie die Direktverbindung
   (inboxApplyAiResult) – die beiden Wege können so nicht auseinanderlaufen.
   Zuordnung über die **Dokument-ID** (der Fallbeginn-Export korreliert nur über den Dateinamen – das
   ist bei gleichnamigen Dateien nicht eindeutig; hier bewusst die id). */
const INBOX_AI_JOB_TYPE='Posteingang-Analyseauftrag';
function inboxAiDownload(obj,name){
  const blob=new Blob([JSON.stringify(obj,null,2)],{type:'application/json'});
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();
  setTimeout(()=>{URL.revokeObjectURL(url);a.remove();},150);
}
/* async: das Büro-Gesamtbild und (im Rückfall) die Falldaten kommen online per Fetch.
   _version 3: „anweisung" enthält jetzt das BÜRO-GESAMTBILD mit den Daten ALLER Fälle sowie allen
   Terminen/Aufgaben; „fallbasis" je Dokument ist deshalb meist nur noch ein Verweis dorthin (vorher
   „vergleichsbasis" = die vollen Daten je Dokument, bei 10 Dokumenten zehnfach mitgeschleppt). */
async function inboxAiJobPayload(docs){
  const buero=await inboxBueroSnapshot();
  const basen=[];
  for(const d of docs)basen.push(await inboxDocSnapshot(d));
  return {
    _typ:INBOX_AI_JOB_TYPE,_version:3,erstelltAm:new Date().toISOString(),
    anweisung:inboxPromptBody(inboxCaseLabelsCache,buero),
    schema:inboxSchema(),
    hinweis:'Analysiere JEDES Objekt aus "dokumente" einzeln nach der "anweisung" (dort steht "OCR-TEXT" für das Feld "text"). Die vorhandenen Daten ALLER Fälle sowie alle Termine und Aufgaben stehen EINMAL in der "anweisung" unter „BÜRO-GESAMTBILD"; das Feld "fallbasis" je Dokument verweist auf den dort passenden Abschnitt „FALL: <Bezeichnung>". Schlage Änderungen immer nur für den Fall vor, zu dem das jeweilige Dokument gehört ("fall"); die übrigen Fälle dienen der Zuordnung, der Dublettenprüfung und der Erkennung von Terminkollisionen. Antworte AUSSCHLIESSLICH mit einem JSON-Objekt der Form {"ergebnisse":[{"id":"<id des Dokuments>", ...Felder gemäß "schema"}]}. Die "id" jedes Dokuments unverändert übernehmen. Kein Fließtext, kein Markdown, keine Code-Zäune.',
    dokumente:docs.map((d,i)=>({id:d.id,dateiname:d.fileName||'',fall:d.caseLabel||'',fallbasis:basen[i]||'',text:String(d.ocrText||'')}))
  };
}
/* Prompt zum KOPIEREN in einen externen Chat (Nutzerwunsch). Bewusst aus inboxAiJobPayload ABGELEITET,
   nicht neu zusammengebaut: der JSON-Weg und der Kopier-Weg sollen niemals auseinanderlaufen – gleiche
   Anweisung, gleiches Schema, gleiche Vergleichsbasis je Dokument. Unterschied ist nur die Verpackung:
   hier ein Fließtext, den man in ein Chatfenster einfügt; der Chat antwortet mit demselben JSON, das
   „Ergebnis ↑" wieder einliest. */
async function inboxAiPromptText(docs){
  const j=await inboxAiJobPayload(docs);
  const kopf=[
    j.anweisung,
    '',
    '=== SO ANTWORTEN ===',
    j.hinweis,
    '',
    'JSON-Schema für JEDEN Eintrag in "ergebnisse" (zusätzlich zur unveränderten "id" des Dokuments):',
    JSON.stringify(j.schema,null,2),
    '',
    `=== ${j.dokumente.length===1?'DOKUMENT':'DOKUMENTE ('+j.dokumente.length+')'} ===`
  ].join('\n');
  const teile=j.dokumente.map((d,i)=>[
    `--- Dokument ${i+1}/${j.dokumente.length} ---`,
    `id: ${d.id}`,
    `Dateiname: ${d.dateiname}`,
    `Fall dieses Dokuments: ${d.fall||'(keinem Fall zugeordnet)'}`,
    d.fallbasis||'(Keine Vergleichsbasis verfügbar – die bisherigen Daten dieses Falls sind unbekannt. oldValue="" lassen, KEIN mode="aenderung"/"loeschen".)',
    '',
    'OCR-TEXT:',
    '"""',
    String(d.text||''),
    '"""'
  ].join('\n'));
  return kopf+'\n'+teile.join('\n\n');
}
/* In die Zwischenablage legen. navigator.clipboard braucht einen sicheren Kontext (https oder
   localhost) – im Lokal-Modus läuft die Datei aber per file:// und die API fehlt dort. Deshalb der
   textarea+execCommand-Rückfall, sonst wäre der Knopf genau im Lokal-Modus wirkungslos. */
async function inboxCopyToClipboard(text){
  try{
    if(navigator.clipboard&&window.isSecureContext){await navigator.clipboard.writeText(text);return true}
  }catch(_e){}
  try{
    const ta=document.createElement('textarea');
    ta.value=text;ta.setAttribute('readonly','');
    ta.style.cssText='position:fixed;top:-1000px;left:-1000px;opacity:0';
    document.body.appendChild(ta);ta.select();ta.setSelectionRange(0,ta.value.length);
    const ok=document.execCommand('copy');
    ta.remove();
    return ok;
  }catch(_e){return false}
}
// Ohne erkannten Text ist ein Dokument für die KI wertlos → Texterkennung/-extraktion vorher nachziehen.
async function inboxAiEnsureText(docs,btn){
  const ready=[],fails=[];
  for(const d of docs){
    if(String(d.ocrText||'').trim()){ready.push(d);continue}
    let ok=false;try{ok=await inboxRunLocalOcr(d,btn)}catch(_e){ok=false}
    if(ok)ready.push(d);else fails.push(inboxRenamedName(d));
  }
  return {ready,fails};
}
/* Antwort-JSON auspacken. Standard: {"ergebnisse":[{id,…}]}. Zusätzlich tolerant gegenüber dem, was
   Chatbots sonst gern liefern: blankes Array, oder ein einzelnes Ergebnis-Objekt (ggf. in .ergebnis /
   .result verpackt) – letzteres nur, wenn ein Ziel-Dokument bekannt ist. */
function inboxAiExtractResults(raw,targetDoc){
  let o=raw;
  if(o&&!Array.isArray(o)&&o.ergebnis)o=o.ergebnis;
  if(o&&!Array.isArray(o)&&o.result)o=o.result;
  if(o&&!Array.isArray(o)&&Array.isArray(o.ergebnisse))return o.ergebnisse;
  if(Array.isArray(o))return o;
  if(inboxLooksLikeAiResult(o))return [o];
  return [];
}
function inboxAiConsume(raw,targetDoc){
  const list=inboxAiExtractResults(raw,targetDoc);
  const applied=[],skipped=[];
  // Genau EIN Ergebnis + bekanntes Ziel-Dokument → dorthin, auch ohne/mit abweichender id (der Nutzer
  // hat dieses Dokument ja explizit gewählt). Sonst strikt über die id zuordnen.
  const single=(list.length===1&&!!targetDoc);
  for(const r of list){
    if(!inboxLooksLikeAiResult(r)){skipped.push('unbekanntes Objekt');continue}
    const doc=single?targetDoc:inboxFindDoc(String(r.id||''));
    if(!doc){skipped.push(`id „${String(r.id||'—')}" nicht im Posteingang`);continue}
    inboxApplyAiResult(doc,r);applied.push(doc);
  }
  return {applied,skipped};
}
// Auftrag für EIN Dokument herunterladen.
window.__inboxAiJsonExport=async function(id){
  inboxSnapCacheClear();
  const doc=inboxFindDoc(id);if(!doc)return;
  const btn=document.getElementById(`inboxAnalyzeBtn-${id}`);
  try{
    const {ready}=await inboxAiEnsureText([doc],btn);
    if(!ready.length){toast('Aus dieser Datei konnte kein Text gelesen werden – Analyse-Auftrag nicht möglich.');return}
    await inboxAiPrepare();
    inboxAiDownload(await inboxAiJobPayload(ready),inboxAiJobName(doc));
    toast('Analyse-Auftrag als JSON heruntergeladen. Bei der KI verarbeiten und das Ergebnis über „Ergebnis ↑" einlesen.');
  }catch(e){toast('Auftrag konnte nicht erstellt werden: '+String(e&&e.message||e));}
  finally{inboxAiMenuOpen.delete(id);await inboxRerenderKeepScroll();}
};
// Auftrag für ALLE Dokumente im Posteingang (Nutzerwunsch) – bewusst ALLE, nicht nur die noch nicht
// analysierten: der JSON-Weg ist manuell, eine Neu-Analyse muss möglich bleiben.
window.__inboxAiJsonExportAll=async function(){
  inboxSnapCacheClear();
  const docs=inboxDocs.slice();
  if(!docs.length){toast('Der Posteingang ist leer.');return}
  const btn=document.getElementById('inboxBulkAnalyzeBtn');
  inboxSetBulkButtons(true);
  try{
    const {ready,fails}=await inboxAiEnsureText(docs,btn);
    if(!ready.length){toast('Für kein Dokument konnte Text gelesen werden – Auftrag nicht möglich.');return}
    await inboxAiPrepare();
    inboxAiDownload(await inboxAiJobPayload(ready),inboxAiJobNameAll(ready.length));
    toast(`Analyse-Auftrag für ${ready.length} Dokument(e) heruntergeladen${fails.length?` – ${fails.length} ohne erkennbaren Text übersprungen: ${fails.slice(0,3).join(', ')}`:''}. Ergebnis anschließend einlesen.`);
  }catch(e){toast('Auftrag konnte nicht erstellt werden: '+String(e&&e.message||e));}
  finally{inboxSetBulkButtons(false);inboxAiBulkMenuOpen=false;const b=document.getElementById('inboxBulkAnalyzeBtn');if(b)b.textContent='KI für alle ▾';await renderInboxModal();}
};
// Ergebnis-JSON einlesen. Ohne id-Argument = Sammel-Import (Zuordnung über die Dokument-ID).
window.__inboxAiJsonImport=async function(inp,id){
  const f=inp&&inp.files&&inp.files[0];if(inp)inp.value='';if(!f)return;
  let raw;
  try{raw=JSON.parse(await f.text())}
  catch(e){toast('Ungültiges JSON: '+String(e&&e.message||e));return}
  const target=id?inboxFindDoc(id):null;
  if(id&&!target){toast('Dokument nicht mehr im Posteingang.');return}
  try{
    await inboxAiPrepare();
    const {applied,skipped}=inboxAiConsume(raw,target);
    if(!applied.length){
      toast(`Kein passendes Ergebnis gefunden${skipped.length?` (${skipped.slice(0,2).join('; ')})`:''}. Erwartet: {"ergebnisse":[{"id":…}]} oder ein Ergebnis-Objekt.`);
      return;
    }
    for(const d of applied)await inboxPersist(d);
    if(id)inboxAiMenuOpen.delete(id);else inboxAiBulkMenuOpen=false;
    await renderInboxModal();
    toast(`KI-Ergebnis übernommen für ${applied.length} Dokument(e)${skipped.length?` – ${skipped.length} übersprungen`:''}. Bitte Vorschläge prüfen.`);
  }catch(e){toast('Import fehlgeschlagen: '+String(e&&e.message||e));}
};
/* „Prompt kopieren" (Nutzerwunsch): denselben Auftrag wie der JSON-Weg, aber als Text zum Einfügen in
   ein Chatfenster. Der Chat antwortet mit dem JSON, das „Ergebnis ↑" wieder einliest – deshalb steckt
   das Antwort-Schema mit im kopierten Text. Wie beim JSON-Export: Cache leeren (frische Falldaten),
   Text sicherstellen, inboxAiPrepare (Excel-Listen + Fall-Labels). */
async function inboxCopyPrompt(docs,btnId,label){
  inboxSnapCacheClear();
  const btn=document.getElementById(btnId);
  if(btn){btn.disabled=true;btn.textContent='Wird erstellt …'}
  try{
    const {ready,fails}=await inboxAiEnsureText(docs,btn);
    if(!ready.length){toast('Aus '+(docs.length===1?'dieser Datei':'diesen Dateien')+' konnte kein Text gelesen werden – Prompt nicht möglich.');return}
    await inboxAiPrepare();
    const text=await inboxAiPromptText(ready);
    const ok=await inboxCopyToClipboard(text);
    if(ok)toast(`Prompt kopiert (${ready.length} Dokument(e), ${Math.round(text.length/1000)}k Zeichen)${fails.length?` – ohne ${fails.length} ohne Text`:''}. In den Chat einfügen; die Antwort über „Ergebnis ↑" einlesen.`);
    else toast('Kopieren wurde vom Browser blockiert – bitte den Auftrag als JSON herunterladen.');
  }catch(e){toast('Prompt konnte nicht erstellt werden: '+String(e&&e.message||e));}
  finally{
    const b2=document.getElementById(btnId);
    if(b2){b2.disabled=false;b2.textContent=label}
  }
}
window.__inboxAiCopyPrompt=async function(id){
  const doc=inboxFindDoc(id);if(!doc)return;
  await inboxCopyPrompt([doc],`inboxCopyPromptBtn-${id}`,'Prompt kopieren ⧉');
  inboxAiMenuOpen.delete(id);await inboxRerenderKeepScroll();
};
window.__inboxAiCopyPromptAll=async function(){
  const docs=inboxDocs.slice();
  if(!docs.length){toast('Der Posteingang ist leer.');return}
  await inboxCopyPrompt(docs,'inboxBulkCopyPromptBtn','Prompt kopieren ⧉');
  inboxAiBulkMenuOpen=false;await inboxRerenderKeepScroll();
};
// Aufklapp-Zustand der KI-Menüs (Laufzeit): je Dokument eines, plus das Sammel-Menü der Toolbar.
// Es ist immer nur EIN Menü offen – Öffnen schließt die anderen.
const inboxAiMenuOpen=new Set();
let inboxAiBulkMenuOpen=false;
window.__inboxAiMenu=async function(id){
  const wasOpen=inboxAiMenuOpen.has(id);
  inboxAiMenuOpen.clear();inboxAiBulkMenuOpen=false;
  if(!wasOpen)inboxAiMenuOpen.add(id);
  await inboxRerenderKeepScroll();
};
window.__inboxAiBulkMenu=async function(){
  const wasOpen=inboxAiBulkMenuOpen;
  inboxAiMenuOpen.clear();
  inboxAiBulkMenuOpen=!wasOpen;
  await inboxRerenderKeepScroll();
};
window.__inboxAnalyzeAll=async function(){
  inboxSnapCacheClear(); // ein Lauf über viele Dokumente holt jeden Zielfall nur einmal
  const c=inboxRequireAIConfig();
  if(!c)return;
  // Nur Dokumente, die noch keine Analyse haben - bereits analysierte/verarbeitete bleiben
  // unangetastet (erneute Einzel-Analyse weiterhin ueber "KI-Analyse wiederholen" je Karte).
  const targets=inboxDocs.filter(d=>d.status!=='analysiert'&&d.status!=='verarbeitet');
  if(!targets.length){toast('Alle Dokumente sind bereits analysiert.');return}
  const btn=document.getElementById('inboxBulkAnalyzeBtn');
  inboxSetBulkButtons(true);
  try{window.__workToast&&window.__workToast.start('inbox-ai-all',{title:'KI: Posteingang',message:`${targets.length} Dokument(e) werden analysiert …`,progress:.02});}catch(_e){}
  const fails=[];
  try{
    for(let i=0;i<targets.length;i++){
      const doc=targets[i];
      try{window.__workToast&&window.__workToast.update('inbox-ai-all',{title:'KI: Posteingang',message:`KI-Analyse ${i+1}/${targets.length}: ${inboxRenamedName(doc)}`,current:i,total:targets.length});}catch(_e){}
      try{await inboxAnalyzeCore(doc,c,btn)}
      catch(e){console.error('Posteingang KI-Analyse fehlgeschlagen:',e);fails.push(`${inboxRenamedName(doc)}: ${String(e&&e.message||e).slice(0,120)}`)}
    }
  }finally{
    inboxSetBulkButtons(false);
    inboxAiBulkMenuOpen=false; // Menü nach der Ausführung schließen
    const b2=document.getElementById('inboxBulkAnalyzeBtn');if(b2)b2.textContent='KI für alle ▾';
  }
  await renderInboxModal();
  try{fails.length?window.__workToast.error('inbox-ai-all',`KI-Analyse: ${targets.length-fails.length}/${targets.length} erfolgreich.`,{title:'KI: Posteingang'}):window.__workToast.success('inbox-ai-all','KI-Analyse abgeschlossen.',{title:'KI: Posteingang'});}catch(_e){}
  toast(fails.length?`KI-Analyse abgeschlossen - ${targets.length-fails.length} von ${targets.length} erfolgreich. Fehler: ${fails.join(' | ')}`:`KI-Analyse für ${targets.length} Dokument(e) abgeschlossen - bitte Vorschläge prüfen.`,fails.length?{type:'error'}:{});
};

/* --- Feld-/Vorschlags-Aenderungen (ohne Voll-Rerender, damit der Fokus erhalten bleibt) --- */
window.__inboxCasePick=function(id,caseId){
  const doc=inboxFindDoc(id);if(!doc)return;
  const hit=inboxCasesCache.find(c=>c.id===String(caseId||''));
  doc.caseId=hit?hit.id:'';doc.caseLabel=hit?hit.label:'';
  const nameEl=document.getElementById('inboxName-'+id);if(nameEl)nameEl.textContent=inboxRenamedName(doc);
  inboxPersist(doc);
};
window.__inboxField=function(id,key,value){
  const doc=inboxFindDoc(id);
  if(!doc)return;
  doc[key]=key==='shortDesc'?inboxLimitWords(value,3):value;
  if(key==='caseLabel')doc.caseId='';
  // Manuell geändertes Datum schützen (die lokale Heuristik überschreibt es dann nicht mehr).
  if(key==='receivedDate')doc._dateEdited=true;
  const nameEl=document.getElementById(`inboxName-${id}`);
  if(nameEl)nameEl.textContent=inboxRenamedName(doc);
  inboxPersist(doc);
};
window.__inboxSugField=function(id,i,key,value){
  const doc=inboxFindDoc(id);
  if(!doc||!doc.suggestions||!doc.suggestions[i])return;
  doc.suggestions[i][key]=value;
  inboxPersist(doc);
};
// Feld setzen UND neu rendern (für Auswahlfelder, die die Maske umbauen, z. B. Vorsorge Setzen/Entfernen).
window.__inboxSugFieldRR=async function(id,i,key,value){
  const doc=inboxFindDoc(id);if(!doc||!doc.suggestions||!doc.suggestions[i])return;
  const s=doc.suggestions[i];
  s[key]=value;
  // Zielwechsel Fall⟷Büro: die geladene Kontaktliste gehört zum ANDEREN Adressbuch – verwerfen, sonst
  // zeigt der Picker fremde Einträge und matchId zeigt ins Leere. Der Render lädt neu.
  if(key==='target'){delete s._contacts;delete s._cLoading;s.matchId='';}
  await inboxPersist(doc);await inboxRerenderKeepScroll();
};
// Feld einer Aktions-Eingabemaske (Direkt-Schreiben) setzen (liegt unter s.form).
window.__inboxSugActionField=async function(id,i,key,value){
  const doc=inboxFindDoc(id);if(!doc||!doc.suggestions||!doc.suggestions[i])return;
  const s=doc.suggestions[i];s.form=s.form||{};s.form[key]=value;
  await inboxPersist(doc);
  if(s.actionKey==='buero.profile'&&key==='field')await inboxRerenderKeepScroll();
};
// Aktionsmodus (Direkt umsetzen / Vorbereiten) wechseln – neu rendern, damit die Maske ein-/ausblendet.
window.__inboxSugActionMode=async function(id,i,mode){
  const doc=inboxFindDoc(id);if(!doc||!doc.suggestions||!doc.suggestions[i])return;
  const s=doc.suggestions[i];s.mode=(mode==='vorbereiten')?'vorbereiten':'direkt';
  await inboxPersist(doc);await inboxRerenderKeepScroll();
};
// Fahrtkosten-Maske: Kilometer aus Start-/Zieladresse über den eingestellten Kartenanbieter (wie im
// Fahrtenbuch, window.__mileageDistanceKm) berechnen und in s.form.kilometer eintragen.
window.__inboxActionCalcKm=async function(id,i){
  const doc=inboxFindDoc(id);if(!doc||!doc.suggestions||!doc.suggestions[i])return;
  const s=doc.suggestions[i];const f=s.form||{};
  if(typeof window.__mileageDistanceKm!=='function'){toast('Entfernungsberechnung nicht verfügbar.');return;}
  const start=String(f.startAdresse||'').trim(),ziel=String(f.zielAdresse||'').trim();
  if(!start||!ziel){toast('Bitte zuerst Start- und Zieladresse eintragen.');return;}
  toast('Entfernung wird berechnet …');
  try{
    const km=await window.__mileageDistanceKm(start,ziel);
    s.form=s.form||{};s.form.kilometer=String(km);
    await inboxPersist(doc);await inboxRerenderKeepScroll();
    toast(`Entfernung: ${km} km – in „Kilometer" übernommen.`);
  }catch(e){toast('Entfernungsberechnung fehlgeschlagen: '+(e.message||e));}
};
// Setzt den neuen Wert EINER Feldänderung innerhalb eines Stammdaten-Themenkomplexes (verschachtelt).
window.__inboxSugStammField=async function(id,i,fi,value){
  const doc=inboxFindDoc(id);
  if(!doc||!doc.suggestions||!doc.suggestions[i])return;
  const s=doc.suggestions[i];if(!Array.isArray(s.fields)||!s.fields[fi])return;
  s.fields[fi].newValue=value;
  await inboxPersist(doc);
  // Bei Ausweisen bestimmt die Art die zulässige Statusliste. Nach einem Art-Wechsel wird nur
  // diese Vorschlagszeile neu gezeichnet; der bereits eingegebene Status bleibt erhalten.
  if((s.section==='identifiers'||s.section==='handkasse')&&s.fields[fi].path==='type')await inboxRerenderKeepScroll();
};
// Listeneinträge einer Sektion des GEÖFFNETEN Falls (für Ändern/Löschen im Posteingang). Liefert
// null, wenn der Vorschlag NICHT den geöffneten Fall betrifft (dann Hinweis „Fall öffnen"). idx =
// echter Array-Index; tagged=true → aus der Schuldenregulierung gespiegelt (dort read-only).
function inboxEntryLabel(e,idx,kf){return (String((kf&&e&&e[kf])||'').trim()||('Eintrag '+(idx+1)))+(e&&e.amount!=null&&e.amount!==''?(' · '+e.amount):(e&&e.total!=null&&e.total!==''?(' · '+e.total):''));}
// Cross-Fall möglich? (Online, Zielfall über caseLabel bekannt, NICHT der geöffnete Fall.)
function inboxCanCrossCase(doc){return !inboxIsLocal()&&!inboxDocIsOpenCase(doc)&&!!(doc&&doc.caseLabel);}
// Listeneinträge einer Sektion: geöffneter Fall → live aus state; sonst (Cross-Fall) → gecacht per Prefetch.
// Rückgabe: Array | 'loading' | null.
function inboxSectionEntries(section,doc,s){
  try{
    // Synchron verfügbar sind: der geöffnete Fall (state) und – LOKAL – jeder fremde Fall aus der
    // caseRegistry (entry.state.caseData). Nur online braucht ein fremder Fall den Prefetch (s._entries).
    let cd=null;
    if(inboxDocIsOpenCase(doc))cd=(typeof state!=='undefined'&&state&&state.caseData)?state.caseData:null;
    else if(inboxIsLocal()){try{cd=inboxLocalTarget(doc).caseData}catch(_e){cd=null}}
    if(cd){
      const arr=inboxArrAtPath(cd,section);
      const kf=INBOX_SECTION_KEYFIELD[section]||'';
      return arr.map((e,idx)=>({idx,tagged:!!(e&&e.source==='schuldenregulierung'),keyVal:String((kf&&e&&e[kf])||''),label:inboxEntryLabel(e,idx,kf),data:e}));
    }
    if(s){
      if(s._entriesLoading)return 'loading';
      if(Array.isArray(s._entries)&&s._entriesFor===section)return s._entries;
    }
    return null;
  }catch(_e){return null}
}
// Sektions-Array des (nicht geöffneten) Zielfalls vom Server laden.
async function inboxLoadCaseArray(doc,section){
  try{
    const caseId=await inboxResolveCaseId(doc);
    const res=await fetch(`/api/cases/${encodeURIComponent(caseId)}/stammdaten`,{credentials:'same-origin'});
    if(!res.ok)return null;
    const sd=await res.json();
    return {caseId,arr:inboxArrAtPath(sd&&sd.data?sd.data:{},section)};
  }catch(_e){return null}
}
// Cross-Fall-Eintragsliste in den Vorschlag laden (Auswahl beim Ändern/Löschen).
async function inboxPrefetchEntries(doc,s){
  s._entriesLoading=true;await inboxRerenderKeepScroll();
  const r=await inboxLoadCaseArray(doc,s.section);
  s._entriesLoading=false;
  if(r){const kf=INBOX_SECTION_KEYFIELD[s.section]||'';
    s._entries=(r.arr||[]).map((e,idx)=>({idx,tagged:!!(e&&e.source==='schuldenregulierung'),keyVal:String((kf&&e&&e[kf])||''),label:inboxEntryLabel(e,idx,kf),data:e}));
    s._entriesFor=s.section;
  }else{s._entries=null;s._entriesFor='';}
  await inboxRerenderKeepScroll();
}
// Sektion eines Stammdaten-Vorschlags wechseln → beschriftete Felder neu aufbauen (Werte je Schlüssel
// übernehmen, soweit vorhanden). mode auf „neu" zurücksetzen (frische Eingabemaske).
window.__inboxSugSection=async function(id,i,section){
  const doc=inboxFindDoc(id);if(!doc||!doc.suggestions||!doc.suggestions[i])return;
  const s=doc.suggestions[i];
  const old={};(Array.isArray(s.fields)?s.fields:[]).forEach(f=>{if(f.path)old[f.path]=f.newValue;});
  s.section=section||'';
  s.matchIdx=null;s.matchKeyVal='';s._entries=null;s._entriesFor='';
  if(!s.section){s.mode='aenderung';s.fields=[];}
  else{s.mode='neu';s.fields=inboxSectionFieldRows(s.section).map(f=>({...f,newValue:old[f.path]!=null?old[f.path]:''}));if(!s.topic||INBOX_SECTION_LABELS[section])s.topic=INBOX_SECTION_LABELS[section]||s.topic;}
  await inboxPersist(doc);await inboxRerenderKeepScroll();
};
// Modus eines Stammdaten-Sektions-Vorschlags wechseln (Neu / Ändern / Löschen).
window.__inboxSugMode=async function(id,i,mode){
  const doc=inboxFindDoc(id);if(!doc||!doc.suggestions||!doc.suggestions[i])return;
  const s=doc.suggestions[i];s.mode=(mode==='neu'||mode==='aenderung'||mode==='loeschen')?mode:'neu';
  s.matchIdx=null;s.matchKeyVal='';
  if(s.mode==='neu'){s._entries=null;s._entriesFor='';if(s.section)s.fields=inboxSectionFieldRows(s.section);await inboxPersist(doc);await inboxRerenderKeepScroll();return;}
  await inboxPersist(doc);await inboxRerenderKeepScroll();
  if((s.mode==='aenderung'||s.mode==='loeschen')&&inboxCanCrossCase(doc))await inboxPrefetchEntries(doc,s);
};
// Bestehenden Listeneintrag zum Ändern/Löschen wählen (Sektions-Vorschlag). Bei „Ändern" die
// aktuellen Werte in die Felder laden – aus dem State (geöffneter Fall) oder dem Cross-Fall-Cache.
window.__inboxSugPickEntry=async function(id,i,idxStr){
  const doc=inboxFindDoc(id);if(!doc||!doc.suggestions||!doc.suggestions[i])return;
  const s=doc.suggestions[i];const idx=idxStr===''?null:Number(idxStr);
  s.matchIdx=(idx==null||isNaN(idx))?null:idx;
  const entries=inboxSectionEntries(s.section,doc,s);
  const ent=(Array.isArray(entries)&&s.matchIdx!=null)?entries.find(e=>e.idx===s.matchIdx):null;
  s.matchKeyVal=ent?ent.keyVal:'';
  if(s.mode==='aenderung'&&ent){
    let cur=ent.data||null;
    if(!cur&&inboxDocIsOpenCase(doc)&&typeof state!=='undefined'&&state.caseData){cur=(inboxArrAtPath(state.caseData,s.section)||[])[s.matchIdx]||{};}
    cur=cur||{};
    s.fields=inboxSectionFieldRows(s.section).map(f=>({...f,newValue:cur[f.path]!=null?String(cur[f.path]):''}));
  }
  await inboxPersist(doc);await inboxRerenderKeepScroll();
};
// Skalares Stammdatenfeld hinzufügen (Person/Verfahren/Gesundheit) – Label + bisheriger Wert aus dem Fall.
window.__inboxSugAddScalarField=async function(id,i,path){
  const doc=inboxFindDoc(id);if(!doc||!doc.suggestions||!doc.suggestions[i]||!path)return;
  const s=doc.suggestions[i];s.fields=Array.isArray(s.fields)?s.fields:[];
  if(s.fields.some(f=>f.path===path)){toast('Dieses Feld ist bereits in der Liste.');return;}
  let oldVal='';try{if(inboxDocIsOpenCase(doc)&&typeof state!=='undefined'&&state.caseData){const v=inboxReadPath(state.caseData,path);if(v!=null)oldVal=String(v);}}catch(_e){}
  s.fields.push({path,label:inboxStammLabel(path),oldValue:oldVal,newValue:oldVal});
  await inboxPersist(doc);await inboxRerenderKeepScroll();
  const row=document.querySelector(`#inboxSug-${doc.id}-${i} .sug-stamm-field:last-of-type input.sug-stamm-new`);
  if(row){row.focus();row.select&&row.select();}
};
// Feld-Combobox: getippten/gewählten Text (aus der gruppierten Datalist) zum Pfad auflösen und ergänzen.
// Kein Treffer (Teileingabe/Tippfehler) → nichts tun, Text bleibt zum Weiterschreiben stehen.
window.__inboxSugPickScalarField=function(id,i,el){
  if(!el)return;const path=inboxStammResolveField(el.value);
  if(path)window.__inboxSugAddScalarField(id,i,path); // re-rendert → frisches, leeres Suchfeld
};
window.__inboxSugRemoveField=async function(id,i,fi){
  const doc=inboxFindDoc(id);if(!doc||!doc.suggestions||!doc.suggestions[i])return;
  const s=doc.suggestions[i];if(!Array.isArray(s.fields))return;
  s.fields.splice(fi,1);
  await inboxPersist(doc);await inboxRerenderKeepScroll();
};
// Schuld-/Frist-Vorschlag: Modus wechseln (Neu/Ändern/Löschen) bzw. bestehenden Eintrag wählen.
// Schuld-/Frist-Auswahlliste (Ändern/Löschen): geöffneter Fall → live; Cross-Fall → gecacht.
// Rückgabe: Array [{id,label,data}] | 'loading' | null.
function inboxRefList(doc,s){
  if(inboxDocIsOpenCase(doc)){
    if(s.kind==='schuld')return (typeof window.__srListDebts==='function')?window.__srListDebts():[];
    if(s.kind==='frist')return (typeof window.__frListFristen==='function')?window.__frListFristen():[];
    return [];
  }
  // LOKAL, fremder Fall: synchron aus dem Registry-Eintrag. Beschriftung wie in den Modul-APIs
  // (__srListDebts/__frListFristen), die hier NICHT nutzbar sind – sie lesen den geöffneten Fall.
  if(inboxIsLocal()){
    let cd=null;try{cd=inboxLocalTarget(doc).caseData}catch(_e){return null}
    const arr=k=>Array.isArray(cd[k])?cd[k]:[];
    if(s.kind==='schuld')return arr('schuldenregulierung').filter(Boolean).map(d=>({id:d.id,label:(d.glaeubiger||'(ohne Gläubiger)')+(d.aktenzeichen?(' · '+d.aktenzeichen):'')}));
    if(s.kind==='frist')return arr('fristen').filter(f=>f&&f.source!=='schuldenregulierung').map(f=>({id:f.id,label:(f.title||'(ohne Titel)')+(f.dueDate?(' · fällig '+f.dueDate):'')}));
    return [];
  }
  if(s._refLoading)return 'loading';
  if(Array.isArray(s._refList))return s._refList;
  return null;
}
async function inboxPrefetchRefList(doc,s){
  s._refLoading=true;await inboxRerenderKeepScroll();
  let list=null;
  try{
    const caseId=await inboxResolveCaseId(doc);
    if(s.kind==='schuld'&&typeof window.__srListDebtsForCase==='function')list=await window.__srListDebtsForCase(caseId);
    else if(s.kind==='frist'&&typeof window.__frListForCase==='function')list=await window.__frListForCase(caseId);
  }catch(_e){list=null;}
  s._refLoading=false;s._refList=Array.isArray(list)?list:null;
  await inboxRerenderKeepScroll();
}
window.__inboxSugRefMode=async function(id,i,mode){
  const doc=inboxFindDoc(id);if(!doc||!doc.suggestions||!doc.suggestions[i])return;
  const s=doc.suggestions[i];s.mode=(mode==='neu'||mode==='aenderung'||mode==='loeschen')?mode:'neu';
  s.matchId='';s._refList=null;
  await inboxPersist(doc);await inboxRerenderKeepScroll();
  if((s.mode==='aenderung'||s.mode==='loeschen')&&inboxCanCrossCase(doc))await inboxPrefetchRefList(doc,s);
};
window.__inboxSugRefPick=async function(id,i,refId){
  const doc=inboxFindDoc(id);if(!doc||!doc.suggestions||!doc.suggestions[i])return;
  const s=doc.suggestions[i];s.matchId=refId||'';
  // Bei „Ändern" die aktuellen Werte laden – aus dem State (offener Fall) oder dem Cross-Fall-Cache.
  if(s.mode==='aenderung'&&s.matchId){
    let d=null;
    if(inboxDocIsOpenCase(doc)&&typeof state!=='undefined'&&state.caseData){
      const src=s.kind==='schuld'?(state.caseData.schuldenregulierung||[]):(state.caseData.fristen||[]);
      d=src.find(x=>x&&x.id===s.matchId)||null;
    }else if(Array.isArray(s._refList)){
      const e=s._refList.find(x=>x&&x.id===s.matchId);d=e&&e.data||null;
    }
    if(d){
      if(s.kind==='schuld'){['glaeubiger','kategorie','aktenzeichen','hauptforderung','mahnkosten','bearbeitungskosten','prozesskosten','ratenhoehe','ratenintervall','status','forderungsbeginn','verwendungszweck'].forEach(k=>{if(d[k]!=null)s[k]=String(d[k]);});const bv=d.bankverbindung||{};s.iban=String(bv.iban||'');s.bic=String(bv.bic||'');s.kontoinhaber=String(bv.kontoinhaber||'');s.bankname=String(bv.bank||'');}
      else if(s.kind==='frist'){['title','category','institution','baseDate','dueDate','interval','note'].forEach(k=>{if(d[k]!=null)s[k]=String(d[k]);});}
    }
  }
  await inboxPersist(doc);await inboxRerenderKeepScroll();
};
// Aufgabenkreise-Vorschlag: Name/Einwilligungsvorbehalt einer Zeile setzen bzw. Zeile ergänzen/entfernen.
window.__inboxSugTaskAreaField=function(id,i,ai,value){
  const doc=inboxFindDoc(id);if(!doc||!doc.suggestions||!doc.suggestions[i])return;
  const s=doc.suggestions[i];if(!Array.isArray(s.areas)||!s.areas[ai])return;
  s.areas[ai].name=value;
  inboxPersist(doc);
};
window.__inboxSugTaskAreaConsent=function(id,i,ai,checked){
  const doc=inboxFindDoc(id);if(!doc||!doc.suggestions||!doc.suggestions[i])return;
  const s=doc.suggestions[i];if(!Array.isArray(s.areas)||!s.areas[ai])return;
  s.areas[ai].consentReservation=!!checked;
  inboxPersist(doc);
};
window.__inboxSugTaskAreaAdd=async function(id,i){
  const doc=inboxFindDoc(id);if(!doc||!doc.suggestions||!doc.suggestions[i])return;
  const s=doc.suggestions[i];s.areas=Array.isArray(s.areas)?s.areas:[];
  s.areas.push({name:'',consentReservation:false});
  await inboxPersist(doc);
  await inboxRerenderKeepScroll();
  const row=document.querySelector(`#inboxSug-${doc.id}-${i} .sug-taskarea-row:last-of-type input[type=text]`);
  if(row)row.focus();
};
window.__inboxSugTaskAreaRemove=async function(id,i,ai){
  const doc=inboxFindDoc(id);if(!doc||!doc.suggestions||!doc.suggestions[i])return;
  const s=doc.suggestions[i];if(!Array.isArray(s.areas))return;
  s.areas.splice(ai,1);
  await inboxPersist(doc);
  await inboxRerenderKeepScroll();
};
// Frist-Handler (Modul 3): Art setzen/entfernen, Feld ändern, Fälligkeit neu berechnen.
window.__inboxFristType=function(id,value){
  const doc=inboxFindDoc(id);if(!doc)return;
  if(!value){doc.frist=null;}
  else{
    const prev=doc.frist||{};
    const base=prev.baseDate||(/^\d{4}-\d{2}-\d{2}$/.test(doc.receivedDate||'')?doc.receivedDate:'');
    const due=prev.dueDate||(base?inboxAddOneMonth(base):'');
    doc.frist={type:value,baseDate:base,dueDate:due,status:prev.status||'offen',note:prev.note||''};
  }
  inboxPersist(doc);
  inboxRerenderKeepScroll();
  if(window.__refreshBueroIndicator)window.__refreshBueroIndicator();
};
window.__inboxFristField=function(id,key,value){
  const doc=inboxFindDoc(id);if(!doc||!doc.frist)return;
  doc.frist[key]=value;
  inboxPersist(doc);
  inboxRerenderKeepScroll();
  if(window.__refreshBueroIndicator)window.__refreshBueroIndicator();
};
window.__inboxFristRecalc=function(id){
  const doc=inboxFindDoc(id);if(!doc||!doc.frist)return;
  if(!doc.frist.baseDate){toast('Bitte zuerst ein Bescheiddatum eintragen.');return}
  doc.frist.dueDate=inboxAddOneMonth(doc.frist.baseDate);
  inboxPersist(doc);
  inboxRerenderKeepScroll();
  if(window.__refreshBueroIndicator)window.__refreshBueroIndicator();
};
// Erkannte Frist aus dem Posteingang in das Fristenmenü des aktuell geöffneten Falls übernehmen.
window.__inboxFristToMenu=function(id){
  const doc=inboxFindDoc(id);if(!doc||!doc.frist||!doc.frist.type){toast('Für dieses Dokument ist keine Frist hinterlegt.');return}
  if(typeof window.__frImportFrist!=='function'){toast('Fristenmenü nicht verfügbar.');return}
  const f=doc.frist;
  const ok=window.__frImportFrist({type:f.type,title:(f.type==='widerspruch'?'Widerspruch':f.type==='antrag'?'Antrag':'Frist')+(doc.sender?(' – '+doc.sender):(doc.shortDesc?(' – '+doc.shortDesc):'')),institution:doc.sender||'',baseDate:f.baseDate||'',dueDate:f.dueDate||'',note:(f.note||'')+(doc.fileName?(' · Quelle: '+doc.fileName):'')});
  if(ok){toast('Frist ins Fristenmenü übernommen (aktuell geöffneter Fall).');}
};
// Erkanntes genehmigungspflichtiges Geschäft in das Menü Genehmigungen des offenen Falls übernehmen.
window.__inboxGenehmigungToMenu=function(id){
  const doc=inboxFindDoc(id);if(!doc||!doc.genehmigung){toast('Für dieses Dokument ist kein genehmigungspflichtiges Geschäft hinterlegt.');return}
  if(typeof window.__apImportFromInbox!=='function'){toast('Genehmigungen-Menü nicht verfügbar.');return}
  const g=doc.genehmigung;
  const ok=window.__apImportFromInbox({art:g.art||'',vorgang:g.vorgang||doc.shortDesc||'',reason:(g.reason||'')+(doc.fileName?(' · Quelle: '+doc.fileName):'')});
  if(ok){doc.genehmigung.status='uebernommen';inboxPersist(doc);inboxRerenderKeepScroll();toast('Als Genehmigungsvorgang (beabsichtigt / Entwurf) übernommen.');if(window.__refreshApprovalsIndicator)window.__refreshApprovalsIndicator();}
};
/* „Zum Dokument": öffnet die im Vorschlag gewählte Dokumentart direkt im Dokumentenmenü. Die Dokumentart
   ist ein REPORTS-TITEL (siehe inboxDocTypes) → hier auf die reportId auflösen; „Freidokument" landet in
   free_document (dorthin schreibt auch inboxApplyDoc). openReport arbeitet IMMER auf dem GEÖFFNETEN Fall –
   gehört das Schreiben zu einem anderen Fall, würde das falsche Dokument aufgehen: dann lieber ehrlich
   abbrechen statt still danebenzugreifen. */
window.__inboxDocToMenu=function(id,i){
  const doc=inboxFindDoc(id);if(!doc||!doc.suggestions||!doc.suggestions[i])return;
  const s=doc.suggestions[i];
  if(typeof openReport!=='function'){toast('Dokumentenmenü nicht verfügbar.');return}
  if(!inboxDocIsOpenCase(doc)){toast(`Dieses Schreiben gehört zu „${doc.caseLabel||'einem anderen Fall'}" – bitte diesen Fall öffnen, sonst würde das Dokument des gerade geöffneten Falls aufgehen.`);return}
  const type=String(s.docType||'').trim()||'Freidokument';
  const rep=(typeof REPORTS!=='undefined'&&Array.isArray(REPORTS)?REPORTS:[]).find(r=>r&&r.title===type);
  const rid=rep?rep.id:'free_document';
  try{window.closeModal&&window.closeModal();}catch(_e){}
  setTimeout(()=>{
    try{
      /* openReport() rendert NUR IN den Arbeitsbereich hinein – es wechselt nicht dorthin. Wird der
         Posteingang von der Startseite aus geöffnet, landete man deshalb wieder im Hauptmenü, während
         das Dokument unsichtbar im verborgenen #workspace stand (Nutzerbericht). Gleiche Weiche wie
         __finOpenReport (~43895) und ~45670: im Arbeitsbereich direkt openReport, sonst
         openReportFromStart (setzt currentReport und ruft enterWorkspace, das selbst rendert).
         Klasse statt .hidden-Property prüfen – nicht jeder Umschaltpfad pflegt die Property. */
      const ws=document.getElementById('workspace');
      const inWorkspace=!!(ws&&!ws.classList.contains('hidden'));
      if(!inWorkspace&&typeof openReportFromStart==='function')openReportFromStart(rid);
      else (window.openReport||openReport)(rid);
    }catch(_e){}
  },60);
};
window.__inboxSugToggle=function(id,i,checked){
  const doc=inboxFindDoc(id);
  if(!doc||!doc.suggestions||!doc.suggestions[i])return;
  doc.suggestions[i].accepted=!!checked;
  inboxPersist(doc);
  const card=document.getElementById('inboxName-'+id)?.closest('.inbox-doc-card'),pending=doc.suggestions.filter(s=>s.accepted&&!s.applied).length;
  const apply=card?.querySelector('.inbox-apply-btn');if(apply){apply.disabled=!pending;apply.textContent='Übernehmen'+(pending?' ('+pending+')':'')}
  const mobile=card?.closest('.mc-view');if(mobile)for(const btn of mobile.querySelectorAll('.mobile-ui-actions button'))if(btn.textContent.trim()==='Vorschläge übernehmen')btn.disabled=!pending;
};
// Nutzerwunsch "Eingangs-Workflow": Vorschlaege auch MANUELL ergaenzen (weitere Termine, Aufgaben,
// Dokumentationseintraege, zu erstellende Dokumente) und einzelne Vorschlaege wieder loeschen -
// unabhaengig davon, ob die KI-Analyse gelaufen ist. Beide Aktionen rendern die Karte neu (die
// Zeilen-Inputs adressieren per Index); die Scrollposition des Modals bleibt dabei erhalten.
// Ziel-Scrollposition, solange ein Re-Render läuft (siehe inboxRerenderKeepScroll).
let inboxScrollWanted=null;
async function inboxRerenderKeepScroll(){
  // Der wirkliche Scrollcontainer ist die Liste #inboxList (.modal-scroll, flex:1 + overflow:auto) –
  // die .modal-box hat overflow:hidden und scrollt NIE (ihr scrollTop ist immer 0). Vorher wurde die
  // .modal-box gesichert/wiederhergestellt → jeder Re-Render (Feld/Select-onchange, Zu-/Aufklappen)
  // setzte die Liste auf den Anfang zurück („springt an den Anfang", Klappen wirkte kaputt). Bugfix:
  // die Scrollposition der Liste selbst merken und danach am neu aufgebauten #inboxList wiederherstellen.
  //
  // inboxScrollWanted deckt den ÜBERLAPPENDEN Fall ab (Bug „Beim Ändern/Löschen einer Genehmigung
  // springt die Liste an den Anfang"): inboxEditBar stößt beim Rendern einer „Ändern"/„Löschen"-Zeile
  // inboxPrefetchMod an, das nach dem Laden SELBST wieder hierher zurückkommt. Für genehmigung liefert
  // inboxModListEntries synchron (window.__apListForInbox – kein fetch, anders als event/todo/doku),
  // der Prefetch ist also schon im nächsten Microtask fertig – mitten in der Lücke, die das `await`
  // unten aufreißt: Die Liste ist dann zwar neu gebaut, aber noch NICHT wiederhergestellt, ihr
  // scrollTop steht auf 0. Ein zweiter Aufruf würde diese 0 als „aktuelle Position" lesen und
  // zuletzt zurückschreiben (letzter Schreiber gewinnt) → Sprung an den Anfang. Deshalb: solange ein
  // Re-Render offen ist, das offene Ziel weiterreichen statt den transienten DOM-Wert zu lesen.
  const scroller=document.getElementById('inboxList');
  const top=(inboxScrollWanted!==null)?inboxScrollWanted:(scroller?scroller.scrollTop:0);
  inboxScrollWanted=top;
  try{
    await renderInboxModal(true); // skipLoad: NICHT vom Server neu laden – erhält Laufzeitfelder, verhindert Render-Schleife
    const scroller2=document.getElementById('inboxList');
    if(scroller2)scroller2.scrollTop=top;
  }finally{
    // Nur die eigene Reservierung freigeben – ein inzwischen gestartetes neueres Ziel bleibt stehen.
    if(inboxScrollWanted===top)inboxScrollWanted=null;
  }
}
// preset (optional): {section, topic, scalar, sections} aus INBOX_PLAN_MODULES – legt die Vorbelegung
// für neue Stammdaten-Vorschläge fest (Sektion + beschriftete Felder), damit der Nutzer sofort eine
// echte Eingabemaske statt einer leeren Pfad-Zeile bekommt.
window.__inboxSugAdd=async function(id,kind,preset){
  const doc=inboxFindDoc(id);
  if(!doc)return;
  preset=preset||{};
  doc.suggestions=Array.isArray(doc.suggestions)?doc.suggestions:[];
  const base={accepted:true,applied:false};
  if(kind==='event')doc.suggestions.push({kind,...base,alsoDoku:true,mode:'neu',matchId:'',title:'',date:'',time:'',endTime:'',allDay:false,location:'',onlineUrl:'',note:'',connectionId:'local',calendarRef:''});
  else if(kind==='todo')doc.suggestions.push({kind,...base,alsoDoku:true,mode:'neu',matchId:'',title:'',dueDate:'',priority:'normal',note:''});
  else if(kind==='followup')doc.suggestions.push({kind,...base,alsoDoku:true,mode:'neu',matchId:'',title:'',dueDate:'',priority:'normal',note:'',reason:''});
  else if(kind==='doku')doc.suggestions.push({kind,...base,mode:'neu',matchId:'',actorGroup:'',actor:'',type:'',detail:'',contactType:'',freeDetail:'',note:''});
  else if(kind==='kontakt')doc.suggestions.push({kind,...base,date:'',art:'',note:''});
  else if(kind==='gdp')doc.suggestions.push({kind,...base,mode:'neu',matchId:'',targetTitle:'',entryType:preset.entryType||'goal',title:'',description:'',area:'',status:'Offen',priority:'Normal',responsible:'',targetDate:'',reviewDate:'',source:'',progress:0,favorite:false,smart:{formulation:'',specific:'',measurable:'',attractive:'',realistic:'',timeBound:''},decision:{question:'',will:'',options:'',support:'',result:'',reasoning:'',decisionDate:''},reason:''});
  else if(kind==='stammdaten'){
    if(preset.scalar){
      // Skalares Stammdatenfeld (Person/Verfahren/Gesundheit): leere Auswahl – Feld über den Picker wählen.
      doc.suggestions.push({kind,...base,topic:preset.topic||'',section:'',mode:'aenderung',moduleKey:preset.key||'',fields:[],reason:''});
    }else{
      // Listen-Sektion (Vermögen/Lebensunterhalt/Gesundheit/Kassenbuch/…): beschriftete Felder vorbelegen.
      const section=preset.section||'assets.begin';
      doc.suggestions.push({kind,...base,topic:preset.topic||INBOX_SECTION_LABELS[section]||'',section,mode:'neu',moduleKey:preset.key||'',moduleSections:Array.isArray(preset.sections)?preset.sections:null,fields:inboxSectionFieldRows(section),reason:''});
    }
  }
  else if(kind==='schuld')doc.suggestions.push({kind,...base,mode:'neu',matchId:'',...inboxSchuldFields(),notizen:'',reason:''});
  else if(kind==='frist')doc.suggestions.push({kind,...base,alsoDoku:true,mode:'neu',matchId:'',title:'',category:'sonstige',institution:'',baseDate:(/^\d{4}-\d{2}-\d{2}$/.test(doc.receivedDate||'')?doc.receivedDate:''),dueDate:'',interval:'',note:'',reason:''});
  else if(kind==='genehmigung')doc.suggestions.push({kind,...base,mode:'neu',matchId:'',art:'',vorgang:(doc.shortDesc||''),status:'',reason:''});
  else if(kind==='vorsorge')doc.suggestions.push({kind,...base,mode:'set',provKind:'patientenverfuegung',status:'',fileNumber:'',reason:''});
  else if(kind==='action'){
    const ak=preset.actionKey||'';const def=INBOX_ACTIONS[ak]||{};
    const sug={kind,...base,actionKey:ak,mode:def.defaultMode||'direkt',note:'',form:inboxActionDefaults(ak,doc)};
    doc.suggestions.push(sug);
    // Fahrzeuge + Fahrer für die Fahrtkosten-Maske vorab laden (Auswahl im Direkt-Modus).
    if(ak==='buero.mileage'){inboxLoadVehicles().then(v=>{sug._vehicles=v;inboxRerenderKeepScroll();});inboxLoadDrivers().then(d=>{sug._drivers=d;inboxRerenderKeepScroll();});}
  }
  else if(kind==='taskareas'){
    // Vorbelegung mit den aktuellen Aufgabenkreisen des geöffneten Falls (best-effort), damit der
    // Nutzer die resultierende Gesamtliste bequem ergänzen/kürzen kann.
    const cur=inboxCurrentTaskAreas(doc);
    doc.suggestions.push({kind,...base,reason:'',areas:(cur&&cur.length?cur.map(a=>({name:a.name,consentReservation:!!a.consentReservation})):[{name:'',consentReservation:false}])});
  }
  else if(kind==='contact')doc.suggestions.push({kind,...base,mode:'neu',target:'fall',matchId:'',status:'Aktiv',category:'',role:'',salutation:'',firstName:'',lastName:'',institution:'',street:'',house:'',postal:'',city:'',phone:'',mobile:'',email:'',fax:'',fileNumber:'',reason:''});
  else doc.suggestions.push({kind:'doc',...base,docType:'Freidokument',title:'',reason:''});
  await inboxPersist(doc);
  await inboxRerenderKeepScroll();
  // Ersten Eingabefeld der neuen Zeile fokussieren (letzte Zeile ihrer Gruppe).
  const row=document.querySelector(`#inboxSug-${doc.id}-${doc.suggestions.length-1} input[type=text], #inboxSug-${doc.id}-${doc.suggestions.length-1} input:not([type=checkbox]), #inboxSug-${doc.id}-${doc.suggestions.length-1} select`);
  if(row)row.focus();
};
// Modul-Button-Klick in der „Schritt planen"-Leiste: löst __inboxSugAdd mit dem Modul-Preset aus.
window.__inboxPlanAdd=function(id,moduleKey){
  const m=INBOX_PLAN_MODULES.find(x=>x.key===moduleKey);
  if(!m)return;
  if(m.startrem){window.__inboxAddStartFristen(id);return;}if(m.rem){window.__inboxAddRemFristen(id);return;}
  window.__inboxSugAdd(id,m.kind,m);
};
// Deterministische Vergütungs-Antragsfristen als Vorschläge einfügen (quartalsweise ab Betreuungsbeginn).
window.__inboxAddRemFristen=async function(id){
  const doc=inboxFindDoc(id);if(!doc)return;
  let cd=null;
  try{
    if(inboxDocIsOpenCase(doc))cd=state.caseData;
    else if(doc.caseLabel&&window.__dashAllCases){const all=await window.__dashAllCases();const c=inboxFindCaseRecord(all,doc);cd=c&&c.caseData;}
    else cd=state.caseData;
  }catch(_e){cd=state.caseData;}
  const list=(cd&&typeof window.__remDeadlinesFor==='function')?window.__remDeadlinesFor(cd):[];
  if(!list.length){toast('Kein Betreuungsbeginn im Fall hinterlegt – es lassen sich keine Vergütungsfristen berechnen.');return;}
  doc.suggestions=Array.isArray(doc.suggestions)?doc.suggestions:[];
  const seen=new Set(doc.suggestions.filter(x=>x&&x.kind==='frist').map(x=>String(x.title||'')));
  let n=0;
  list.forEach(d=>{if(seen.has(d.title))return;doc.suggestions.push({kind:'frist',accepted:true,applied:false,alsoDoku:true,mode:'neu',matchId:'',title:d.title,category:d.category,institution:d.institution,baseDate:d.dueDate,dueDate:d.dueDate,derivedKey:d.derivedKey,derivedDueDate:d.derivedDueDate,interval:d.interval||'',note:d.note,reason:''});n++;});
  await inboxPersist(doc);
  await inboxRerenderKeepScroll();
  toast(n?(n+' Vergütungs-Antragsfrist'+(n===1?'':'en')+' vorgeschlagen – prüfen und übernehmen.'):'Alle Vergütungsfristen dieses Zeitraums sind bereits als Vorschlag vorhanden.');
};
window.__inboxAddStartFristen=async function(id){
  const doc=inboxFindDoc(id);if(!doc)return;
  let cd=null;
  try{
    if(inboxDocIsOpenCase(doc))cd=state.caseData;
    else if(doc.caseLabel&&window.__dashAllCases){const all=await window.__dashAllCases();const c=inboxFindCaseRecord(all,doc);cd=c&&c.caseData;}
    else cd=state.caseData;
  }catch(_e){cd=state.caseData;}
  const list=(cd&&typeof window.__startDeadlinesFor==='function')?window.__startDeadlinesFor(cd):[];
  if(!list.length){toast('Kein Betreuungsbeginn im Fall hinterlegt – es lassen sich keine Berichtsfristen berechnen.');return;}
  doc.suggestions=Array.isArray(doc.suggestions)?doc.suggestions:[];
  const seen=new Set(doc.suggestions.filter(x=>x&&x.kind==='frist').map(x=>String(x.title||'')));
  let n=0;
  list.forEach(d=>{if(seen.has(d.title))return;doc.suggestions.push({kind:'frist',accepted:true,applied:false,alsoDoku:true,mode:'neu',matchId:'',title:d.title,category:d.category,institution:d.institution,baseDate:d.dueDate,dueDate:d.dueDate,derivedKey:d.derivedKey,derivedDueDate:d.derivedDueDate,interval:d.interval||'',note:d.note,reason:''});n++;});
  await inboxPersist(doc);
  await inboxRerenderKeepScroll();
  toast(n?(n+' gesetzliche Frist'+(n===1?'':'en')+' vorgeschlagen – prüfen und übernehmen.'):'Die gesetzlichen Fristen sind bereits als Vorschlag vorhanden.');
};
window.__inboxSugDelete=async function(id,i){
  const doc=inboxFindDoc(id);
  if(!doc||!doc.suggestions||!doc.suggestions[i])return;
  if(doc.suggestions[i].applied){toast('Bereits übernommene Vorschläge können nicht gelöscht werden.');return}
  doc.suggestions.splice(i,1);
  await inboxPersist(doc);
  await inboxRerenderKeepScroll();
};
window.__inboxNotes=function(id,value){
  const doc=inboxFindDoc(id);
  if(!doc)return;
  doc.aiNotes=value;
  inboxPersist(doc);
};
// Aufbewahrung von Hand setzen (Nutzerwunsch: immer sichtbar + editierbar, s. inboxRetentionHTML).
window.__inboxRetentionField=function(id,key,value){
  const doc=inboxFindDoc(id);if(!doc)return;
  doc.retention=doc.retention||{};doc.retention[key]=value;
  inboxPersist(doc);inboxRerenderKeepScroll();
};
// Dokumentkarte auf-/zuklappen; „Alle auf-/zuklappen" für die gesamte (gefilterte) Liste.
window.__inboxToggleCollapse=function(id){
  if(inboxCollapsed.has(id))inboxCollapsed.delete(id);else inboxCollapsed.add(id);
  inboxRerenderKeepScroll();
};
window.__inboxCollapseAll=function(collapse){
  const docs=(typeof inboxVisibleDocs==='function')?inboxVisibleDocs():inboxDocs;
  if(collapse)docs.forEach(d=>inboxCollapsed.add(d.id));
  else docs.forEach(d=>inboxCollapsed.delete(d.id));
  inboxRerenderKeepScroll();
};
window.__inboxGrowNotes=function(ta){
  if(!ta)return;
  ta.style.height='auto';
  ta.style.height=Math.min(ta.scrollHeight+2,320)+'px';
};

/* --- Vorschlaege uebernehmen (Kalender/Aufgaben/Falldokumentation) --- */
function inboxComposeEnd(date,time){
  const m=/^(\d{2}):(\d{2})$/.exec(time||'');
  if(!m)return `${date}T10:00`;
  return `${date}T${String((Number(m[1])+1)%24).padStart(2,'0')}:${m[2]}`;
}
// Tag NACH `date` (YYYY-MM-DD) um 00:00 – für die exklusive Endspeicherung von Ganztagsterminen
// (iCalendar/Outlook-Konvention, wie im großen Kalenderformular).
function inboxNextDayIso(date){const d=new Date(date+'T00:00:00');d.setDate(d.getDate()+1);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}T00:00`;}
// „TT.MM.JJJJ" (auch T.M.JJ, / oder -) → ISO „JJJJ-MM-TT" für date-Inputs; '' wenn unparsebar.
// Ist der Wert schon ISO, unverändert zurück. Für den Fallbeginn-Prefill (Geburtsdatum) genutzt.
function inboxDeDateToIso(v){
  v=String(v||'').trim();
  if(/^\d{4}-\d{2}-\d{2}$/.test(v))return v;
  const m=/^(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{2,4})$/.exec(v);
  if(!m)return '';
  let[,d,mo,y]=m; if(y.length===2)y=(Number(y)>50?'19':'20')+y;
  const iso=`${y}-${String(mo).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
  return /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(iso)?iso:'';
}
// Start-/Endzeitpunkt eines Termin-Vorschlags aus Datum + Feldern (Ganztägig, Uhrzeit, Endzeit).
// Ganztägig: 00:00 bis 00:00 des Folgetags (exklusiv). Sonst: gewählte Uhrzeit, Ende = Endzeit
// falls gesetzt, sonst Beginn + 1 h.
function inboxEventStartEnd(date,s){
  if(s.allDay)return {startAt:`${date}T00:00`,endAt:inboxNextDayIso(date)};
  const startAt=`${date}T${/^\d{2}:\d{2}$/.test(s.time||'')?s.time:'09:00'}`;
  const endAt=/^\d{2}:\d{2}$/.test(s.endTime||'')?`${date}T${s.endTime}`:inboxComposeEnd(date,s.time);
  return {startAt,endAt};
}
// Kalender-Speicherort (Verbindung) + konkrete Kalenderliste für Termin-Vorschläge. Nur online mit
// mindestens einer aktiven Verbindung relevant; lokal bleibt der Termin in dieser Software
// (connectionId 'local'). Verbindungen kommen aus /api/calendar/connections (Lazy-Modul-Cache), damit
// das synchrone Zeilen-Rendering sie direkt nutzen kann – analog zum großen Kalenderformular.
let inboxCalConnsCache; // undefined=nicht geladen, null=lädt, Array=geladen
async function inboxPrefetchCalConns(){
  if(inboxCalConnsCache!==undefined)return;
  inboxCalConnsCache=null;
  try{const list=(typeof window.__calLoadConnections==='function')?await window.__calLoadConnections():[];inboxCalConnsCache=Array.isArray(list)?list:[];}
  catch(_e){inboxCalConnsCache=[];}
  await inboxRerenderKeepScroll();
}
const INBOX_CAL_PROVIDER_LABELS={nextcloud:'Nextcloud',icloud:'Apple iCloud',google:'Google Kalender',microsoft:'Microsoft 365 / Outlook'};
function inboxCalConnOptions(sel){
  return (inboxCalConnsCache||[]).filter(c=>(c.calendars||[]).some(l=>l.kind==='event')).map(c=>{const label=`${INBOX_CAL_PROVIDER_LABELS[c.provider]||c.provider}${c.displayName&&c.displayName!==c.provider?' – '+c.displayName:''}`;return `<option value="${escAttr(c.id)}" ${c.id===sel?'selected':''}>${esc(label)}</option>`;}).join('');
}
function inboxCalListOptions(connId,selRef){
  const conn=(inboxCalConnsCache||[]).find(c=>c.id===connId);
  const cals=conn?(conn.calendars||[]).filter(c=>c.kind==='event'):[];
  if(!cals.length)return '<option value="">(Standardkalender)</option>';
  return cals.map(c=>`<option value="${escAttr(c.remoteId)}" ${c.remoteId===selRef?'selected':''}>${esc(c.name||'(ohne Name)')}</option>`).join('');
}
// Speicherort- (+ abhängige Kalenderlisten-)Auswahl für einen Termin-Vorschlag (volle Zeilenbreite).
function inboxCalTargetHTML(doc,i,s,dis){
  if(inboxIsLocal())return '';
  if(inboxCalConnsCache===undefined){inboxPrefetchCalConns();return '';}
  if(inboxCalConnsCache===null)return '<span class="sug-hint" style="flex:1 1 100%;margin:0">Kalender-Speicherorte werden geladen…</span>';
  const local=window.__calLocalSourceEnabled?.('event')!==false;
  if(!inboxCalConnsCache.length&&local)return '';
  if(!local&&(!s.connectionId||s.connectionId==='local')){const target=window.__calDefaultSource?.('event');s.connectionId=target?.connectionId||'';s.calendarRef=target?.calendarRef||'';}
  const conn=String(s.connectionId||(local?'local':''));
  if(conn&&conn!=='local'&&!s.calendarRef)s.calendarRef=(inboxCalConnsCache.find(c=>c.id===conn)?.calendars||[]).find(c=>c.kind==='event')?.remoteId||'';
  const connSel=`<select class="sug-mid" ${dis} title="Speicherort – lokal oder in einen verbundenen Online-Kalender" onchange="window.__inboxSugCalConn('${doc.id}',${i},this.value)">${local?`<option value="local" ${conn==='local'?'selected':''}>Lokal (nur in dieser Software)</option>`:''}${!conn?'<option value="">Online-Standardziel nicht verfügbar</option>':''}${inboxCalConnOptions(conn)}</select>`;
  const listSel=(conn==='local')?'':`<select class="sug-mid" ${dis} title="Kalender" onchange="window.__inboxSugField('${doc.id}',${i},'calendarRef',this.value)">${inboxCalListOptions(conn,s.calendarRef||'')}</select>`;
  return connSel+listSel;
}
// Speicherort wechseln: Verbindung setzen UND calendarRef zurücksetzen (die alte Liste gehört zur
// alten Verbindung), dann neu rendern, damit die passende Kalenderliste erscheint/verschwindet.
window.__inboxSugCalConn=async function(id,i,value){
  const doc=inboxFindDoc(id);if(!doc||!doc.suggestions||!doc.suggestions[i])return;
  const s=doc.suggestions[i];s.connectionId=value;s.calendarRef=(inboxCalConnsCache||[]).find(c=>c.id===value)?.calendars?.find(c=>c.kind==='event')?.remoteId||'';
  await inboxPersist(doc);await inboxRerenderKeepScroll();
};
async function inboxAutoPlanDokuV168(doc,sourceModule,sourceId,payload){
  if(typeof window.createAutoDokuEntry!=='function'||!sourceId)return;
  let caseId='';
  if(!inboxIsLocal()){try{caseId=await inboxResolveCaseId(doc);}catch(_e){}}
  await window.createAutoDokuEntry({sourceModule,sourceId,action:'created',
    payload:{...(payload||{}),caseId,caseLabel:doc.caseLabel||''}});
}
async function inboxAutoCashDokuV168(doc,entry,knownCaseId){
  if(typeof window.createAutoDokuEntry!=='function'||!entry||!(Number(String(entry.amount||'').replace(',','.'))>0))return;
  let caseId=knownCaseId||'';
  if(!caseId&&!inboxIsLocal()){try{caseId=await inboxResolveCaseId(doc);}catch(_e){}}
  await window.createAutoDokuEntry({sourceModule:'cash',sourceId:String(entry.id||''),action:'booked',
    payload:{caseId,caseLabel:doc.caseLabel||'',date:entry.date||'',type:entry.type||'ausgabe',
      recipient:entry.recipient||'',purpose:entry.purpose||'',category:entry.category||'',amount:Number(String(entry.amount||'').replace(',','.'))}});
}
async function inboxApplyEvent(doc,s){
  if(s.mode==='aenderung'){await inboxModUpdate('event',doc,s);if(s.alsoDoku!==false)await inboxAutoPlanDokuV168(doc,'calendar',s.matchId,{date:s.date||'',title:s.title||'',description:s.note||'',location:s.location||'',startAt:s.date||''});return;}
  if(s.mode==='loeschen'){await inboxModDelete('event',doc,s);return;}
  const date=/^\d{4}-\d{2}-\d{2}$/.test(s.date||'')?s.date:null;
  if(!s.title||!date)throw new Error('Termin braucht Titel und Datum (YYYY-MM-DD).');
  const {startAt,endAt}=inboxEventStartEnd(date,s);
  const payload={title:s.title,description:s.note||'',location:s.location||'',onlineUrl:s.onlineUrl||'',color:'',startAt,endAt,allDay:!!s.allDay,recurrenceRule:'',caseId:doc.caseId||'',caseLabel:doc.caseLabel||'',connectionId:s.connectionId||'local',calendarRef:s.calendarRef||''};
  if(inboxIsLocal()){
    const key=window.CAL_STORAGE_KEY||'betreuungsbuero.calendarEvents.v1';
    const list=JSON.parse(localStorage.getItem(key)||'[]');
    const item={id:inboxNewId(),...payload,source:'local',externalUid:''};list.push(item);
    localStorage.setItem(key,JSON.stringify(list));
    try{if(typeof window.__calendarTodoLocalSaved==='function')window.__calendarTodoLocalSaved()}catch(_e){}
    if(s.alsoDoku!==false)await inboxAutoPlanDokuV168(doc,'calendar',item.id,{date,title:s.title,description:s.note||'',location:s.location||'',startAt,endAt});
    return;
  }
  payload.caseId=await inboxResolveCaseId(doc);
  const res=await fetch('/api/calendar/events',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
  if(!res.ok)throw new Error('Termin konnte nicht angelegt werden.');
  const data=await res.json().catch(()=>({}));
  if(s.alsoDoku!==false)await inboxAutoPlanDokuV168(doc,'calendar',(data.event&&data.event.id)||inboxNewId(),{date,title:s.title,description:s.note||'',location:s.location||'',startAt,endAt});
}
async function inboxApplyTodo(doc,s,titlePrefix){
  if(s.mode==='aenderung'){await inboxModUpdate('todo',doc,s);if(s.alsoDoku!==false)await inboxAutoPlanDokuV168(doc,'task',s.matchId,{date:s.dueDate||'',title:s.title||'',description:s.note||'',dueDate:s.dueDate||''});return;}
  if(s.mode==='loeschen'){await inboxModDelete('todo',doc,s);return;}
  const title=(titlePrefix||'')+(s.title||'');
  if(!title)throw new Error('Aufgabe braucht einen Titel.');
  const isFollowup=/^\s*wiedervorlage\s*:/i.test(title);
  const sourceId=String(doc.id||doc.documentId||doc.fileId||doc.fileName||doc.originalName||'posteingang').trim();
  const payload={title,description:s.note||s.reason||'',dueAt:/^\d{4}-\d{2}-\d{2}$/.test(s.dueDate||'')?s.dueDate:'',startAt:'',priority:s.priority||'normal',recurrenceRule:'',caseId:doc.caseId||'',caseLabel:doc.caseLabel||'',...(isFollowup?{itemType:'followup',followupKind:'followup',linkedActionKind:'followup',source:'Posteingang',sourceType:'inbox',sourceId,sourceModule:'inbox',sourceRef:'inbox:'+sourceId}:{})};
  if(inboxIsLocal()){
    const key=window.TODO_STORAGE_KEY||'betreuungsbuero.todos.v1';
    const list=JSON.parse(localStorage.getItem(key)||'[]');
    const item={id:inboxNewId(),...payload,done:false,source:'local',externalUid:''};list.push(item);
    localStorage.setItem(key,JSON.stringify(list));
    try{if(typeof window.__calendarTodoLocalSaved==='function')window.__calendarTodoLocalSaved()}catch(_e){}
    if(s.alsoDoku!==false)await inboxAutoPlanDokuV168(doc,'task',item.id,{date:payload.dueAt,title,description:payload.description,dueDate:payload.dueAt});
    return;
  }
  payload.caseId=await inboxResolveCaseId(doc);
  const res=await fetch('/api/todos',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
  if(!res.ok)throw new Error('Aufgabe konnte nicht angelegt werden.');
  const data=await res.json().catch(()=>({}));
  if(s.alsoDoku!==false)await inboxAutoPlanDokuV168(doc,'task',(data.todo&&data.todo.id)||inboxNewId(),{date:payload.dueAt,title,description:payload.description,dueDate:payload.dueAt});
}
async function inboxApplyFollowup(doc,s){
  const title=String(s.title||'').trim();
  if(!title)throw new Error('Wiedervorlage braucht einen Titel.');
  const note=[String(s.note||'').trim(),String(s.reason||'').trim()].filter(Boolean).join('\n');
  await inboxApplyTodo(doc,{...s,title,note,alsoDoku:s.alsoDoku},'Wiedervorlage: ');
}
// Lokal-Modus: Ziel ist immer der AKTUELL GEOEFFNETE Fall - nur uebernehmen, wenn kein Fall
// zugeordnet ist oder die Zuordnung zum offenen Fall passt (Namensabgleich ueber das Label).
// Best-effort: Betrifft der Vorschlag den GERADE GEÖFFNETEN Fall? (Für die „bisher"-Vergleichsanzeige
// der Aufgabenkreise und die Vorbelegung.) Ohne Fall-Label gilt der Vorschlag dem offenen Fall.
function inboxDocIsOpenCase(doc){
  try{
    if(!doc||(!doc.caseId&&!doc.caseLabel))return true;
    const id=String(inboxIsLocal()
      ?((typeof caseIdentityOf==='function'&&typeof state!=='undefined')?caseIdentityOf(state):'')
      :(window.__activeServerCaseId||''));
    if(!id)return false;
    const rec=inboxCaseRecords().find(c=>c.id===id);
    const label=(rec&&rec.label)||((typeof caseLabelOf==='function'&&typeof state!=='undefined')?caseLabelOf(state):'')||'';
    return inboxCaseMatches(doc,{caseId:id,caseLabel:label});
  }catch(_e){return false}
}
// Aktuelle Aufgabenkreise des offenen Falls (nur wenn der Vorschlag ihn betrifft), sonst null.
function inboxCurrentTaskAreas(doc){
  try{
    if(typeof state==='undefined'||!state||!state.caseData||!state.caseData.care)return null;
    if(!inboxDocIsOpenCase(doc))return null;
    const d=state.caseData.care.taskAreaDetails;
    if(!Array.isArray(d))return [];
    return d.map(x=>({name:String(x&&x.name||'').trim(),consentReservation:!!(x&&x.consentReservation)})).filter(x=>x.name);
  }catch(_e){return null}
}
/* inboxAssertLocalCaseMatches wurde ENTFERNT: Sie hat lokal jede Übernahme in einen fremden Fall mit
   „bitte diesen Fall öffnen" abgebrochen. An ihre Stelle tritt inboxLocalTarget – der Posteingang
   schreibt jetzt auch lokal fallübergreifend (Nutzerentscheid 2026-07-17: das ist die Kernfunktion). */
/* LOKALES Schreibziel eines Dokuments – Gegenstück zu inboxCaseDataFor (lesen) und Spiegel von
   dokuTargetV161 (~23325), das dieses Muster für die fallübergreifende Falldokumentation etabliert hat:
   der geöffnete Fall arbeitet auf `state`, ein FREMDER Fall auf seinem caseRegistry-Eintrag
   (entry.state.caseData) – ohne switchToCase, der sichtbare Fall bleibt stehen.
   Wirft, wenn der Zielfall lokal nicht auffindbar ist (statt still in den falschen Fall zu schreiben). */
function inboxLocalTarget(doc){
  if(inboxDocIsOpenCase(doc)){
    const fn=(typeof fullName==='function'?fullName():'').trim();
    if(!fn)throw new Error('Kein Fall geöffnet - bitte den Fall öffnen und erneut übernehmen.');
    return {isActive:true,caseData:state.caseData,stateObj:state,label:fn};
  }
  const reg=window.caseRegistry||[];
  const id=String(doc&&doc.caseId||'').trim();
  const label=String(doc&&doc.caseLabel||'').trim();
  let e=null;
  if(id)e=reg.find(x=>String(x&&((x.id||x.caseId||x.key))||'')===id)||null;
  else if(label){
    const hits=reg.filter(x=>x&&String(x.label||'')===label);
    if(hits.length>1)throw new Error(`Fall „${label}“ ist mehrdeutig. Bitte mit Geburtsdatum erneut auswählen.`);
    e=hits.length===1?hits[0]:null;
  }
  if(!e)throw new Error(`Fall „${label||id||'—'}“ ist lokal nicht geladen - bitte den Fall öffnen und erneut übernehmen.`);
  e.state=e.state||{};e.state.caseData=e.state.caseData||{};
  return {isActive:false,caseData:e.state.caseData,stateObj:e.state,label:e.label,registryEntry:e};
}
/* Speichern nach dem Schreiben – exakt das Muster, das die App für die fallübergreifende
   Falldokumentation etabliert hat (saveDokuEntry ~23547): aktiver Fall → saveState(), fremder Fall →
   saveCaseRegistry(). */
function inboxLocalSave(t){
  if(t&&t.isActive){try{saveState()}catch(_e){}}
  else{try{if(typeof window.saveCaseRegistry==='function')window.saveCaseRegistry()}catch(_e){}}
}
/* Speichern + die üblichen Folgeschritte des Stammdaten-Wegs. deriveCaseData/renderCaseReview laufen
   NUR beim aktiven Fall: beide arbeiten auf dem GLOBALEN state und würden bei einem fremden Zielfall
   den falschen (sichtbaren) Fall neu berechnen bzw. neu zeichnen. Für den fremden Fall holt
   switchToCase das beim Öffnen nach (restore → normalizeState/deriveCaseData). */
function inboxLocalCommit(t){
  if(t&&t.isActive){
    try{if(typeof deriveCaseData==='function')deriveCaseData()}catch(_e){}
    inboxLocalSave(t);
    try{if(typeof renderCaseReview==='function')renderCaseReview()}catch(_e){}
  }else inboxLocalSave(t);
}
// Online: Fall-ID ueber das Label aufloesen (ohne Label: der gerade geoeffnete Server-Fall).
async function inboxResolveCaseId(doc){
  const explicit=String(doc&&doc.caseId||'').trim();
  const label=String(doc&&doc.caseLabel||'').trim();
  let cases=inboxCasesCache;
  if(!inboxIsLocal()){
    try{const res=await fetch('/api/cases',{credentials:'same-origin'});if(res.ok){cases=((await res.json()).cases||[]).filter(c=>!c.archived);inboxCasesCache=cases.map(c=>({id:String(c.id||''),label:String(c.label||''),birthDate:String(c.birthDate||'')}));}}catch(_e){}
  }
  if(explicit){
    const hit=(cases||[]).find(c=>String(c.id||'')===explicit);
    if(!hit)throw new Error('Der ausgewählte Fall existiert nicht mehr.');
    if(doc){doc.caseId=explicit;doc.caseLabel=String(hit.label||label);}
    return explicit;
  }
  if(label){
    const hits=(cases||[]).filter(c=>String(c.label||'')===label);
    if(hits.length>1)throw new Error('Fall „'+label+'“ ist mehrdeutig. Bitte den Fall mit Geburtsdatum erneut auswählen.');
    if(hits.length===1){const id=String(hits[0].id||'');if(doc)doc.caseId=id;return id;}
    throw new Error('Fall „'+label+'“ wurde auf dem Server nicht gefunden.');
  }
  const active=String(window.__activeServerCaseId||'');
  if(!active)throw new Error('Kein Fall zugeordnet und kein Fall geöffnet.');
  return active;
}
async function inboxApplyDoku(doc,s){
  if(s.mode==='aenderung'){await inboxModUpdate('doku',doc,s);return;}
  if(s.mode==='loeschen'){await inboxModDelete('doku',doc,s);return;}
  const year=String(doc.receivedDate||'').slice(0,4)||String(new Date().getFullYear());
  // Vollstaendiger Eintrag (Nutzerwunsch): alle klassifizierten Felder aus dem Vorschlag - kein
  // zweiter KI-Durchlauf im Falldokumentations-Modul mehr noetig. actor faellt ohne Listenwert
  // auf den erkannten Absender zurueck (Freitext, wie bisher).
  const entry={year,actorGroup:s.actorGroup||'',actor:s.actor||doc.sender||'',type:s.type||'Dokumentenempfang',detail:s.detail||'',freeDetail:String(s.freeDetail||s.note||'').trim(),contactType:s.contactType||'',note:''};
  return inboxDokuCreate(doc,s,entry);
}
// Weg B (Nutzerwunsch): ein "Zu erstellendes Dokument"-Vorschlag legt zusaetzlich zur Begleit-
// Aufgabe einen ECHTEN Abschnitt im Freidokument des Zielfalls an (Betreff wird gesetzt, falls
// leer; mehrere Vorschlaege = mehrere Abschnitte untereinander). Die Begleit-Aufgabe traegt einen
// Marker + eine "Dokumentart:"-Zeile und wird beim bestaetigten Versand eines Dokuments dieser
// Art automatisch erledigt (siehe phase4MarkStatus-Wrap weiter unten). Andere Dokumentarten als
// das Freidokument (strukturierte Formulare) bekommen NUR die Aufgabe - ausgefuellt werden sie
// im jeweiligen Formular selbst.
const INBOX_AUTO_DOC_MARKER='[Wird automatisch erledigt, sobald das zugehörige Dokument versendet wurde]';
// Alt-Marker frueherer Versionen (bereits angelegte Aufgaben sollen weiterhin erkannt werden).
const INBOX_AUTO_DOC_MARKER_LEGACY='[Wird automatisch erledigt, sobald das Freidokument versendet wurde]';
// KI-Briefentwurf: formuliert aus den Stichpunkten (reason) + dem OCR-Auszug ein versandfertiges
// foermliches Schreiben. Liefert {subject,bodyHtml} oder null (KI nicht konfiguriert/Fehler) -
// dann faellt inboxApplyDoc auf die reine Stichpunkt-Uebernahme zurueck.
async function inboxDraftLetter(doc,s,title){
  const c=typeof ensureAIConfig==='function'?ensureAIConfig():null;
  if(!c||typeof aiProviderKeyConfigured!=='function'||!aiProviderKeyConfigured(c.provider))return null;
  if(typeof toast==='function')toast(`KI formuliert das Schreiben „${title}“ …`);
  const schema={type:'object',additionalProperties:false,required:['subject','body'],properties:{
    subject:{type:'string',description:'Kurzer, praeziser Betreff des Schreibens'},
    body:{type:'string',description:'Vollstaendiger Brieftext; Absaetze durch Leerzeilen getrennt'}
  }};
  const dateDE=doc.receivedDate&&typeof fmtDEDate==='function'?fmtDEDate(doc.receivedDate):'';
  const prompt=window.__aiTpl('inbox.letter')+`${title}
STICHPUNKTE/BEGRÜNDUNG: ${String(s.reason||'').trim()||'(keine)'}
ANLASS: Schreiben von ${doc.sender||'unbekannt'}${dateDE?` vom ${dateDE}`:''}${doc.shortDesc?` („${doc.shortDesc}“)`:''}${doc.caseLabel?`; betroffener Fall: ${doc.caseLabel}`:''}

REGELN:
- "subject": kurzer, präziser Betreff (ohne das Wort "Betreff:").
- "body": NUR der reine Brieftext (die Absätze zwischen Anrede und Grußformel). Das Briefkopf-System ergänzt Anrede, Grußformel und Unterschrift automatisch - schreibe deshalb KEINE Anrede ("Sehr geehrte...") und KEINE Grußformel ("Mit freundlichen Grüßen") in den body.
- KEIN Adresskopf, KEIN Briefkopf, KEINE Datumszeile, KEINE Betreffzeile im body.
- Nimm konkret Bezug auf den Anlass: Aktenzeichen/Vorgangsnummern, Daten, Beträge und Fristen aus dem Dokumentauszug wörtlich übernehmen, sofern vorhanden.
- Erfinde KEINE Fakten. Fehlt eine notwendige Angabe, schreibe stattdessen [PLATZHALTER: was fehlt].
- Absätze durch Leerzeilen trennen. Sachlich, höflich, bestimmt; aus Sicht des Betreuungsbüros für die betreute Person.

AUSZUG AUS DEM EINGEGANGENEN DOKUMENT (OCR):
${String(doc.ocrText||'').slice(0,4000)}`;
  try{
    const out=await providerCall(prompt,schema,c,[],'draft',[]);
    const body=String((out&&out.body)||'').trim();
    if(!body)return null;
    // Sicherheitsnetz: Anrede/Grussformel entfernen, falls das Modell sie trotz Regel liefert
    // (der Briefkopf-Export zeichnet beide selbst - doppelte Anrede waere ein Layoutfehler).
    let paras=body.split(/\n{2,}/).map(p=>p.trim()).filter(Boolean);
    if(paras.length&&/^sehr geehrte/i.test(paras[0]))paras=paras.slice(1);
    while(paras.length&&/^mit freundlichen gr/i.test(paras[paras.length-1]))paras=paras.slice(0,-1);
    if(!paras.length)return null;
    const bodyHtml=paras.map(p=>`<p>${esc(p).replace(/\n/g,'<br>')}</p>`).join('');
    return {subject:String((out&&out.subject)||'').trim(),bodyHtml};
  }catch(e){console.error('KI-Briefentwurf fehlgeschlagen',e);if(typeof toast==='function')toast('KI-Briefentwurf fehlgeschlagen - Stichpunkte werden übernommen.');return null}
}
// Hat der Freidokument-Text sichtbaren Inhalt (Tags/&nbsp; zaehlen nicht)?
function inboxHtmlHasContent(html){return String(html||'').replace(/<[^>]*>/g,' ').replace(/&nbsp;/gi,' ').trim().length>0}
// Archiv-Schnappschuss des aktuellen Freidokument-Stands (Mehrfach-Schreiben-Workflow: je
// Fall gibt es EIN aktives Freidokument - der vorherige Entwurf wandert als eigene Version ins
// Dokument-Archiv und bleibt dort wiederherstellbar, statt an den neuen Brief angehaengt zu werden).
function inboxArchiveSnapshot(repData){
  const data=typeof clone==='function'?clone(repData):JSON.parse(JSON.stringify(repData));
  const ref=String(data?.fields?.free_reference?.value||'').trim();
  const stamp=new Date().toLocaleString('de-DE',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'});
  return {id:(crypto.randomUUID?crypto.randomUUID():String(Date.now())+Math.random().toString(16).slice(2)),
    reportId:'free_document',title:'Freidokument',archivedAt:new Date().toISOString(),
    periodFrom:(data?.meta?.periodFrom)||'',periodTo:(data?.meta?.periodTo)||'',
    customName:`Freidokument – ${ref||'vorheriger Stand'} – automatisch archiviert ${stamp}`,notes:'',data};
}
async function inboxApplyDoc(doc,s){
  const title=String(s.title||'').trim()||'Dokument';
  const docType=String(s.docType||'').trim()||'Freidokument';
  const todoNote=[`Dokumentart: ${docType}`,s.reason||'',INBOX_AUTO_DOC_MARKER].filter(Boolean).join('\n');
  if(docType!=='Freidokument'){
    // Strukturierte Dokumentart: nur die Begleit-Aufgabe anlegen (Rueckkopplung ueber die
    // Dokumentart-Zeile beim Versand dieses Dokumenttyps).
    await inboxApplyTodo(doc,{...s,note:todoNote},'Dokument erstellen: ');
    return;
  }
  // Freidokument: die KI formuliert aus den Stichpunkten ein versandfertiges Schreiben
  // (Fallback ohne KI/bei Fehler: Stichpunkte als Rohtext zum manuellen Ausformulieren).
  // Speicherformat: free_reference = dokumentspezifische Betreffzeile (eigene Zeile unter dem
  // Standard-Betreff), free_text = reiner Brieftext OHNE Anrede/Grussformel (zeichnet der
  // Briefkopf-Export selbst), free_subject (Standard-Betreff) bleibt unangetastet.
  const letter=await inboxDraftLetter(doc,s,title);
  const newReference=((letter&&letter.subject)||title).trim();
  const newText=(letter&&letter.bodyHtml)||`<p>${esc(s.reason||'')}</p>`;
  let archived=false;
  if(inboxIsLocal()){
    // Freidokument + Archiv liegen im STATE des Falls (nicht in caseData) – beim fremden Fall also im
    // Registry-Eintrag (t.stateObj). Online geht dieser Weg längst fallübergreifend (PATCH /reports),
    // lokal jetzt ebenso. ensureState() normalisiert den GLOBALEN state → nur beim aktiven Fall; für
    // den fremden Fall die benötigte Form hier anlegen.
    const t=inboxLocalTarget(doc);
    const st=t.stateObj;
    if(t.isActive&&typeof ensureState==='function')ensureState();
    st.reports=st.reports||{};
    st.reports.free_document=st.reports.free_document||{fields:{},meta:{}};
    const rep=st.reports.free_document;
    rep.fields=rep.fields||{};
    rep.fields.free_subject=rep.fields.free_subject||{};
    rep.fields.free_reference=rep.fields.free_reference||{};
    rep.fields.free_text=rep.fields.free_text||{};
    if(inboxHtmlHasContent(rep.fields.free_text.value)||String(rep.fields.free_reference.value||'').trim()){
      st.archives=Array.isArray(st.archives)?st.archives:[];
      st.archives.push(inboxArchiveSnapshot(rep));
      archived=true;
    }
    rep.fields.free_reference.value=newReference;
    rep.fields.free_text.value=newText;
    rep.meta=rep.meta||{};rep.meta.updatedAt=new Date().toISOString();
    inboxLocalSave(t);
  }else{
    const caseId=await inboxResolveCaseId(doc);
    let curFields={},curMeta={};
    try{
      const res=await fetch(`/api/cases/${encodeURIComponent(caseId)}/reports`,{credentials:'same-origin'});
      if(res.ok){
        const rep=(((await res.json()).reports)||[]).find(r=>r.reportId==='free_document');
        curFields=rep?.data?.fields||{};curMeta=rep?.data?.meta||{};
      }
    }catch(_e){}
    let snapshot=null;
    if(inboxHtmlHasContent(curFields.free_text?.value)||String(curFields.free_reference?.value||'').trim()){
      snapshot=inboxArchiveSnapshot({fields:curFields,meta:curMeta});
      // Dokument-Archive reisen im Stammdaten-Blob des Zielfalls mit (Schluessel "archives",
      // gleicher Mechanismus wie exportHistory) - so bleibt die Version auch serverseitig erhalten.
      try{
        const sd=await (await fetch(`/api/cases/${encodeURIComponent(caseId)}/stammdaten`,{credentials:'same-origin'})).json();
        const arr=Array.isArray(sd?.data?.archives)?sd.data.archives:[];
        arr.push(snapshot);
        await fetch(`/api/cases/${encodeURIComponent(caseId)}/stammdaten`,{method:'PATCH',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({patches:[{path:'archives',value:arr}]})});
        archived=true;
      }catch(_e){}
    }
    const patches=[{path:'fields.free_reference.value',value:newReference},{path:'fields.free_text.value',value:newText}];
    const res2=await fetch(`/api/cases/${encodeURIComponent(caseId)}/reports/free_document`,{method:'PATCH',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({patches})});
    if(!res2.ok)throw new Error('Freidokument konnte nicht vorbereitet werden.');
    // Ist der Zielfall gerade geoeffnet, den lokalen Stand mitziehen (der eigene Patch wird per
    // WebSocket nur an ANDERE Betrachter gesendet), damit das Dokument sofort sichtbar ist.
    if(window.__activeServerCaseId===caseId&&typeof state!=='undefined'&&state.reports&&state.reports.free_document){
      const rep=state.reports.free_document;
      rep.fields.free_reference=rep.fields.free_reference||{};rep.fields.free_text=rep.fields.free_text||{};
      rep.fields.free_reference.value=newReference;rep.fields.free_text.value=newText;
      // Dedupe per id: je nach Timing liefert der WebSocket den eigenen archives-Patch
      // bereits zurueck, bevor dieser Mit-Zug laeuft - dann nicht doppelt anhaengen.
      if(snapshot){state.archives=Array.isArray(state.archives)?state.archives:[];if(!state.archives.some(a=>a&&a.id===snapshot.id))state.archives.push(snapshot)}
      try{saveState()}catch(_e){}
    }
  }
  if(archived&&typeof toast==='function')toast('Vorheriger Freidokument-Stand wurde als Version ins Archiv verschoben.');
  // Begleit-Aufgabe mit Dokumentart + Auto-Erledigungs-Marker (Rueckkopplung beim Versand).
  await inboxApplyTodo(doc,{...s,note:todoNote},'Dokument erstellen: ');
}
// --- Übernahme: Stammdaten-Änderung (Nutzerwunsch) ---
function inboxSetPath(obj,path,val){const keys=String(path||'').split('.');if(!keys.length)return;let o=obj;for(let k=0;k<keys.length-1;k++){const kk=keys[k];if(o[kk]==null||typeof o[kk]!=='object')o[kk]={};o=o[kk];}o[keys[keys.length-1]]=val;}
function inboxArrAtPath(obj,path){const v=inboxReadPath(obj,path);return Array.isArray(v)?v:[];}
// Baut einen neuen Listeneintrag aus den Vorschlagsfeldern - beschränkt auf die für die Sektion
// zulässigen (kanonischen) Feldnamen, damit keine unpassenden Properties in die Liste geraten.
function inboxSectionEntry(section,s){
  const allowed=INBOX_SECTION_FIELDS[section];
  const e={};
  (Array.isArray(s.fields)?s.fields:[]).forEach(f=>{if(f.path&&(!allowed||allowed.includes(f.path)))e[f.path]=f.newValue;});
  if(section==='handkasse'){
    if(e.type!=='einnahme'&&e.type!=='ausgabe')e.type='ausgabe';
    if(!e.id)e.id='hk'+inboxNewId();
  }
  if(INBOX_SECTION_FINALIZE[section])try{INBOX_SECTION_FINALIZE[section](e)}catch(_x){}
  return e;
}
// Zielindex eines bestehenden Listeneintrags auflösen (Ändern/Löschen): bevorzugt der gemerkte
// Index, sonst über das Schlüsselfeld. Gespiegelte (schuldenregulierung) Einträge sind tabu.
function inboxResolveEntryIdx(arr,s){
  const kf=INBOX_SECTION_KEYFIELD[s.section]||'';
  const notTagged=e=>!(e&&e.source==='schuldenregulierung');
  const mi=(s.matchIdx==null||s.matchIdx===''||isNaN(Number(s.matchIdx)))?null:Number(s.matchIdx);
  if(mi!=null&&arr[mi]&&notTagged(arr[mi])&&(!s.matchKeyVal||!kf||String(arr[mi][kf]||'')===String(s.matchKeyVal)))return mi;
  if(kf&&s.matchKeyVal){const idx=arr.findIndex(e=>notTagged(e)&&String(e&&e[kf]||'')===String(s.matchKeyVal));if(idx>=0)return idx;}
  return -1;
}
async function inboxApplyStammdaten(doc,s){
  const section=(s.section==='')?'':(INBOX_SECTION_SET.has(s.section)?s.section:'');
  const mode=(s.mode==='neu'||s.mode==='aenderung'||s.mode==='loeschen')?s.mode:(section?'neu':'aenderung');
  const secLabel=INBOX_SECTION_LABELS[section]||section;
  // ---- Skalare Person-/Verfahren-/Gesundheitsfelder (Ändern; fallübergreifend erlaubt) ----
  if(section===''){
    const scalarFields=(Array.isArray(s.fields)?s.fields:[]).filter(f=>f.path&&INBOX_STAMM_PATHS.has(f.path));
    if(!scalarFields.length)throw new Error(`„${s.topic||'Stammdaten'}“: keine gültigen Stammdaten-Felder.`);
    if(inboxIsLocal()){
      // Fremder Fall landet im Registry-Eintrag statt in einer Fehlermeldung (Nutzerwunsch: der
      // Posteingang muss fallübergreifend schreiben können, nicht nur analysieren).
      const t=inboxLocalTarget(doc);
      for(const f of scalarFields)inboxSetPath(t.caseData,f.path,f.newValue);
      inboxLocalCommit(t);
      return;
    }
    const caseId=await inboxResolveCaseId(doc);
    const patches=scalarFields.map(f=>({path:f.path,value:f.newValue}));
    const res=await fetch(`/api/cases/${encodeURIComponent(caseId)}/stammdaten`,{method:'PATCH',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({patches})});
    if(!res.ok)throw new Error('Stammdaten-Änderung konnte nicht gespeichert werden.');
    if(window.__activeServerCaseId===caseId&&typeof state!=='undefined'&&state.caseData){
      for(const f of scalarFields)inboxSetPath(state.caseData,f.path,f.newValue);
      try{if(typeof deriveCaseData==='function')deriveCaseData()}catch(_e){}
      try{saveState()}catch(_e){}
      try{if(typeof renderCaseReview==='function')renderCaseReview()}catch(_e){}
    }
    return;
  }
  // ---- Ändern / Löschen bestehender Listeneinträge ----
  if(mode==='aenderung'||mode==='loeschen'){
    const verb=mode==='loeschen'?'löschen':'ändern';
    // LOKAL: geöffneter Fall → state, fremder Fall → Registry-Eintrag. Beides index-basiert; die
    // Indizes stammen aus derselben Liste, die inboxSectionEntries dem Picker gezeigt hat.
    if(inboxIsLocal()){
      const t=inboxLocalTarget(doc);
      const arr=inboxArrAtPath(t.caseData,section);
      const idx=inboxResolveEntryIdx(arr,s);
      if(idx<0)throw new Error(`„${secLabel}“ ${verb}: kein passender Eintrag gewählt.`);
      if(mode==='loeschen'){arr.splice(idx,1);}
      else{const entry=inboxSectionEntry(section,s);arr[idx]={...arr[idx],...entry};}
      inboxSetPath(t.caseData,section,arr);
      inboxLocalCommit(t);
      return;
    }
    // Online, geöffneter Fall: index-basiert direkt im State (Server-Sync per flushStammdatenSync).
    if(inboxDocIsOpenCase(doc)){
      const arr=inboxArrAtPath(state.caseData,section);
      const idx=inboxResolveEntryIdx(arr,s);
      if(idx<0)throw new Error(`„${secLabel}“ ${verb}: kein passender Eintrag gewählt.`);
      if(mode==='loeschen'){arr.splice(idx,1);}
      else{const entry=inboxSectionEntry(section,s);arr[idx]={...arr[idx],...entry};}
      inboxSetPath(state.caseData,section,arr);
      try{if(typeof deriveCaseData==='function')deriveCaseData()}catch(_e){}
      try{saveState()}catch(_e){}
      try{if(typeof renderCaseReview==='function')renderCaseReview()}catch(_e){}
      return;
    }
    // Cross-Fall (online, Zielfall über caseLabel): laden → nach Schlüsselfeld treffen → PATCH.
    if(inboxCanCrossCase(doc)){
      const kf=INBOX_SECTION_KEYFIELD[section]||'';
      if(!kf||!s.matchKeyVal)throw new Error(`„${secLabel}“ ${verb}: kein Eintrag gewählt.`);
      const caseId=await inboxResolveCaseId(doc);
      const sd=await (await fetch(`/api/cases/${encodeURIComponent(caseId)}/stammdaten`,{credentials:'same-origin'})).json();
      let arr=inboxArrAtPath(sd&&sd.data?sd.data:{},section).slice();
      const notTagged=e=>!(e&&e.source==='schuldenregulierung');
      const idx=arr.findIndex(e=>notTagged(e)&&String((e&&e[kf])||'')===String(s.matchKeyVal));
      if(idx<0)throw new Error(`„${secLabel}“ ${verb}: Eintrag im Fall „${doc.caseLabel}“ nicht gefunden (evtl. inzwischen geändert).`);
      if(mode==='loeschen'){arr.splice(idx,1);}
      else{arr[idx]={...arr[idx],...inboxSectionEntry(section,s)};}
      const res=await fetch(`/api/cases/${encodeURIComponent(caseId)}/stammdaten`,{method:'PATCH',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({patches:[{path:section,value:arr}]})});
      if(!res.ok)throw new Error(`„${secLabel}“ ${verb}: Speichern im Fall „${doc.caseLabel}“ fehlgeschlagen.`);
      return;
    }
    throw new Error(`„${secLabel}“ ${verb}: bitte den betroffenen Fall öffnen und erneut übernehmen.`);
  }
  // ---- Neuer Listeneintrag (fallübergreifend erlaubt) ----
  if(inboxIsLocal()){
    const t=inboxLocalTarget(doc);
    const entry=inboxSectionEntry(section,s);
    const arr=inboxArrAtPath(t.caseData,section);arr.push(entry);inboxSetPath(t.caseData,section,arr);
    inboxLocalCommit(t);
    if(section==='handkasse')await inboxAutoCashDokuV168(doc,entry);
    return;
  }
  const caseId=await inboxResolveCaseId(doc);
  let arr=[];
  try{const sd=await (await fetch(`/api/cases/${encodeURIComponent(caseId)}/stammdaten`,{credentials:'same-origin'})).json();arr=inboxArrAtPath(sd&&sd.data?sd.data:{},section);}catch(_e){}
  const entry=inboxSectionEntry(section,s);
  arr=arr.slice();arr.push(entry);
  const res=await fetch(`/api/cases/${encodeURIComponent(caseId)}/stammdaten`,{method:'PATCH',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({patches:[{path:section,value:arr}]})});
  if(!res.ok)throw new Error('Stammdaten-Änderung konnte nicht gespeichert werden.');
  if(window.__activeServerCaseId===caseId&&typeof state!=='undefined'&&state.caseData){
    inboxSetPath(state.caseData,section,arr.slice());
    try{if(typeof deriveCaseData==='function')deriveCaseData()}catch(_e){}
    try{saveState()}catch(_e){}
    try{if(typeof renderCaseReview==='function')renderCaseReview()}catch(_e){}
  }
  if(section==='handkasse')await inboxAutoCashDokuV168(doc,entry,caseId);
}
// --- Übernahme: Vorsorge & persönliche Verfügungen (caseData.provisions, objekt-keyed). Setzen/
// Aktualisieren (Status + Aktenzeichen, bestehende Werte bleiben bei Leerfeld erhalten) oder Entfernen.
// Fallübergreifend wie die Stammdaten-Sektionen (geöffneter Fall direkt, sonst online PATCH). ---
async function inboxApplyVorsorge(doc,s){
  const key=String(s.provKind||'').trim();
  if(!key)throw new Error('Vorsorge: bitte eine Verfügungsart wählen.');
  const label=(INBOX_VORSORGE_TYPES.find(t=>t[0]===key)||[])[1]||key;
  const remove=(s.mode==='loeschen');
  const applyTo=(provIn)=>{
    const prov=(provIn&&typeof provIn==='object')?{...provIn}:{};
    if(remove){delete prov[key];}
    else{const cur=(prov[key]&&typeof prov[key]==='object')?prov[key]:{};
      prov[key]={label,status:(String(s.status||'').trim()||cur.status||''),fileNumber:(String(s.fileNumber||'').trim()||cur.fileNumber||'')};}
    return prov;
  };
  // LOKAL: geöffneter Fall → state, fremder Fall → Registry-Eintrag (inboxLocalTarget).
  if(inboxIsLocal()){
    const t=inboxLocalTarget(doc);
    t.caseData.provisions=applyTo(t.caseData.provisions);
    inboxLocalCommit(t);
    return;
  }
  // Online, geöffneter Fall: direkt im State.
  if(inboxDocIsOpenCase(doc)){
    state.caseData.provisions=applyTo(state.caseData.provisions);
    try{if(typeof deriveCaseData==='function')deriveCaseData()}catch(_e){}
    try{saveState()}catch(_e){}
    try{if(typeof renderCaseReview==='function')renderCaseReview()}catch(_e){}
    return;
  }
  // Cross-Fall (online): Stammdaten laden → provisions-Objekt mutieren → als Ganzes patchen.
  if(inboxCanCrossCase(doc)){
    const caseId=await inboxResolveCaseId(doc);
    const sd=await (await fetch(`/api/cases/${encodeURIComponent(caseId)}/stammdaten`,{credentials:'same-origin'})).json();
    const prov=applyTo((sd&&sd.data&&sd.data.provisions)||{});
    const res=await fetch(`/api/cases/${encodeURIComponent(caseId)}/stammdaten`,{method:'PATCH',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({patches:[{path:'provisions',value:prov}]})});
    if(!res.ok)throw new Error(`Vorsorge: Speichern im Fall „${doc.caseLabel}“ fehlgeschlagen.`);
    if(window.__activeServerCaseId===caseId&&typeof state!=='undefined'&&state.caseData){
      state.caseData.provisions=prov;
      try{if(typeof deriveCaseData==='function')deriveCaseData()}catch(_e){}
      try{saveState()}catch(_e){}
      try{if(typeof renderCaseReview==='function')renderCaseReview()}catch(_e){}
    }
    return;
  }
  throw new Error('Vorsorge: bitte den betroffenen Fall öffnen und erneut übernehmen.');
}
// --- Übernahme: Schuldenregulierung (Neu/Ändern/Löschen). Nutzt die SR-API des geöffneten Falls;
// die Spiegel (Vermögen/Lebensunterhalt/Handkasse/Fristen) werden dabei automatisch aktualisiert. ---
// Führt eine Modul-Operation im richtigen Fall aus: geöffneter Fall → direkt; anderer Online-Fall →
// über __inboxCrossCaseMutate (Zielfall öffnen → mutieren → flushen → zurück), sodass Spiegel/Kalender/
// Aufgaben sauber mitgezogen werden. Lokal/kein Fall-Sync → Fehlermeldung „Fall öffnen".
async function inboxRunInCase(doc,label,doOp){
  if(inboxDocIsOpenCase(doc)){await doOp();return;}
  /* LOKAL, fremder Fall: Diese Übernahmen laufen über die Modul-APIs (__srImportDebt, __frAddFromInbox,
     __apImportFromInbox …), und die arbeiten alle auf dem GLOBALEN state – anders als die caseData-
     Schreiber lassen sie sich nicht auf einen Registry-Eintrag umbiegen. Deshalb derselbe Weg wie
     online (frWithCase ~45022): kurz in den Zielfall wechseln, ändern, im finally zurück.
     switchToCase friert dabei über updateActiveCaseSnapshot den jeweils ausgehenden Fall in seinen
     Registry-Eintrag ein – die Änderung ist dadurch gesichert, bevor wir zurückwechseln.
     Ohne Rückkehradresse (kein Fall offen) NICHT wechseln: der Nutzer bliebe sonst unvermittelt in
     einem fremden Fall stehen. */
  if(inboxIsLocal()){
    const t=inboxLocalTarget(doc); // wirft, wenn der Zielfall lokal nicht geladen ist
    const id=t.registryEntry&&t.registryEntry.id;
    const back=(typeof window.caseIdentityOf==='function')?window.caseIdentityOf(state):null;
    if(!id||typeof window.switchToCase!=='function'||!back)throw new Error(`${label}: bitte den betroffenen Fall „${t.label}“ öffnen und erneut übernehmen.`);
    if(!window.switchToCase(id))throw new Error(`${label}: Fall „${t.label}“ konnte nicht geöffnet werden.`);
    try{await doOp();}
    finally{try{window.switchToCase(back)}catch(_e){}}
    return;
  }
  if(inboxCanCrossCase(doc)&&typeof window.__inboxCrossCaseReady==='function'&&window.__inboxCrossCaseReady()){
    const caseId=await inboxResolveCaseId(doc);
    await window.__inboxCrossCaseMutate(caseId, async()=>{await doOp();});
    return;
  }
  throw new Error(`${label}: bitte den betroffenen Fall öffnen und erneut übernehmen.`);
}
async function inboxApplySchuld(doc,s){
  const bank={iban:s.iban||'',bic:s.bic||'',kontoinhaber:s.kontoinhaber||'',bank:s.bankname||''};
  const payload={glaeubiger:s.glaeubiger||'',kategorie:s.kategorie||'',aktenzeichen:s.aktenzeichen||'',hauptforderung:s.hauptforderung||'',mahnkosten:s.mahnkosten||'',bearbeitungskosten:s.bearbeitungskosten||'',prozesskosten:s.prozesskosten||'',ratenhoehe:s.ratenhoehe||'',ratenintervall:s.ratenintervall||'monatlich',status:s.status||'offen',forderungsbeginn:s.forderungsbeginn||'',verwendungszweck:s.verwendungszweck||'',notizen:s.notizen||'',bankverbindung:bank};
  await inboxRunInCase(doc,'Schuldenregulierung',()=>{
    if(s.mode==='loeschen'){
      if(!s.matchId||typeof window.__srDeleteDebt!=='function')throw new Error('Schuld löschen: keine Schuld gewählt.');
      if(!window.__srDeleteDebt(s.matchId))throw new Error('Schuld konnte nicht gelöscht werden (nicht gefunden).');
      return;
    }
    if(s.mode==='aenderung'){
      if(!s.matchId||typeof window.__srUpdateDebt!=='function')throw new Error('Schuld ändern: keine Schuld gewählt.');
      if(!window.__srUpdateDebt(s.matchId,payload))throw new Error('Schuld konnte nicht geändert werden (nicht gefunden).');
      return;
    }
    if(!payload.glaeubiger&&!(Number(payload.hauptforderung)>0))throw new Error('Neue Schuld braucht mindestens Gläubiger oder Hauptforderung.');
    if(typeof window.__srImportDebt!=='function')throw new Error('Schuldenregulierung-Modul nicht verfügbar.');
    window.__srImportDebt(payload);
  });
}
// --- Übernahme: Frist (Neu/Ändern/Löschen); Kalender + Aufgabe entstehen mit (auch fallübergreifend). ---
async function inboxApplyFrist(doc,s){
  const payload={title:s.title||'',category:s.category||'sonstige',institution:s.institution||'',baseDate:s.baseDate||'',dueDate:s.dueDate||'',derivedKey:s.derivedKey,derivedDueDate:s.derivedDueDate,interval:s.interval||'',note:s.note||'',_suppressAutoDoku:s.alsoDoku===false};
  await inboxRunInCase(doc,'Frist',()=>{
    if(s.mode==='loeschen'){
      if(!s.matchId||typeof window.__frDeleteFrist!=='function')throw new Error('Frist löschen: keine Frist gewählt.');
      if(!window.__frDeleteFrist(s.matchId))throw new Error('Frist konnte nicht gelöscht werden (nicht gefunden).');
      return;
    }
    if(s.mode==='aenderung'){
      if(!s.matchId||typeof window.__frUpdateFrist!=='function')throw new Error('Frist ändern: keine Frist gewählt.');
      if(!window.__frUpdateFrist(s.matchId,payload))throw new Error('Frist konnte nicht geändert werden (nicht gefunden).');
      return;
    }
    if(!payload.title&&!payload.dueDate)throw new Error('Neue Frist braucht mindestens Titel oder Fälligkeitsdatum.');
    if(typeof window.__frAddFromInbox!=='function')throw new Error('Fristen-Modul nicht verfügbar.');
    window.__frAddFromInbox(payload);
  });
}
// --- Übernahme: Genehmigungspflichtiges Geschäft als Entwurf ins Genehmigungen-Menü (auch fallübergreifend). ---
async function inboxApplyGenehmigung(doc,s){
  if(s.mode==='aenderung'){await inboxModUpdate('genehmigung',doc,s);return;}
  if(s.mode==='loeschen'){await inboxModDelete('genehmigung',doc,s);return;}
  if(!(s.art||'').trim()&&!(s.vorgang||'').trim())throw new Error('Genehmigung braucht Art oder Vorgang.');
  await inboxRunInCase(doc,'Genehmigung',()=>{
    if(typeof window.__apImportFromInbox!=='function')throw new Error('Genehmigungen-Modul nicht verfügbar.');
    if(!window.__apImportFromInbox({art:s.art||'',vorgang:s.vorgang||'',reason:s.reason||''}))throw new Error('Genehmigungsvorgang konnte nicht angelegt werden.');
  });
}
// --- Übernahme: Aufgabenkreise / Betreuungsumfang (resultierende Gesamtliste) ---
async function inboxApplyTaskAreas(doc,s){
  const seen=new Set();
  const details=(Array.isArray(s.areas)?s.areas:[]).map(a=>({name:String(a&&a.name||'').trim(),consentReservation:!!(a&&a.consentReservation)})).filter(a=>{const k=a.name.toLowerCase();if(!a.name||seen.has(k))return false;seen.add(k);return true;});
  if(!details.length)throw new Error('Aufgabenkreise: keine gültigen Einträge (mindestens ein Aufgabenkreis nötig).');
  const names=details.map(a=>a.name);
  // Setzt die vollständige Liste (Erweiterung UND Kürzung werden so korrekt abgebildet). taskAreaDetails
  // ist die Quelle; taskAreas (nur Namen) wird abgeleitet – lokal via syncTaskAreas, online explizit
  // mitgeschrieben, damit der gespeicherte Stand sofort konsistent ist.
  const mutate=cd=>{cd.care=cd.care||{};cd.care.taskAreaDetails=details.map(a=>({name:a.name,consentReservation:a.consentReservation}));cd.care.taskAreas=names.slice();};
  if(inboxIsLocal()){
    const t=inboxLocalTarget(doc);
    mutate(t.caseData);
    // syncTaskAreas/seedAllReports/deriveCaseData/renderCaseReview arbeiten alle auf dem GLOBALEN
    // state – beim fremden Zielfall würden sie den sichtbaren Fall anfassen. switchToCase holt das
    // beim Öffnen nach; hier nur den Registry-Eintrag sichern.
    if(t.isActive){
      try{if(typeof syncTaskAreas==='function')syncTaskAreas()}catch(_e){}
      try{if(typeof deriveCaseData==='function')deriveCaseData()}catch(_e){}
      try{saveState()}catch(_e){}
      try{if(typeof seedAllReports==='function')seedAllReports()}catch(_e){}
      try{if(typeof renderCaseReview==='function')renderCaseReview()}catch(_e){}
    }else inboxLocalSave(t);
    return;
  }
  const caseId=await inboxResolveCaseId(doc);
  const patches=[{path:'care.taskAreaDetails',value:details.map(a=>({name:a.name,consentReservation:a.consentReservation}))},{path:'care.taskAreas',value:names.slice()}];
  const res=await fetch(`/api/cases/${encodeURIComponent(caseId)}/stammdaten`,{method:'PATCH',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({patches})});
  if(!res.ok)throw new Error('Aufgabenkreise konnten nicht gespeichert werden.');
  if(window.__activeServerCaseId===caseId&&typeof state!=='undefined'&&state.caseData){
    mutate(state.caseData);
    try{if(typeof syncTaskAreas==='function')syncTaskAreas()}catch(_e){}
    try{if(typeof deriveCaseData==='function')deriveCaseData()}catch(_e){}
    try{saveState()}catch(_e){}
    try{if(typeof seedAllReports==='function')seedAllReports()}catch(_e){}
    try{if(typeof renderCaseReview==='function')renderCaseReview()}catch(_e){}
  }
}
// --- Übernahme: Adressverzeichnis-Kontakt (neu / Änderung) ---
// Status wie im Adressbuch geschrieben: „Aktiv"/„Beendet" (siehe __abToggleStatusV154) – die Ansichten
// vergleichen zwar über norm(), aber gemischte Schreibweisen in den Daten wollen wir nicht.
function inboxContactStatus(s){return String(s&&s.status||'').trim().toLowerCase()==='beendet'?'Beendet':'Aktiv';}
function inboxContactRec(s){
  return {status:inboxContactStatus(s),role:s.role||'',salutation:s.salutation||'',title:'',firstName:s.firstName||'',lastName:s.lastName||'',institution:s.institution||'',street:s.street||'',house:s.house||'',houseLetter:'',postal:s.postal||'',city:s.city||'',postbox:'',phone:s.phone||'',mobile:s.mobile||'',fax:s.fax||'',email:s.email||'',fileNumber:s.fileNumber||'',processNumber:'',iban:'',bic:'',bankName:'',_category:s.category||''};
}
/* ---- Kontakt-Picker für „Kontakt ändern/löschen" (Nutzerwunsch) ----
   Bisher traf nur die unscharfe Heuristik inboxContactMatches (Nachname bzw. Institution) – bei mehreren
   gleichnamigen Kontakten also Glückssache. Jetzt wählt der Nutzer den konkreten Kontakt aus.
   id: lokal „#<index>" (gleiches Muster wie die Doku-Einträge), online die Server-Kontakt-id.
   Rückgabe: Array | null (nur im geöffneten Fall möglich) | [] (keine Kontakte). */
function inboxContactLabel(c){
  const person=[c.firstName,c.lastName].filter(Boolean).join(' ').trim();
  const base=[String(c.institution||'').trim(),person].filter(Boolean).join(' · ')||'(ohne Name)';
  const extra=[c.role,c.city].map(x=>String(x||'').trim()).filter(Boolean).join(', ');
  const ended=String(c.status||'').trim().toLowerCase()==='beendet'?' [beendet]':'';
  return `${base}${extra?` — ${extra}`:''}${ended}`;
}
// s (optional): bestimmt das Ziel-Adressbuch. target='buero' → büroweite Kontakte (fallunabhängig).
async function inboxContactList(doc,s){
  if(s&&s.target==='buero'){
    if(typeof window.__baBueroContacts!=='function')return null;
    try{const l=await window.__baBueroContacts();return (l||[]).map(c=>({id:c.id,rec:c,label:inboxContactLabel(c)}));}catch(_e){return []}
  }
  if(inboxIsLocal()){
    // Auch ein FREMDER Fall ist lokal lesbar (caseRegistry) – vorher gab es hier null und damit keinen
    // Kontakt-Picker, wodurch Ändern/Löschen im fremden Fall unmöglich war.
    let arr=null;
    try{arr=inboxLocalTarget(doc).caseData.contacts}catch(_e){return null}
    arr=Array.isArray(arr)?arr:[];
    return arr.map((c,idx)=>({id:'#'+idx,rec:c,label:inboxContactLabel(c)})).filter((x,idx)=>arr[idx]&&!arr[idx].__merged);
  }
  let caseId=null;
  try{caseId=await inboxResolveCaseId(doc)}catch(_e){return null}
  try{
    const cs=await (await fetch(`/api/cases/${encodeURIComponent(caseId)}/contacts`,{credentials:'same-origin'})).json();
    return (((cs&&cs.contacts)||[]).map(x=>({id:x.id,...(x.data||{})})))
      .filter(c=>!c.__merged).map(c=>({id:c.id,rec:c,label:inboxContactLabel(c)}));
  }catch(_e){return []}
}
async function inboxPrefetchContacts(doc,i){
  const s=doc.suggestions&&doc.suggestions[i];if(!s)return;
  s._cLoading=true;
  let list;try{list=await inboxContactList(doc,s)}catch(_e){list=[]}
  s._cLoading=false;s._contacts=list;
  await inboxRerenderKeepScroll();
}
// Kontakt gewählt: matchId merken UND die Felder vorbelegen, damit gezielt geändert werden kann.
window.__inboxSugContactPick=async function(id,i,val){
  const doc=inboxFindDoc(id);if(!doc||!doc.suggestions||!doc.suggestions[i])return;
  const s=doc.suggestions[i];
  s.matchId=val;
  const hit=Array.isArray(s._contacts)?s._contacts.find(x=>String(x.id)===String(val)):null;
  if(hit&&hit.rec){
    const c=hit.rec;
    ['role','salutation','firstName','lastName','institution','street','house','postal','city','phone','mobile','email','fax','fileNumber'].forEach(k=>{s[k]=c[k]||''});
    s.category=c._category||c.category||'';
    s.status=inboxContactStatus(c);
  }
  await inboxPersist(doc);await inboxRerenderKeepScroll();
};
function inboxContactMatches(c,s){
  const ln=(s.lastName||'').trim().toLowerCase(),inst=(s.institution||'').trim().toLowerCase();
  if(ln&&String(c.lastName||'').trim().toLowerCase()===ln&&(!s.firstName||!c.firstName||String(c.firstName||'').trim().toLowerCase()===String(s.firstName||'').trim().toLowerCase()))return true;
  if(inst&&String(c.institution||'').trim().toLowerCase()===inst)return true;
  return false;
}
/* Ziel-Kontakt bestimmen. Vorrang hat IMMER die ausdrückliche Auswahl des Nutzers (s.matchId: lokal
   „#<index>", sonst Kontakt-id); nur ohne Auswahl greift die alte unscharfe Namens-Heuristik
   (KI-Vorschläge kommen ohne matchId). -1 bzw. null = nicht gefunden. */
// arr = Kontaktliste des ZIELfalls (fehlt sie, wie bisher der geöffnete Fall).
function inboxContactIdxLocal(s,arr){
  arr=Array.isArray(arr)?arr:(Array.isArray(state?.caseData?.contacts)?state.caseData.contacts:[]);
  const mid=String(s.matchId||'').trim();
  if(/^#\d+$/.test(mid)){const n=Number(mid.slice(1));return (arr[n]&&!arr[n].__merged)?n:-1;}
  if(mid){const byId=arr.findIndex(c=>c&&!c.__merged&&String(c.id||'')===mid);if(byId>=0)return byId;}
  return arr.findIndex(c=>c&&!c.__merged&&inboxContactMatches(c,s));
}
function inboxContactPickFrom(list,s){
  const mid=String(s.matchId||'').trim();
  if(mid){const hit=list.find(c=>String(c.id||'')===mid);if(hit)return hit;}
  return list.find(c=>inboxContactMatches(c,s))||null;
}
async function inboxApplyContact(doc,s){
  if(!s.lastName&&!s.institution)throw new Error('Kontakt braucht mindestens Nachname oder Institution.');
  const rec=inboxContactRec(s);
  // Ziel „büroweites Adressbuch": fallunabhängiger Speicher (office_contacts online / baStore lokal).
  // Kein Fallbezug, kein Löschen aus dem Posteingang – nur Anlegen/Zusammenführen (Dedup übernimmt die API).
  if(s.target==='buero'){
    // Ändern/Löschen brauchen den KONKRETEN Kontakt. Bewusst KEINE Namens-Heuristik als Rückfall wie
    // beim Fall-Adressbuch: büroweite Einträge betreffen alle Fälle und alle Nutzer – hier wird nur
    // angefasst, was der Nutzer ausdrücklich im Picker gewählt hat.
    if(s.mode==='loeschen'||s.mode==='aenderung'){
      const verb=s.mode==='loeschen'?'löschen':'ändern';
      const id=String(s.matchId||'').trim();
      if(!id)throw new Error(`Büro-Kontakt ${verb}: bitte oben den konkreten Kontakt auswählen.`);
      if(s.mode==='loeschen'){
        if(typeof window.__baDeleteBueroContact!=='function')throw new Error('Büroweites Adressbuch nicht verfügbar.');
        if(!await window.__baDeleteBueroContact(id))throw new Error('Büro-Kontakt konnte nicht gelöscht werden (nicht gefunden).');
      }else{
        if(typeof window.__baUpdateBueroContact!=='function')throw new Error('Büroweites Adressbuch nicht verfügbar.');
        if(!await window.__baUpdateBueroContact(id,rec))throw new Error('Büro-Kontakt konnte nicht geändert werden (nicht gefunden).');
      }
      try{if(typeof window.showImportedAddressbook==='function'&&document.querySelector('.addressbook-view'))window.showImportedAddressbook()}catch(_e){}
      return;
    }
    if(typeof window.__baImportBueroContacts!=='function')throw new Error('Büroweites Adressbuch nicht verfügbar.');
    const r=await window.__baImportBueroContacts([rec]);
    if(r&&r.added===0&&r.skipped>0)throw new Error('Kontakt ist im büroweiten Adressbuch bereits vorhanden.');
    return;
  }
  const contactChangedAt=new Date().toISOString();
  // ---- Fall-Adressverzeichnis: Löschen des getroffenen Kontakts ----
  if(s.mode==='loeschen'){
    if(inboxIsLocal()){
      const t=inboxLocalTarget(doc);
      const arr=t.caseData.contacts=Array.isArray(t.caseData.contacts)?t.caseData.contacts:[];
      const idx=inboxContactIdxLocal(s,arr);
      if(idx<0)throw new Error('Kontakt zum Löschen nicht gefunden – bitte oben den konkreten Kontakt auswählen.');
      arr.splice(idx,1);
      inboxLocalCommit(t);
      // Adressbuch-Ansicht zeigt den GEÖFFNETEN Fall – nur dann neu zeichnen.
      if(t.isActive){try{if(typeof window.showImportedAddressbook==='function'&&document.querySelector('.addressbook-view'))window.showImportedAddressbook()}catch(_e){}}
      return;
    }
    const caseIdDel=await inboxResolveCaseId(doc);
    let hit=null;
    try{const cs=await (await fetch(`/api/cases/${encodeURIComponent(caseIdDel)}/contacts`,{credentials:'same-origin'})).json();hit=inboxContactPickFrom(((cs&&cs.contacts)||[]).map(x=>({id:x.id,...(x.data||{})})),s);}catch(_e){}
    if(!hit||!hit.id)throw new Error(`Kontakt zum Löschen im Fall „${doc.caseLabel||''}“ nicht gefunden – bitte oben den konkreten Kontakt auswählen.`);
    const res=await fetch(`/api/cases/${encodeURIComponent(caseIdDel)}/contacts/${encodeURIComponent(hit.id)}`,{method:'DELETE',credentials:'same-origin'});
    if(!res.ok)throw new Error('Kontakt konnte nicht gelöscht werden.');
    if(window.__activeServerCaseId===caseIdDel&&typeof state!=='undefined'&&state.caseData&&Array.isArray(state.caseData.contacts)){
      const idx=state.caseData.contacts.findIndex(c=>c&&!c.__merged&&inboxContactMatches(c,s));
      if(idx>=0)state.caseData.contacts.splice(idx,1);
      try{if(typeof deriveCaseData==='function')deriveCaseData()}catch(_e){}
      try{saveState()}catch(_e){}
      try{if(typeof window.showImportedAddressbook==='function'&&document.querySelector('.addressbook-view'))window.showImportedAddressbook()}catch(_e){}
    }
    return;
  }
  if(inboxIsLocal()){
    const t=inboxLocalTarget(doc);
    const arr=t.caseData.contacts=Array.isArray(t.caseData.contacts)?t.caseData.contacts:[];
    let idx=-1;
    if(s.mode==='aenderung')idx=inboxContactIdxLocal(s,arr);
    if(idx>=0){
      rec.createdAt=arr[idx].createdAt||arr[idx].created_at||contactChangedAt;
      rec.updatedAt=contactChangedAt;
      arr[idx]={...arr[idx],...rec};
    }else{
      rec.id=inboxNewId();
      rec.createdAt=contactChangedAt;
      rec.updatedAt='';
      arr.push(rec);
    }
    inboxLocalCommit(t);
    if(t.isActive){try{if(typeof window.showImportedAddressbook==='function'&&document.getElementById('modal')&&document.querySelector('.addressbook-view'))window.showImportedAddressbook()}catch(_e){}}
    return;
  }
  const caseId=await inboxResolveCaseId(doc);
  let existing=null;
  if(s.mode==='aenderung'){
    try{const cs=await (await fetch(`/api/cases/${encodeURIComponent(caseId)}/contacts`,{credentials:'same-origin'})).json();existing=inboxContactPickFrom(((cs&&cs.contacts)||[]).map(x=>({id:x.id,...(x.data||{})})),s);}catch(_e){}
  }
  if(existing&&existing.id){
    rec.createdAt=existing.createdAt||existing.created_at||contactChangedAt;
    rec.updatedAt=contactChangedAt;
    const {id,...cur}=existing;const merged={...cur,...rec};
    const res=await fetch(`/api/cases/${encodeURIComponent(caseId)}/contacts/${encodeURIComponent(id)}`,{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({data:merged})});
    if(!res.ok)throw new Error('Kontakt konnte nicht aktualisiert werden.');
  }else{
    rec.createdAt=contactChangedAt;
    rec.updatedAt='';
    const res=await fetch(`/api/cases/${encodeURIComponent(caseId)}/contacts`,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({data:rec})});
    if(!res.ok)throw new Error('Kontakt konnte nicht angelegt werden.');
    try{const d=await res.json();if(d&&d.id)rec.id=d.id;}catch(_e){}
  }
  // Aktiver Fall: lokalen State + ggf. Adressbuch-Ansicht mitziehen.
  if(window.__activeServerCaseId===caseId&&typeof state!=='undefined'&&state.caseData){
    state.caseData.contacts=Array.isArray(state.caseData.contacts)?state.caseData.contacts:[];
    let idx=-1;
    if(s.mode==='aenderung')idx=inboxContactIdxLocal(s);
    if(idx>=0)state.caseData.contacts[idx]={...state.caseData.contacts[idx],...rec};
    else state.caseData.contacts.push(rec);
    try{if(typeof deriveCaseData==='function')deriveCaseData()}catch(_e){}
    try{saveState()}catch(_e){}
    try{if(typeof window.showImportedAddressbook==='function'&&document.querySelector('.addressbook-view'))window.showImportedAddressbook()}catch(_e){}
  }
}
/* ===================== Ändern/Löschen bestehender Verlauf-Einträge =====================
   Betrifft Termine (Kalender), Aufgaben, Dokumentation und Genehmigungen. Termine/Aufgaben liegen in
   zentralen Speichern (per caseLabel getaggt) → dort per id ändern/löschen. Doku (state.caseData.
   documentationEntries / REST) und Genehmigungen (state.caseData.approvals via AP-Modul) sind
   fallgebunden – lokal + Genehmigungen nur im GEÖFFNETEN Fall, online per REST auch fallübergreifend. */
function inboxCentralGet(key){try{return JSON.parse(localStorage.getItem(key)||'[]')}catch(_e){return []}}
function inboxCentralSet(key,list){try{localStorage.setItem(key,JSON.stringify(list))}catch(_e){}try{if(typeof window.__calendarTodoLocalSaved==='function')window.__calendarTodoLocalSaved()}catch(_e){}}
function inboxCalKey(){return window.CAL_STORAGE_KEY||'betreuungsbuero.calendarEvents.v1'}
function inboxTodoKey(){return window.TODO_STORAGE_KEY||'betreuungsbuero.todos.v1'}
const INBOX_EDIT_KINDS={event:1,todo:1,followup:1,doku:1,genehmigung:1,gdp:1};
function inboxDokuLocalIdx(id){const m=/^#(\d+)$/.exec(String(id||''));return m?parseInt(m[1],10):-1;}
function inboxGoalDecisionTarget(doc){
  if(inboxIsLocal())return inboxLocalTarget(doc);
  if(inboxDocIsOpenCase(doc)&&typeof state!=='undefined'&&state.caseData)return {caseData:state.caseData,local:false};
  return null;
}
function inboxGoalDecisionApply(doc,change){
  const target=inboxGoalDecisionTarget(doc);
  if(!target)throw new Error('Bedarfe & Wille: bitte den betroffenen Fall öffnen.');
  const bridge=window.__goalDecisionPlanningBridge;
  if(!bridge||typeof bridge.applyChange!=='function')throw new Error('Modul Bedarfe & Wille nicht verfügbar.');
  const result=bridge.applyChange(target.caseData,change);
  if(inboxIsLocal())inboxLocalSave(target);else try{saveState()}catch(_e){}
  return result;
}
function inboxModEntryLabel(kind,e){
  if(kind==='event')return `${e.title||'(ohne Titel)'} · ${String(e.startAt||'').slice(0,10)||'?'}`;
  if(kind==='todo'||kind==='followup')return `${e.title||'(ohne Titel)'}${e.dueAt?` · fällig ${String(e.dueAt).slice(0,10)}`:''}${e.done?' · erledigt':''}`;
  if(kind==='doku')return `${e.type||'Eintrag'} · ${e.actor||'—'}${e.year?` · ${e.year}`:''}`;
  if(kind==='genehmigung')return `${e.category||'(Art?)'} · ${e.matter||''}${e.date?` · ${e.date}`:''}`;
  if(kind==='gdp'){
    const typeLabels={wish:'Wunsch',goal:'Ziel',need:'Bedarf',measure:'Maßnahme',decision:'Entscheidung',review:'Prüfung'};
    return `${typeLabels[e.type]||'Eintrag'} · ${e.title||'(ohne Titel)'}${e.status?` · ${e.status}`:''}`;
  }
  return String(e.id);
}
const inboxDokuReadBases=new WeakMap();
function inboxDokuContext(doc){return {app:state,mode:window.__appMode,active:window.__activeServerCaseId,ref:JSON.stringify(inboxTargetRef(doc))};}
function inboxDokuContextMatches(doc,c){return state===c.app&&window.__appMode===c.mode&&window.__activeServerCaseId===c.active&&JSON.stringify(inboxTargetRef(doc))===c.ref;}
function inboxDokuLocalTarget(doc){
  const active=String(window.caseIdentityOf?.(state)||''),ref=inboxTargetRef(doc),reg=window.caseRegistry||[];
  let id=String(ref.caseId||''),hit=null;
  if(!id&&ref.caseLabel){const hits=reg.filter(e=>e&&String(e.label||'')===ref.caseLabel);if(hits.length!==1)throw new Error('Dokumentationsfall fehlt oder ist mehrdeutig.');id=String(hits[0].id||'');}
  const matches=reg.filter(e=>e&&String(e.id||'')===id);
  if(matches.length>1)throw new Error('Dokumentationsfall ist mehrdeutig.');
  if(id&&id===active)hit={caseId:id,isActive:true,stateObj:state,caseData:state.caseData};
  else if(matches.length===1&&String(window.caseIdentityOf?.(matches[0].state)||'')===id)hit={caseId:id,isActive:false,stateObj:matches[0].state,caseData:matches[0].state.caseData,registryEntry:matches[0]};
  const cd=hit?.caseData,list=cd?.documentationEntries;
  if(!cd||typeof cd!=='object'||Array.isArray(cd)||list!==undefined&&(!Array.isArray(list)||list.some(e=>!e||typeof e!=='object'||Array.isArray(e))))throw new Error('Dokumentationsbestand fehlt oder ist beschädigt.');
  return hit;
}
async function inboxDokuCaseId(doc){
  const ref=inboxTargetRef(doc);if(ref.caseId)return String(ref.caseId);
  if(!ref.caseLabel)throw new Error('Kein Dokumentationsfall ausgewählt.');
  const res=await fetch('/api/cases',{credentials:'same-origin'});if(!res.ok)throw new Error('Fallauswahl konnte nicht geladen werden.');
  const body=await res.json();if(!Array.isArray(body?.cases))throw new Error('Ungültige Fallauswahl.');
  const hits=body.cases.filter(e=>!e.archived&&e.label===ref.caseLabel);
  if(hits.length!==1||typeof hits[0].id!=='string'||!hits[0].id.trim())throw new Error('Dokumentationsfall fehlt oder ist mehrdeutig.');
  return hits[0].id;
}
async function inboxDokuRead(doc){
  const context=inboxDokuContext(doc),local=inboxIsLocal(),target=local?inboxDokuLocalTarget(doc):null,caseId=local?target.caseId:await inboxDokuCaseId(doc);
  let entries;
  if(local)entries=(target.caseData.documentationEntries||[]).map((data,i)=>({id:typeof data.id==='string'&&data.id?data.id:'#'+i,data}));
  else{const res=await fetch(`/api/cases/${encodeURIComponent(caseId)}/doku-entries`,{credentials:'same-origin'});if(!res.ok)throw new Error('Dokumentation konnte nicht geladen werden (Status '+res.status+').');const body=await res.json();entries=body?.entries;}
  const seen=new Set();
  if(!Array.isArray(entries)||entries.some(e=>!e||typeof e.id!=='string'||!e.id.trim()||seen.has(e.id)||!e.data||typeof e.data!=='object'||Array.isArray(e.data)||(seen.add(e.id),false)))throw new Error('Ungültiger Dokumentationsbestand.');
  if(!inboxDokuContextMatches(doc,context))throw new Error('Fallauswahl hat sich geändert. Bitte erneut laden.');
  return entries.map(e=>{const row={...JSON.parse(JSON.stringify(e.data)),id:e.id};inboxDokuReadBases.set(row,{context,caseId,target,entry:local?e.data:null,data:JSON.parse(JSON.stringify(e.data)),id:e.id});return row;});
}
const inboxDokuWrites=new WeakMap();
async function inboxDokuWrite(doc,s,run){
  if(inboxDokuWrites.has(s))throw new Error('Dieser Dokumentationsauftrag läuft oder wurde bereits ausgeführt. Bitte den Bestand vor einem weiteren Auftrag abgleichen.');
  const operation={started:false};inboxDokuWrites.set(s,operation);
  try{const result=await run(operation);operation.done=true;return result;}
  catch(error){
    if(operation.started){window.__onlineCaseCache?.delete?.(operation.caseId);throw new Error('Dokumentationsabschluss nicht bestätigt. Bitte neu laden und den Bestand vor einem weiteren Auftrag abgleichen. '+(error.message||String(error)));}
    inboxDokuWrites.delete(s);throw error;
  }
}
function inboxDokuLocalCommit(target,next){
  const cd=target.caseData,before=cd.documentationEntries,updatedAt=target.stateObj.updatedAt;
  const save=target.isActive?window.saveState:window.saveCaseRegistry;
  if(typeof save!=='function')throw new Error('Die lokale Speicherfunktion ist nicht verfügbar.');
  cd.documentationEntries=next;
  try{if(save({strict:true})===false)throw new Error('Lokale Speicherung fehlgeschlagen.');}
  catch(error){if(before===undefined)delete cd.documentationEntries;else cd.documentationEntries=before;if(updatedAt===undefined)delete target.stateObj.updatedAt;else target.stateObj.updatedAt=updatedAt;throw error;}
}
async function inboxDokuChange(doc,s,patch){
  return inboxDokuWrite(doc,s,async operation=>{
    const chosen=Array.isArray(s._modEntries)?s._modEntries.filter(e=>e.id===s.matchId):[],base=chosen.length===1?inboxDokuReadBases.get(chosen[0]):null;
    if(!base||!inboxDokuContextMatches(doc,base.context))throw new Error('Dokumentationsauswahl ist nicht mehr aktuell. Bitte erneut laden und auswählen.');
    const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b),removing=patch===null;
    if(inboxIsLocal()){
      const target=inboxDokuLocalTarget(doc),list=target.caseData.documentationEntries||[],index=list.indexOf(base.entry);
      if(target.caseData!==base.target.caseData||index<0||!same(list[index],base.data))throw new Error('Der ausgewählte Eintrag wurde geändert oder entfernt. Bitte erneut laden.');
      const next=list.slice();if(removing)next.splice(index,1);else next[index]={...list[index],...patch};
      inboxDokuLocalCommit(target,next);return {ok:true,id:base.id};
    }
    const app=state,cd=String(window.__activeServerCaseId||'')===base.caseId?app.caseData:null;
    const original=cd?.documentationEntries?.find(e=>e.id===base.id),snapshot=JSON.stringify(original);
    const fresh=(await inboxDokuRead(doc)).find(e=>e.id===base.id),current=fresh&&inboxDokuReadBases.get(fresh);
    if(!current||!same(current.data,base.data))throw new Error('Der Servereintrag wurde seit der Auswahl geändert oder entfernt. Bitte erneut laden.');
    if(!inboxDokuContextMatches(doc,base.context))throw new Error('Fallauswahl hat sich geändert.');
    const data=removing?null:{...current.data,...patch};operation.caseId=base.caseId;operation.started=true;
    const response=await fetch(`/api/cases/${encodeURIComponent(base.caseId)}/doku-entries/${encodeURIComponent(base.id)}`,{method:removing?'DELETE':'PUT',credentials:'same-origin',...(removing?{}:{headers:{'Content-Type':'application/json'},body:JSON.stringify({data})})});
    if(!response.ok||(await response.json())?.ok!==true)throw new Error('Ungültige Dokumentationsbestätigung.');
    window.__onlineCaseCache?.delete?.(base.caseId);
    if(inboxDokuContextMatches(doc,base.context)&&cd===state.caseData&&Array.isArray(cd.documentationEntries)){
      const index=cd.documentationEntries.indexOf(original);
      if(index>=0&&JSON.stringify(original)===snapshot){if(removing)cd.documentationEntries.splice(index,1);else cd.documentationEntries[index]={...data,id:base.id};}
      else if(index>=0)toast('Serveränderung bestätigt. Neuere lokale Eingaben bleiben sichtbar; bitte den Bestand abgleichen.');
    }
    return {ok:true,id:base.id};
  });
}
async function inboxDokuCreate(doc,s,entry){
  return inboxDokuWrite(doc,s,async operation=>{
    const context=inboxDokuContext(doc);
    if(inboxIsLocal()){
      const target=inboxDokuLocalTarget(doc);inboxDokuLocalCommit(target,[...(target.caseData.documentationEntries||[]),entry]);return entry;
    }
    const caseId=await inboxDokuCaseId(doc);
    if(!inboxDokuContextMatches(doc,context))throw new Error('Fallauswahl hat sich geändert. Bitte den Vorschlag erneut prüfen.');
    operation.caseId=caseId;operation.started=true;
    const response=await fetch(`/api/cases/${encodeURIComponent(caseId)}/doku-entries`,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({data:entry})});
    if(!response.ok)throw new Error('Dokumentation konnte nicht angelegt werden.');
    const body=await response.json();if(typeof body?.id!=='string'||!body.id.trim())throw new Error('Ungültige Eintragsbestätigung.');
    const saved={...entry,id:body.id};window.__onlineCaseCache?.delete?.(caseId);
    if(inboxDokuContextMatches(doc,context)&&String(window.__activeServerCaseId||'')===caseId){
      const cd=state.caseData,list=cd.documentationEntries;
      if(list===undefined)cd.documentationEntries=[saved];else if(Array.isArray(list)&&!list.some(e=>e&&e.id===saved.id))list.push(saved);
    }
    return saved;
  });
}
// Bestehende Einträge laden. Rückgabe: Array | null (= nur im geöffneten Fall möglich).
async function inboxModListEntries(kind,doc){
  const ref=inboxTargetRef(doc);
  if(kind==='event'||kind==='todo'||kind==='followup'){
    const isEv=kind==='event';
    if(inboxIsLocal()){const all=inboxCentralGet(isEv?inboxCalKey():inboxTodoKey());return all.filter(x=>inboxCaseMatches(x,ref));}
    try{const d=await (await fetch(isEv?'/api/calendar/events':'/api/todos',{credentials:'same-origin'})).json();const all=(isEv?d.events:d.todos)||[];return all.filter(x=>inboxCaseMatches(x,ref));}catch(_e){return [];}
  }
  if(kind==='doku')return inboxDokuRead(doc);
  if(kind==='genehmigung'){
    if(inboxDocIsOpenCase(doc))return (typeof window.__apListForInbox==='function')?window.__apListForInbox():[];
    // Lokal, fremder Fall: dieselbe Form wie __apListForInbox, aber aus dem Registry-Eintrag gelesen.
    if(inboxIsLocal()){
      let cd=null;try{cd=inboxLocalTarget(doc).caseData}catch(_e){return null}
      return (Array.isArray(cd.approvals)?cd.approvals:[]).map(e=>({id:e.id,category:e.category||'',matter:e.matter||'',date:e.date||'',status:e.status||''}));
    }
    return null; // online: Genehmigungen leben im geöffneten Fall (AP-Modul)
  }
  if(kind==='gdp'){
    const target=inboxGoalDecisionTarget(doc);
    if(!target)return null;
    const bridge=window.__goalDecisionPlanningBridge;
    return bridge&&typeof bridge.list==='function'?bridge.list(target.caseData):[];
  }
  return [];
}
// Felder eines Vorschlags aus einem bestehenden Eintrag vorbelegen (beim „Ändern"-Picken).
function inboxModFill(kind,s,e){
  if(kind==='event'){s.title=e.title||'';s.note=e.description||e.note||'';s.location=e.location||'';s.date=String(e.startAt||'').slice(0,10);s.time=String(e.startAt||'').slice(11,16);}
  else if(kind==='todo'||kind==='followup'){s.title=String(e.title||'').replace(/^Wiedervorlage:\s*/i,'');s.note=e.description||e.note||'';s.dueDate=String(e.dueAt||'').slice(0,10);s.priority=e.priority||'normal';}
  else if(kind==='doku'){s.actorGroup=e.actorGroup||'';s.actor=e.actor||'';s.type=e.type||'';s.detail=e.detail||'';s.contactType=e.contactType||'';s.freeDetail=e.freeDetail||'';s.note=e.note||'';s._dokuYear=e.year||'';}
  else if(kind==='genehmigung'){s.art=e.category||'';s.vorgang=e.matter||'';s.reason=e.note||'';s.status=e.status||'';}
  else if(kind==='gdp'){
    s.entryType=e.type||s.entryType||'wish';s.targetId=e.id||'';s.targetTitle=e.title||'';
    s.title=e.title||'';s.description=e.description||'';s.area=e.area||'';s.status=e.status||'';
    s.priority=e.priority||'';s.responsible=e.responsible||'';s.targetDate=e.targetDate||'';
    s.reviewDate=e.reviewDate||'';s.source=e.source||'';s.progress=Number(e.progress||0);
    s.favorite=!!e.favorite;s.smart={...(e.smart||{})};s.decision={...(e.decision||{})};
  }
}
function inboxEventPatch(s){const date=/^\d{4}-\d{2}-\d{2}$/.test(s.date||'')?s.date:null;const p={title:s.title||'',description:s.note||'',location:s.location||'',onlineUrl:s.onlineUrl||'',allDay:!!s.allDay};if(date){const t=inboxEventStartEnd(date,s);p.startAt=t.startAt;p.endAt=t.endAt;}return p;}
function inboxTodoPatch(s,prefix=''){const isFollowup=/^\s*Wiedervorlage\s*:/i.test(prefix);return {title:prefix+String(s.title||'').replace(/^Wiedervorlage:\s*/i,''),description:s.note||'',dueAt:/^\d{4}-\d{2}-\d{2}$/.test(s.dueDate||'')?s.dueDate:'',priority:s.priority||'normal',itemType:isFollowup?'followup':'task',...(isFollowup?{followupKind:'followup',linkedActionKind:'followup'}:{})};}
// Ändern eines bestehenden Eintrags anhand s.matchId.
async function inboxModUpdate(kind,doc,s){
  const id=s.matchId||'';if(!id)throw new Error('Bitte einen bestehenden Eintrag zum Ändern wählen.');
  if(kind==='event'||kind==='todo'||kind==='followup'){
    const isEv=kind==='event';const isFollowup=kind==='followup';const patch=isEv?inboxEventPatch(s):inboxTodoPatch(s,isFollowup?'Wiedervorlage: ':'');
    if(!patch.title)throw new Error((isEv?'Termin':(isFollowup?'Wiedervorlage':'Aufgabe'))+' braucht einen Titel.');
    if(inboxIsLocal()){const key=isEv?inboxCalKey():inboxTodoKey();const list=inboxCentralGet(key);const idx=list.findIndex(x=>String(x.id)===String(id));if(idx<0)throw new Error('Eintrag nicht gefunden.');list[idx]={...list[idx],...patch};inboxCentralSet(key,list);return;}
    const res=await fetch(isEv?`/api/calendar/events/${encodeURIComponent(id)}`:`/api/todos/${encodeURIComponent(id)}`,{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(patch)});if(!res.ok)throw new Error('Änderung konnte nicht gespeichert werden.');return;
  }
  if(kind==='doku'){
    const year=String(s._dokuYear||'').trim()||String(doc.receivedDate||'').slice(0,4)||String(new Date().getFullYear());
    const data={year,actorGroup:s.actorGroup||'',actor:s.actor||'',type:s.type||'',detail:s.detail||'',freeDetail:String(s.freeDetail||s.note||'').trim(),contactType:s.contactType||'',note:''};
    try{if(window.__dokuApplyDate)window.__dokuApplyDate(data,String(doc.receivedDate||'').slice(0,10));}catch(_e){}
    return inboxDokuChange(doc,s,data);
  }
  if(kind==='genehmigung'){
    if(!inboxDocIsOpenCase(doc))throw new Error('Genehmigung ändern: bitte den betroffenen Fall öffnen.');
    if(typeof window.__apUpdateFromInbox!=='function')throw new Error('Genehmigungen-Modul nicht verfügbar.');
    const patch={category:s.art||'',matter:s.vorgang||'',note:s.reason||''};if(s.status)patch.status=s.status;
    if(!window.__apUpdateFromInbox(id,patch))throw new Error('Genehmigungsvorgang nicht gefunden.');return;
  }
  if(kind==='gdp'){
    inboxGoalDecisionApply(doc,{...s,mode:'aenderung',targetId:id,targetTitle:s.targetTitle||''});
    return;
  }
}
// Löschen eines bestehenden Eintrags anhand s.matchId.
async function inboxModDelete(kind,doc,s){
  const id=s.matchId||'';if(!id)throw new Error('Bitte einen bestehenden Eintrag zum Löschen wählen.');
  if(kind==='event'||kind==='todo'||kind==='followup'){
    const isEv=kind==='event';
    if(inboxIsLocal()){const key=isEv?inboxCalKey():inboxTodoKey();inboxCentralSet(key,inboxCentralGet(key).filter(x=>String(x.id)!==String(id)));return;}
    const res=await fetch(isEv?`/api/calendar/events/${encodeURIComponent(id)}`:`/api/todos/${encodeURIComponent(id)}`,{method:'DELETE',credentials:'same-origin'});if(!res.ok)throw new Error('Löschen fehlgeschlagen.');return;
  }
  if(kind==='doku'){
    return inboxDokuChange(doc,s,null);
  }
  if(kind==='genehmigung'){
    if(!inboxDocIsOpenCase(doc))throw new Error('Genehmigung löschen: bitte den betroffenen Fall öffnen.');
    if(typeof window.__apDeleteFromInbox!=='function')throw new Error('Genehmigungen-Modul nicht verfügbar.');
    if(!window.__apDeleteFromInbox(id))throw new Error('Genehmigungsvorgang nicht gefunden.');return;
  }
  if(kind==='gdp'){
    inboxGoalDecisionApply(doc,{...s,mode:'loeschen',targetId:id,targetTitle:s.targetTitle||''});
    return;
  }
}
// Bestehende Einträge in den Vorschlag prefetchen (Laufzeit-Cache s._modEntries; null = nur im Fall).
async function inboxPrefetchMod(doc,i){
  const s=doc.suggestions&&doc.suggestions[i];if(!s)return;
  if(s.kind==='doku'){
    if(s._modLoading)return;
    const token={},context=inboxDokuContext(doc),mode=s.mode;s._modRequest=token;s._modLoading=true;delete s._modError;
    let list,error;try{list=await inboxModListEntries(s.kind,doc);}catch(e){error=e;}
    if(s._modRequest!==token)return;
    s._modLoading=false;
    if(doc.suggestions[i]!==s||s.mode!==mode||!inboxDokuContextMatches(doc,context)){delete s._modEntries;return;}
    s._modEntries=error?[]:list;if(error)s._modError='Dokumentation nicht geladen: '+(error.message||String(error));
    await inboxRerenderKeepScroll();return;
  }
  s._modLoading=true;
  let list;try{list=await inboxModListEntries(s.kind,doc);}catch(_e){list=[];}
  s._modLoading=false;s._modEntries=list;
  await inboxRerenderKeepScroll();
}
window.__inboxRetryDoku=async function(id,i){
  const doc=inboxFindDoc(id),s=doc?.suggestions?.[i];if(!s||s.kind!=='doku'||s._modLoading)return;
  s.matchId='';delete s._modEntries;delete s._modError;await inboxPrefetchMod(doc,i);
};
window.__inboxSugModMode=async function(id,i,mode){
  const doc=inboxFindDoc(id);if(!doc||!doc.suggestions||!doc.suggestions[i])return;const s=doc.suggestions[i];
  s.mode=(mode==='aenderung'||mode==='loeschen')?mode:'neu';
  s.matchId='';delete s._modEntries;delete s._modLoading;delete s._modRequest;delete s._modError;
  await inboxPersist(doc);await inboxRerenderKeepScroll(); // Render stößt bei Bedarf den Prefetch an
};
window.__inboxSugModPick=async function(id,i,entryId){
  const doc=inboxFindDoc(id);if(!doc||!doc.suggestions||!doc.suggestions[i])return;const s=doc.suggestions[i];
  s.matchId=entryId;
  if(s.mode==='aenderung'&&Array.isArray(s._modEntries)){const hit=s._modEntries.find(e=>String(e.id)===String(entryId));if(hit)inboxModFill(s.kind,s,hit);}
  await inboxPersist(doc);await inboxRerenderKeepScroll();
};
// Modus-Leiste (Neu/Ändern/Löschen) + Eintrags-Picker für event/todo/doku/genehmigung.
function inboxEditBar(doc,i,s,dis){
  const mode=(s.mode==='aenderung'||s.mode==='loeschen')?s.mode:'neu';
  const modeSel=`<select class="sug-sm" ${dis} title="Neu anlegen / Ändern / Löschen" onchange="window.__inboxSugModMode('${doc.id}',${i},this.value)"><option value="neu" ${mode==='neu'?'selected':''}>Neu anlegen</option><option value="aenderung" ${mode==='aenderung'?'selected':''}>Ändern</option><option value="loeschen" ${mode==='loeschen'?'selected':''}>Löschen</option></select>`;
  let picker='';
  if(mode!=='neu'){
    if(s._modEntries===undefined&&!s._modLoading){inboxPrefetchMod(doc,i);}
    if(s._modLoading||s._modEntries===undefined)picker=`<select class="sug-mid" disabled><option>Einträge werden geladen…</option></select>`;
    else if(s._modError)picker=`<span class="sug-hint" role="alert">${esc(s._modError)}</span><button type="button" class="btn light" onclick="window.__inboxRetryDoku('${doc.id}',${i})">Erneut laden</button>`;
    else if(s._modEntries===null)picker=`<span class="sug-hint" style="flex:1 1 auto;margin:0">Nur im geöffneten Fall möglich – bitte den Fall${doc.caseLabel?` „${esc(doc.caseLabel)}"`:''} öffnen.</span>`;
    else if(!s._modEntries.length)picker=`<span class="sug-hint" style="flex:1 1 auto;margin:0">Keine bestehenden Einträge für diesen Fall gefunden.</span>`;
    else{const opts=`<option value="">— Eintrag wählen —</option>`+s._modEntries.map(e=>`<option value="${escAttr(e.id)}" ${String(s.matchId||'')===String(e.id)?'selected':''}>${esc(inboxModEntryLabel(s.kind,e))}</option>`).join('');picker=`<select class="sug-wide" ${dis} title="Bestehender Eintrag" onchange="window.__inboxSugModPick('${doc.id}',${i},this.value)">${opts}</select>`;}
  }
  return `<div class="sug-mod-toolbar" style="flex:1 1 100%">${modeSel}${picker}</div>`;
}
// Einen NICHT-Aktions-Vorschlag anwenden – gemeinsame Dispatch-Tabelle für Batch-Übernehmen UND den
// Einzel-Ausführen-Button. Aktionen (kind==='action') werden separat behandelt (Batch: pendingAction-
// Sammler; Einzel: Modul direkt öffnen). Wirft bei Fehler.
async function inboxApplyKontakt(doc,s){
  const iso=/^\d{4}-\d{2}-\d{2}$/.test(String(s.date||''))?s.date:(String(doc.receivedDate||'').slice(0,10)||new Date().toISOString().slice(0,10));
  const art=String(s.art||'').trim()||'Persönlicher Kontakt';
  const dd=iso.slice(8,10)+'.'+iso.slice(5,7)+'.'+iso.slice(0,4);
  const entry={year:iso.slice(0,4),actorGroup:'Betreute Person',actor:'',type:'Persönlicher Kontakt (§ 1863 BGB)',detail:art,freeDetail:['Datum: '+dd,String(s.note||'').trim()].filter(Boolean).join(' · '),contactType:art,note:'',source:'kontaktmonitor'};
  await inboxDokuCreate(doc,s,entry);
  try{window.__kmRefreshCache&&window.__kmRefreshCache();}catch(_e){}
}
async function inboxApplyGoalDecision(doc,s){
  const mode=(s.mode==='aenderung'||s.mode==='loeschen')?s.mode:'neu';
  if(mode==='aenderung'){await inboxModUpdate('gdp',doc,s);return;}
  if(mode==='loeschen'){await inboxModDelete('gdp',doc,s);return;}
  inboxGoalDecisionApply(doc,{...s,mode:'neu'});
}
async function inboxApplyByKind(doc,s){
  switch(s.kind){
    case 'event': await inboxApplyEvent(doc,s); return;
    case 'todo': await inboxApplyTodo(doc,s,''); return;
    case 'followup': await inboxApplyFollowup(doc,s); return;
    case 'doc': await inboxApplyDoc(doc,s); return;
    case 'doku': await inboxApplyDoku(doc,s); return;
    case 'stammdaten': await inboxApplyStammdaten(doc,s); return;
    case 'schuld': await inboxApplySchuld(doc,s); return;
    case 'frist': await inboxApplyFrist(doc,s); return;
    case 'genehmigung': await inboxApplyGenehmigung(doc,s); return;
    case 'vorsorge': await inboxApplyVorsorge(doc,s); return;
    case 'taskareas': await inboxApplyTaskAreas(doc,s); return;
    case 'kontakt': await inboxApplyKontakt(doc,s); return;
    case 'contact': await inboxApplyContact(doc,s); return;
    case 'gdp': await inboxApplyGoalDecision(doc,s); return;
    default: throw new Error('Unbekannte Vorschlagsart.');
  }
}
// Genau EINEN Vorschlag ausführen (für den viereckigen Einzel-Ausführen-Button ▷ je Zeile). Gibt
// {module:def} zurück, wenn es eine modulöffnende Aktion ist (der Aufrufer schließt dann den Posteingang
// und öffnet das Modul); sonst null (normaler Schreibvorgang). Wirft bei Fehler.
async function inboxApplyOneSuggestion(doc,s){
  if(s.kind!=='action'){await inboxApplyByKind(doc,s);return null;}
  const def=INBOX_ACTIONS[s.actionKey];if(!def)throw new Error('Unbekannte Aktion.');
  if(s.actionKey==='case.new'&&inboxIsLocal()){
    if(typeof window.openCaseIntake!=='function')throw new Error('Fallbeginn-Assistent nicht verfügbar.');
    const f=s.form||{};
    const prefill={firstName:String(f.firstName||'').trim(),lastName:String(f.lastName||'').trim(),birthDate:inboxDeDateToIso(f.birthDate),fileNumber:String(f.fileNumber||'').trim()};
    return {module:{label:'Fallbeginn (Intake)',open:()=>{try{window.openCaseIntake(prefill);}catch(_e){}}}};
  }
  const mode=s.mode||def.defaultMode||'direkt';
  if(mode==='direkt'&&inboxActionHasForm(s.actionKey)){await inboxActionWrite(doc,s);return null;}
  if(typeof def.open!=='function')throw new Error('Aktion kann nicht ausgeführt werden.');
  return {module:def};
}
// Einzel-Ausführen-Button-Handler (▷ neben Haken/×): wendet den Vorschlag SOFORT an (unabhängig vom
// Häkchen), markiert ihn als übernommen und rendert neu; bei modulöffnenden Aktionen wird der Posteingang
// geschlossen und das Zielmenü geöffnet.
window.__inboxApplyOne=async function(id,i){
  const doc=inboxFindDoc(id);if(!doc||!doc.suggestions||!doc.suggestions[i])return;
  const s=doc.suggestions[i];if(s.applied)return;
  let res;
  try{res=await inboxApplyOneSuggestion(doc,s);}
  catch(e){toast('Nicht übernommen: '+(e.message||String(e)));return;}
  s.applied=true;
  if(doc.suggestions.every(x=>!x.accepted||x.applied))doc.status='verarbeitet';
  await inboxPersist(doc);
  try{if(typeof window.__refreshCalendarTodoIndicators==='function')window.__refreshCalendarTodoIndicators();}catch(_e){}
  try{window.__refreshBueroIndicator&&window.__refreshBueroIndicator();}catch(_e){}
  if(res&&res.module){
    try{window.closeModal&&window.closeModal();}catch(_e){}
    toast(`„${res.module.label}" – Menü wird geöffnet.`);
    setTimeout(()=>{try{res.module.open&&res.module.open();}catch(_e){}},120);
    return;
  }
  await inboxRerenderKeepScroll();
  toast('Vorschlag übernommen.');
};
/* ===== Brücke zur KI-Fallbesprechung (Nutzerwunsch 2026-07-17: der freie Chat kann dieselben
   fallbezogenen Aktionen vorschlagen und UMSETZEN wie der Posteingang). Bewusst schmal: der Chat
   hält seine Vorschläge selbst (KEINE synthetischen Posteingang-Dokumente) und nutzt von hier nur
   Schema, Anweisungs-/Referenztext, Normalisierung, den EINEN Anwendungspfad und eine kompakte
   Kartenbeschreibung. Das doc-Objekt beim Anwenden trägt nur die Fallauflösung (caseLabel ''
   = geöffneter Fall, s. inboxDocIsOpenCase) und sprechende Platzhalter-Metadaten. */
function inboxChatDescribe(s){
  const K={event:'Termin',todo:'Aufgabe',followup:'Wiedervorlage',doku:'Falldokumentations-Eintrag',kontakt:'Persönlicher Kontakt (§ 1863)',doc:'Zu erstellendes Dokument',stammdaten:'Stammdaten-Änderung',contact:'Adressverzeichnis-Kontakt',taskArea:'Aufgabenkreis-Änderung',taskAreas:'Aufgabenkreis-Änderung',schuld:'Schuldenregulierung',frist:'Frist',vorsorge:'Vorsorge & Verfügungen',genehmigung:'Genehmigung',action:'Modul-Aktion'};
  const MODES={neu:'neu anlegen',aenderung:'ändern',loeschen:'löschen'};
  let titel=K[s&&s.kind]||('Vorschlag ('+String(s&&s.kind||'?')+')');
  if(s&&s.mode&&MODES[s.mode])titel+=' – '+MODES[s.mode];
  if(s&&s.kind==='action'){const def=(typeof INBOX_ACTIONS!=='undefined'&&INBOX_ACTIONS[s.actionKey])||null;if(def)titel='Aktion: '+def.label;}
  const skip=new Set(['kind','accepted','applied','mode','matchId','connectionId','calendarRef','actionKey','changes']);
  const zeilen=[];
  if(s&&Array.isArray(s.changes))s.changes.forEach(c=>{if(c)zeilen.push(`${c.label||c.path||''}: ${String(c.oldValue||'').trim()?String(c.oldValue).trim()+' → ':''}${String(c.newValue||'').trim()}`);});
  Object.keys(s||{}).forEach(k=>{
    if(skip.has(k)||k[0]==='_')return;
    const v=s[k];
    if(v==null)return;
    if(typeof v==='object'){if(k==='form'||k==='felder'){Object.keys(v).forEach(fk=>{const fv=String(v[fk]==null?'':v[fk]).trim();if(fv)zeilen.push(`${fk}: ${fv}`);});}return;}
    const t=String(v).trim();
    if(t)zeilen.push(`${k}: ${t}`);
  });
  return {titel,zeilen:zeilen.slice(0,12)};
}
window.__inboxChatBridge={
  schema:function(){return inboxSchema();},
  promptBody:function(caseLabels,bueroBlock){return inboxPromptBody(Array.isArray(caseLabels)?caseLabels:[],bueroBlock||'');},
  normalize:function(out,caseLabel){try{return inboxNormalizeSuggestions(out||{},{caseLabel:String(caseLabel||'')});}catch(_e){return [];}},
  apply:async function(caseLabel,s){return inboxApplyOneSuggestion({id:'chat-'+Date.now().toString(36),caseLabel:String(caseLabel||''),fileName:'KI-Fallbesprechung',sender:'KI-Fallbesprechung',shortDesc:'KI-Fallbesprechung'},s);},
  describe:function(s){try{return inboxChatDescribe(s);}catch(_e){return {titel:(s&&s.kind)||'Vorschlag',zeilen:[]};}}
};
// „→ … öffnen"-Button einer modulöffnenden Aktion: reine Navigation – öffnet das Zielmenü direkt, OHNE
// den Vorschlag als erledigt zu markieren (im Gegensatz zum Einzel-Ausführen-Button ▷).
window.__inboxOpenActionModule=function(id,i){
  const doc=inboxFindDoc(id);if(!doc||!doc.suggestions||!doc.suggestions[i])return;
  const def=INBOX_ACTIONS[doc.suggestions[i].actionKey];
  if(!def||typeof def.open!=='function'){toast('Menü nicht verfügbar.');return;}
  try{window.closeModal&&window.closeModal();}catch(_e){}
  setTimeout(()=>{try{def.open();}catch(_e){}},60);
};
window.__inboxApplySelected=async function(id){
  const doc=inboxFindDoc(id);
  if(!doc||!(doc.suggestions||[]).length)return;
  let applied=0,docsCreated=0,docTasks=0,directWrites=0,deferredPrepare=0;const errors=[];let pendingAction=null;
  for(const s of doc.suggestions){
    if(!s.accepted||s.applied)continue;
    try{
      if(s.kind==='action'){
        const def=INBOX_ACTIONS[s.actionKey];if(!def)throw new Error('Unbekannte Aktion.');
        // Lokal „Neuen Fall anlegen": es gibt keinen Server-Fallspeicher. Statt einer Fehlermeldung
        // öffnet das Übernehmen den Fallbeginn-Assistenten – vorbefüllt mit Nachname/Vorname/
        // Geburtsdatum/Aktenzeichen aus der Maske (Nutzerwunsch). Verhält sich wie eine „vorbereiten"-
        // Aktion (öffnet einen Vollbild-Assistenten, ersetzt den Posteingang) → teilt sich das eine
        // pendingAction-Fenster, weitere solche Aktionen bleiben ausgewählt.
        if(s.actionKey==='case.new'&&inboxIsLocal()){
          if(typeof window.openCaseIntake!=='function')throw new Error('Fallbeginn-Assistent nicht verfügbar.');
          const f=s.form||{};
          const prefill={firstName:String(f.firstName||'').trim(),lastName:String(f.lastName||'').trim(),birthDate:inboxDeDateToIso(f.birthDate),fileNumber:String(f.fileNumber||'').trim()};
          if(!pendingAction){pendingAction={open:()=>{try{window.closeModal&&window.closeModal();}catch(_e){}try{window.openCaseIntake(prefill);}catch(_e){}},label:'Fallbeginn (Intake)',mode:'vorbereiten'};}
          else{deferredPrepare++;continue;}
        }else{
          const mode=s.mode||def.defaultMode||'direkt';
          if(mode==='direkt'&&inboxActionHasForm(s.actionKey)){await inboxActionWrite(doc,s);directWrites++;}
          else{
            if(typeof def.open!=='function')throw new Error('Aktion kann nicht vorbereitet werden.');
            // Alle „vorbereiten"-Aktionen teilen sich EIN Fenster (#modal) → nur die erste öffnet ihr
            // Menü. Weitere bleiben AUSGEWÄHLT (nicht als erledigt markieren), damit sie nach dem
            // Schließen mit erneutem „Übernehmen" nacheinander abgearbeitet werden können.
            if(!pendingAction){pendingAction={open:def.open,label:def.label,mode};}
            else{deferredPrepare++;continue;}
          }
        }
      }else{
        // Alle Nicht-Aktions-Vorschläge über die gemeinsame Dispatch-Tabelle (identisch zum Einzel-Button).
        await inboxApplyByKind(doc,s);
        if(s.kind==='doc'){if((String(s.docType||'').trim()||'Freidokument')==='Freidokument')docsCreated++;else docTasks++;}
      }
      s.applied=true;applied++;
    }catch(e){errors.push(e.message||String(e))}
  }
  if(applied&&doc.suggestions.every(s=>!s.accepted||s.applied))doc.status='verarbeitet';
  await inboxPersist(doc);
  /* D49/D50: Kopie in den Dokumentenspeicher – nur wenn wirklich etwas übernommen wurde und
     das Häkchen im Ablageort-Kasten steht. inboxZielKopieren legt höchstens EINE Kopie je
     Dokument an und wirft nicht: eine misslungene Kopie darf die Übernahme nicht kippen. */
  if(applied)await inboxZielKopieren(doc);
  try{if(typeof window.__refreshCalendarTodoIndicators==='function')window.__refreshCalendarTodoIndicators()}catch(_e){}
  try{window.__refreshBueroIndicator&&window.__refreshBueroIndicator()}catch(_e){}
  const uniq=[...new Set(errors)];
  // Öffnet eine Aktion ein Modul, ersetzt dieses den Posteingang (gemeinsames #modal). Daher NICHT
  // den Posteingang neu rendern, sondern kurz danach das Zielmodul öffnen.
  if(pendingAction){
    toast(`${applied} übernommen.${directWrites?` ${directWrites} Aktion(en) direkt gespeichert.`:''} „${pendingAction.label}" (${pendingAction.mode==='vorbereiten'?'Vorbereiten':'Direkt umsetzen'}) – Menü wird geöffnet.${deferredPrepare?` ${deferredPrepare} weitere vorzubereitende Aktion(en) bleiben ausgewählt – nach dem Schließen erneut „Übernehmen".`:''}${uniq.length?` Nicht übernommen: ${uniq.join(' | ')}`:''}`);
    setTimeout(()=>{try{pendingAction.open()}catch(_e){}},160);
    return;
  }
  await renderInboxModal();
  toast(`${applied} Vorschlag/Vorschläge übernommen.${directWrites?` ${directWrites} Aktion(en) direkt gespeichert.`:''}${docsCreated?` ${docsCreated} Schreiben im Freidokument vorbereitet.`:''}${docTasks?` ${docTasks} Aufgabe(n) für strukturierte Dokumente angelegt.`:''}${uniq.length?` Nicht übernommen: ${uniq.join(' | ')}`:''}`);
};

/* --- Download (umbenannt) + Loeschen --- */
window.__inboxDownload=async function(id){
  const doc=inboxFindDoc(id);
  if(!doc)return;
  const file=await inboxGetFile(doc);
  if(!file){toast('Datei ist in dieser Sitzung nicht mehr verfügbar.');return}
  const url=URL.createObjectURL(file);
  const a=document.createElement('a');
  a.href=url;a.download=inboxRenamedName(doc);
  document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),3000);
};
window.__inboxDownloadAllZip=async function(){
  const entries=[];let missing=0;
  for(const doc of inboxDocs){
    const file=await inboxGetFile(doc);
    if(!file){missing++;continue}
    entries.push({name:inboxRenamedName(doc),data:new Uint8Array(await file.arrayBuffer())});
  }
  if(!entries.length){toast('Keine Dateien verfügbar.');return}
  const zip=phase4ZipStore(entries);
  const url=URL.createObjectURL(new Blob([zip],{type:'application/zip'}));
  const a=document.createElement('a');
  a.href=url;a.download=`Posteingang_${new Date().toISOString().slice(0,10)}.zip`;
  document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),3000);
  toast(`${entries.length} umbenannte Datei(en) als ZIP heruntergeladen${missing?` (${missing} nicht mehr in der Sitzung verfügbar)`:''}.`);
};
window.__inboxDelete=async function(id){
  const doc=inboxFindDoc(id);
  if(!doc)return;
  if(!confirm(`„${inboxRenamedName(doc)}“ wirklich aus dem Posteingang löschen?`))return;
  if(inboxIsLocal()){
    window.bueroLocal.inboxDocuments=window.bueroLocal.inboxDocuments.filter(d=>d.id!==id);
    delete inboxLocalFiles[id];
    try{window.saveBueroLocal()}catch(_e){}
  }else{
    try{await fetch(`/api/inbox/${encodeURIComponent(id)}`,{method:'DELETE',credentials:'same-origin'})}catch(_e){}
  }
  await renderInboxModal();
  toast('Dokument gelöscht.');
};
// Nutzerwunsch: den gesamten Posteingang in einem Schritt leeren (alle Dokumente loeschen) -
// z.B. nachdem alle Schreiben verarbeitet und umbenannt in die Fallablage uebernommen wurden.
window.__inboxClearAll=async function(){
  const docs=inboxDateAll?inboxDocs.slice():inboxDocs.filter(d=>inboxDocDay(d)===inboxDateFilter);
  if(!docs.length){toast('Der Posteingang ist bereits leer.');return}
  if(!confirm(`Wirklich ${docs.length} Dokument(e) ${inboxDateAll?'aus allen Posteingängen':'aus dem Posteingang vom '+inboxDateFilter} löschen? Dies kann nicht rückgängig gemacht werden.`))return;
  if(inboxIsLocal()){
    if(inboxDateAll)window.bueroLocal.inboxDocuments=[];
    else window.bueroLocal.inboxDocuments=window.bueroLocal.inboxDocuments.filter(d=>inboxDocDay(d)!==inboxDateFilter);
    for(const d of docs)delete inboxLocalFiles[d.id];
    try{window.saveBueroLocal()}catch(_e){}
  }else{
    let failed=0;
    for(const d of docs){
      try{const res=await fetch(`/api/inbox/${encodeURIComponent(d.id)}`,{method:'DELETE',credentials:'same-origin'});if(!res.ok)failed++}
      catch(_e){failed++}
    }
    if(failed){toast(`${failed} Dokument(e) konnten nicht gelöscht werden.`);await renderInboxModal();return}
  }
  await renderInboxModal();
  toast('Posteingang geleert.');
};

/* --- Rendering --- */
/* ---------- D49: Ablageort im Dokumentenspeicher ----------
   Vorschlag = dieselbe Ordnerstruktur, die der Posteingang ohnehin bespielt. Handverstellte
   Ziele liegen unter doc.zielOrdner und gewinnen. Kopiert wird beim Übernehmen der Karte,
   sofern das Häkchen steht (Vorgabe: ja). doc.copiedFileId verhindert Dubletten. */
function inboxZielTeile(doc){
  const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(String((doc&&doc.receivedDate)||''));
  return m?['Posteingang',m[1],m[2],m[3]]:['Posteingang'];
}
function inboxZiel(doc){
  const z=doc&&doc.zielOrdner;
  if(z&&typeof z==='object'){
    let passt=z.bereich!=='case';
    if(!passt&&z.caseId&&doc&&doc.caseId)passt=String(z.caseId)===String(doc.caseId);
    else if(!passt&&!z.caseId&&z.fallLabel){
      const hits=inboxCaseRecords().filter(c=>c.id&&c.label===String(z.fallLabel));
      passt=hits.length===1&&String((doc&&doc.caseLabel)||'')===String(z.fallLabel);
    }
    if(passt)return z;
  }
  const fall=String((doc&&doc.caseLabel)||'').trim();
  const caseId=String((doc&&doc.caseId)||'').trim();
  return {art:'vorschlag',bereich:(caseId||fall)?'case':'office',caseId,fallLabel:fall,teile:inboxZielTeile(doc)};
}
function inboxZielText(doc){
  const z=inboxZiel(doc);
  const kopf=z.bereich==='case'?('Fallakte '+(z.fallLabel||String((doc&&doc.caseLabel)||'')||'(Fall wählen)')):'Büro-Ablage';
  const rest=(z.art==='manuell')?(z.pfad||'(Hauptordner)'):(z.teile||[]).join(' / ');
  return kopf+(rest?(' / '+rest):'');
}
function inboxZielHTML(doc){
  if(inboxIsLocal())return '';   /* der Dokumentenspeicher ist eine Serverfunktion */
  const an=doc.copyToStore!==false;
  const fertig=!!doc.copiedFileId;
  const name=esc(inboxRenamedName(doc));
  const chk=fertig
    ?`<span class="iz-chk">✓ kopiert</span>`
    :`<label class="iz-chk" title="Beim Übernehmen eine Kopie im Dokumentenspeicher ablegen (das Original bleibt im Posteingang)"><input type="checkbox" ${an?'checked':''} onchange="window.__inboxZielChk('${doc.id}',this.checked)">Kopie ablegen</label>`;
  const knopf=fertig?'':`<button type="button" class="btn small iz-wahl" onclick="window.__inboxZielPick('${doc.id}')">Ordner wählen …</button>`;
  const unten=fertig
    ?`<span class="iz-name">Kopie liegt als <b>${esc(doc.copiedName||'')}</b> im Dokumentenspeicher – das Original bleibt hier im Posteingang.</span>`
    :`<span class="iz-name">Kopiert wird als <b>${name}</b>${an?'':' – derzeit abgewählt, es wird nichts kopiert.'}</span>`;
  return `<div class="inbox-ziel${fertig?' iz-fertig':''}">${chk}<span class="iz-pfad" title="Zielordner im Dokumentenspeicher">${esc(inboxZielText(doc))}</span>${knopf}${unten}</div>`;
}
window.__inboxZielChk=async function(id,an){
  const doc=inboxFindDoc(id);if(!doc)return;
  doc.copyToStore=!!an;
  await inboxPersist(doc);
  await inboxRerenderKeepScroll();
};
window.__inboxZielPick=async function(id){
  const doc=inboxFindDoc(id);if(!doc)return;
  if(typeof window.__dokOrdnerPicker!=='function'){toast('Der Dokumentenspeicher ist nicht verfügbar.');return;}
  /* D52: Fall DES DOKUMENTS vorgeben – nicht den gerade geoeffneten. */
  let ktx=null;
  if(String(doc.caseLabel||'').trim()){
    try{const cid=String(await inboxResolveCaseId(doc)||'');if(cid)ktx={area:'case',caseId:cid,label:String(doc.caseLabel||'')};}catch(_e){}
    if(!ktx){toast('Für „'+String(doc.caseLabel||'')+'" ist keine Fallakte auffindbar – bitte Bereich im Dialog wählen.');}
  }else{ktx={area:'office',caseId:''};}
  const ziel=await window.__dokOrdnerPicker('Zielordner für die Kopie wählen',ktx);
  if(!ziel)return;
  let pfad='';
  try{
    const liste=await window.__dokOrdnerListe(ziel.area,ziel.caseId||'');
    const tr=(liste||[]).find(x=>String(x.id||'')===String(ziel.folderId||''));
    pfad=tr?String(tr.pfad||''):'';
  }catch(_e){}
  doc.zielOrdner={art:'manuell',bereich:ziel.area==='case'?'case':'office',caseId:String(ziel.caseId||''),folderId:String(ziel.folderId||''),pfad:pfad,fallLabel:String(doc.caseLabel||'')};
  doc.copyToStore=true;   /* wer einen Ordner wählt, will die Kopie */
  await inboxPersist(doc);
  await inboxRerenderKeepScroll();
};
/* Kopie anlegen – nur einmal je Dokument. Wirft NICHT: das Übernehmen der Vorschläge darf an
   einer fehlgeschlagenen Kopie nicht scheitern, der Hinweis genügt. */
async function inboxZielKopieren(doc){
  try{
    if(!doc||inboxIsLocal())return;
    if(doc.copyToStore===false||doc.copiedFileId)return;
    const z=inboxZiel(doc);
    let caseId=String(z.caseId||'');
    if(z.bereich==='case'&&!caseId){try{caseId=String(await inboxResolveCaseId(doc)||'');}catch(_e){caseId='';}}
    const area=(z.bereich==='case'&&caseId)?'case':'office';
    const wunschName=inboxRenamedName(doc);
    const body={inboxId:String(doc.id),area:area,caseId:caseId,name:wunschName};
    if(z.art==='manuell')body.folderId=String(z.folderId||'');else body.pfad=(z.teile||[]);
    const r=await fetch('/api/documents/files/von-posteingang',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    if(r.status===404){toast('Die Kopie in den Dokumentenspeicher erscheint nach dem nächsten Server-Neustart.');return;}
    if(!r.ok){let j=null;try{j=await r.json();}catch(_e){}throw new Error((j&&j.error)||('HTTP '+r.status));}
    const erg=await r.json();
    doc.copiedFileId=String((erg&&erg.id)||'');
    doc.copiedName=String((erg&&erg.name)||wunschName);
    await inboxPersist(doc);
    /* Ein Server ohne D48 legt die Kopie unter dem ROHNAMEN ab – das darf nicht still bleiben. */
    const roh=String(doc.originalName||doc.fileName||'');
    if(roh&&doc.copiedName===roh&&roh!==wunschName)toast('Kopie abgelegt – noch unter dem ursprünglichen Dateinamen. Nach dem nächsten Server-Neustart greift der neue Name.');
    else toast('Kopie „'+doc.copiedName+'" im Dokumentenspeicher abgelegt – das Original bleibt im Posteingang.');
  }catch(e){toast('Kopie in den Dokumentenspeicher fehlgeschlagen: '+((e&&e.message)||String(e)));}
}
// „Schritt planen"-Leiste: ein Button je datentragendem Menü/Modul (aus INBOX_PLAN_MODULES), nach
// Themen-Gruppen sortiert. Jeder Button legt einen HAND-Vorschlag für dieses Modul an, den der Nutzer
// ausfüllt und mit „Ausgewählte Vorschläge übernehmen" umsetzt. Aufgabenkreise stehen bei den Stammdaten.
function inboxPlanBarHTML(doc){
  const groups=INBOX_PLAN_GROUPS.map(([gk,glabel])=>{
    const btns=INBOX_PLAN_MODULES.filter(m=>m.group===gk).map(m=>`<button type="button" class="inbox-plan-btn" title="${escAttr(m.label)} vorschlagen" onclick="window.__inboxPlanAdd('${doc.id}','${m.key}')">+ ${esc(m.label)}</button>`).join('');
    return btns?`<div class="inbox-plan-group"><span class="inbox-plan-glabel">${esc(glabel)}</span><div class="inbox-plan-btns">${btns}</div></div>`:'';
  }).join('');
  return `<div class="inbox-plan"><div class="inbox-plan-head">Schritt planen – Änderung an einem Menü vorschlagen (Neu · Ändern · Löschen), dann oben in der Karte „Übernehmen" (oder ▷ je Zeile für einzeln):</div><div class="inbox-plan-groups">${groups}</div></div>`;
}
function inboxSugRowHTML(doc,s,i){
  const cb=`<input type="checkbox" ${s.accepted?'checked':''} ${s.applied?'disabled':''} title="Übernehmen" onchange="window.__inboxSugToggle('${doc.id}',${i},this.checked)">`;
  const dis=s.applied?'disabled':'';
  const inp=(key,cls,ph,type)=>`<input type="${type||'text'}" class="${cls}" value="${escAttr(s[key]||'')}" placeholder="${escAttr(ph||'')}" ${dis} onchange="window.__inboxSugField('${doc.id}',${i},'${key}',this.value)">`;
  let fields='';
  // Verlauf-Module (Termin/Aufgabe/Doku): Modus-Leiste Neu/Ändern/Löschen + Eintrags-Picker; bei
  // „Löschen" nur ein Hinweis statt der Felder. inboxEditBar liefert die Leiste (volle Breite).
  const modeDel=(s.mode==='loeschen');
  const delHint='<span class="sug-hint" style="flex:1 1 100%;margin:0">Der gewählte Eintrag wird beim Übernehmen gelöscht.</span>';
  const planDokuCheck=()=>`<label class="sug-check" style="flex:1 1 100%" title="Legt zusätzlich einen als Planung gekennzeichneten Eintrag in der Falldokumentation an"><input type="checkbox" ${s.alsoDoku!==false?'checked':''} ${dis} onchange="window.__inboxSugFieldRR('${doc.id}',${i},'alsoDoku',this.checked)">auch in Falldokumentation übernehmen</label>`;
  if(s.kind==='event'){
    const allDay=!!s.allDay;
    // Ganztägig blendet Beginn-/Endzeit aus; sonst Uhrzeit (Beginn) + Endzeit nebeneinander.
    const timeFields=allDay?'':`${inp('time','sug-time','','time')}${inp('endTime','sug-time','','time')}`;
    const allDayChk=`<label class="sug-check" title="Ganztägig – ohne feste Uhrzeit"><input type="checkbox" ${allDay?'checked':''} ${dis} onchange="window.__inboxSugFieldRR('${doc.id}',${i},'allDay',this.checked)">Ganztägig</label>`;
    fields=inboxEditBar(doc,i,s,dis)+(modeDel?delHint:`${inp('title','sug-wide','Titel')}${inp('date','sug-date','','date')}${timeFields}${allDayChk}${inp('location','sug-mid','Ort')}${inp('onlineUrl','sug-mid','Online-Link (optional)')}${inp('note','sug-wide','Notiz')}${inboxCalTargetHTML(doc,i,s,dis)}${planDokuCheck()}`);
  }
  else if(s.kind==='todo')fields=inboxEditBar(doc,i,s,dis)+(modeDel?delHint:`${inp('title','sug-wide','Titel')}${inp('dueDate','sug-date','','date')}<select ${dis} onchange="window.__inboxSugField('${doc.id}',${i},'priority',this.value)"><option value="high" ${s.priority==='high'?'selected':''}>Hoch</option><option value="normal" ${!s.priority||s.priority==='normal'?'selected':''}>Normal</option><option value="low" ${s.priority==='low'?'selected':''}>Niedrig</option></select>${inp('note','sug-wide','Notiz')}${planDokuCheck()}`);
  else if(s.kind==='followup')fields=inboxEditBar(doc,i,s,dis)+(modeDel?delHint:`${inp('title','sug-wide','Wiedervorlage')}${inp('dueDate','sug-date','','date')}<select ${dis} onchange="window.__inboxSugField('${doc.id}',${i},'priority',this.value)"><option value="high" ${s.priority==='high'?'selected':''}>Hoch</option><option value="normal" ${!s.priority||s.priority==='normal'?'selected':''}>Normal</option><option value="low" ${s.priority==='low'?'selected':''}>Niedrig</option></select>${inp('note','sug-wide','Notiz')}${inp('reason','sug-wide','Grund / Fundstelle')}${planDokuCheck()}`);
  else if(s.kind==='doku'){
    // Dieselben offenen, serverseitig gepflegten Kataloge wie in der Falldokumentation. Freie
    // Ergänzungen bleiben möglich; ein lokales geschlossenes Select würde Büro-Erweiterungen sperren.
    const dokuInput=(key,combo,ph)=>`<input type="text" data-combo="${combo}" autocomplete="off" class="sug-mid" value="${escAttr(s[key]||'')}" placeholder="${escAttr(ph)}" ${dis} onchange="window.__inboxSugField('${doc.id}',${i},'${key}',this.value)">`;
    fields=inboxEditBar(doc,i,s,dis)+(modeDel?delHint:`${dokuInput('actorGroup','doku_actorGroup','Akteursgruppe')}${dokuInput('actor','doku_actor','Akteursdetails')}${dokuInput('type','doku_type','Vorgangsart')}${dokuInput('detail','doku_detail','Vorgangsdetails')}${dokuInput('contactType','doku_contactType','Kontaktart')}${inp('freeDetail','sug-wide','Weitere Vorgangsdetails')}`);
  }
  else if(s.kind==='stammdaten'){
    // Datenänderung mit echter Eingabemaske: Zielbereich-Auswahl (Sektion), Modus (Neu/Ändern/Löschen),
    // beschriftete Felder je Bereich; skalar (section='') = einzelne Stammdatenfelder über Picker.
    const secLabel=INBOX_SECTION_LABELS[s.section]||'';
    const finp=(f,fi)=>{
      const val=f.newValue||'';
      if(f.type==='select'&&Array.isArray(f.options))return `<select class="sug-stamm-new" ${dis} onchange="window.__inboxSugStammField('${doc.id}',${i},${fi},this.value)">${f.options.map(o=>{const ov=Array.isArray(o)?o[0]:o,ol=Array.isArray(o)?o[1]:o;return `<option value="${escAttr(ov)}" ${val===ov?'selected':''}>${esc(ol)}</option>`}).join('')}</select>`;
      const comboKey=(f.type==='combo'&&typeof f.options==='string')?f.options:((s.section==='')?inboxScalarFieldComboKey(f.path):inboxSectionFieldComboKey(s.section,f.path,s.fields));
      if(comboKey)return `<input type="text" data-combo="${escAttr(comboKey)}" autocomplete="off" class="sug-stamm-new" value="${escAttr(val)}" ${dis} placeholder="${escAttr(f.label||'')}" onchange="window.__inboxSugStammField('${doc.id}',${i},${fi},this.value)">`;
      const t=f.type==='date'?'date':(f.type==='num'?'number':'text');
      // Sortierte Combobox (datalist) aus dem Originalfeld, wenn vorhanden (Nutzerwunsch).
      const opts=(s.section==='')?inboxScalarFieldOptions(f.path):inboxSectionFieldOptions(s.section,f.path);
      let listAttr='',dl='';
      if(t==='text'){const ref=inboxListRef(doc,i,'f'+fi,opts||[]);listAttr=ref.la;dl=ref.dl;}
      return `<input type="${t}"${f.type==='num'?' step="0.01"':''}${listAttr} class="sug-stamm-new" value="${escAttr(val)}" ${dis} placeholder="${escAttr(f.label||'')}" onchange="window.__inboxSugStammField('${doc.id}',${i},${fi},this.value)">${dl}`;
    };
    const rows=(Array.isArray(s.fields)?s.fields:[]).map((f,fi)=>{
      const oldv=(s.mode==='aenderung'&&s.section==='')?`<span class="sug-stamm-old" title="bisher">${esc(f.oldValue||'—')}</span> <span class="sug-stamm-arrow">→</span> `:'';
      const rm=(s.section===''&&!s.applied)?`<button type="button" class="sug-field-del" title="Feld entfernen" onclick="window.__inboxSugRemoveField('${doc.id}',${i},${fi})">×</button>`:'';
      return `<div class="sug-stamm-field"><span class="sug-stamm-flabel">${esc(f.label||f.path)}</span>${oldv}${finp(f,fi)}${rm}</div>`;
    }).join('');
    const reasonInp=`<input type="text" class="sug-wide sug-stamm-reason-inp" value="${escAttr(s.reason||'')}" placeholder="Begründung / Fundstelle im Schreiben" ${dis} onchange="window.__inboxSugField('${doc.id}',${i},'reason',this.value)">`;
    if(s.section===''){
      // Skalare Stammdatenfelder (Person / Verfahren / Gesundheit) über eine durchsuchbare, nach
      // Kategorien gruppierte Combobox (Datalist) statt eines langen flachen Drop-Downs. Die Labels
      // sind mit „Kategorie · Feld" versehen; da der Katalog nach Kategorien geblockt ist, erscheint
      // die Liste gruppiert, und Tippen filtert (z. B. „Gesundheit" oder „Blut").
      const dlId='sdfDL_'+doc.id+'_'+i;
      const dlOpts=inboxStammFieldOpts().map(o=>`<option value="${escAttr(o.full)}"></option>`).join('');
      const picker=s.applied?'':`<input class="sug-wide" list="${dlId}" placeholder="+ Stammdatenfeld suchen/wählen …" title="Tippen zum Filtern (nach Kategorie gruppiert) oder aus der Liste wählen" onchange="window.__inboxSugPickScalarField('${doc.id}',${i},this)"><datalist id="${dlId}">${dlOpts}</datalist>`;
      const body=rows||`<div class="sug-hint">Noch kein Feld gewählt – oben ein Stammdatenfeld hinzufügen.</div>`;
      fields=`<div class="sug-stamm"><div class="sug-stamm-topic"><strong>Stammdaten ändern</strong> <span class="sug-stamm-badge">Person / Verfahren / Gesundheit</span></div><div class="sug-mod-toolbar">${picker}</div>${body}${reasonInp}</div>`;
    }else{
      // Listen-Sektion: Zielbereich + Modus + (bei Ändern/Löschen) Eintragsauswahl aus dem Fall.
      const allowed=Array.isArray(s.moduleSections)&&s.moduleSections.length?new Set(s.moduleSections):null;
      const secSel=`<select class="sug-mid" ${dis} title="Zielbereich" onchange="window.__inboxSugSection('${doc.id}',${i},this.value)">${INBOX_SECTION_GROUPS.map(([gl,secs])=>{const opts=secs.filter(sec=>!allowed||allowed.has(sec)).map(sec=>`<option value="${escAttr(sec)}" ${s.section===sec?'selected':''}>${esc(INBOX_SECTION_LABELS[sec]||sec)}</option>`).join('');return opts?`<optgroup label="${escAttr(gl)}">${opts}</optgroup>`:'';}).join('')}</select>`;
      const modeSel=`<select class="sug-sm" ${dis} title="Aktion" onchange="window.__inboxSugMode('${doc.id}',${i},this.value)"><option value="neu" ${s.mode==='neu'?'selected':''}>Neu</option><option value="aenderung" ${s.mode==='aenderung'?'selected':''}>Ändern</option><option value="loeschen" ${s.mode==='loeschen'?'selected':''}>Löschen</option></select>`;
      let picker='';
      if(s.mode==='aenderung'||s.mode==='loeschen'){
        const entries=inboxSectionEntries(s.section,doc,s);
        if(entries==='loading')picker=`<div class="sug-hint">Einträge des Zielfalls „${esc(doc.caseLabel||'')}“ werden geladen …</div>`;
        else if(entries===null)picker=inboxCanCrossCase(doc)?`<div class="sug-hint">Einträge des Zielfalls konnten nicht geladen werden.</div>`:`<div class="sug-hint">Zum Ändern/Löschen bitte den betroffenen Fall öffnen (bei zugeordnetem Fall werden die Einträge automatisch geladen).</div>`;
        else if(!entries.length)picker=`<div class="sug-hint">Keine vorhandenen Einträge in diesem Bereich${doc.caseLabel?` (Fall „${esc(doc.caseLabel)}“)`:''}.</div>`;
        else picker=`<div class="sug-stamm-field"><span class="sug-stamm-flabel">Eintrag</span><select class="sug-stamm-new" ${dis} onchange="window.__inboxSugPickEntry('${doc.id}',${i},this.value)"><option value="">– Eintrag wählen –</option>${entries.map(e=>`<option value="${e.idx}" ${String(s.matchIdx)===String(e.idx)?'selected':''} ${e.tagged?'disabled':''}>${esc(e.label)}${e.tagged?' (aus Schuldenregulierung)':''}</option>`).join('')}</select></div>`;
      }
      const body=(s.mode==='loeschen')?'':rows;
      // Badge nur, wenn er mehr sagt als die Überschrift: Bei Modulen mit mehreren Zielbereichen nennt
      // er den genauen (Überschrift „Vermögenswert" + Badge „(Anfangsvermögen)"; „Gesundheit" + „Diagnose").
      // Bei Ein-Bereich-Modulen ist der topic aus INBOX_PLAN_MODULES gleichlautend (Sozialleistung,
      // Versicherung, Bankverbindung …) – dort wäre der Badge reine Doppelung. Gleiches gilt nach einem
      // Bereichswechsel, weil __inboxSugSection den topic auf das Bereichs-Label setzt.
      const topicTxt=s.topic||secLabel||'Daten';
      const badge=(secLabel&&secLabel!==topicTxt)?` <span class="sug-stamm-badge">${esc(secLabel)}</span>`:'';
      fields=`<div class="sug-stamm"><div class="sug-stamm-topic"><strong>${esc(topicTxt)}</strong>${badge}</div><div class="sug-mod-toolbar">${secSel} ${modeSel}</div>${picker}${body}${reasonInp}</div>`;
    }
  }
  else if(s.kind==='schuld'){
    // Schuldenregulierung: Neu / Ändern / Löschen. Bei Ändern/Löschen Auswahl aus dem geöffneten Fall.
    const modeSel=`<select class="sug-sm" ${dis} title="Aktion" onchange="window.__inboxSugRefMode('${doc.id}',${i},this.value)"><option value="neu" ${s.mode==='neu'?'selected':''}>Neu</option><option value="aenderung" ${s.mode==='aenderung'?'selected':''}>Ändern</option><option value="loeschen" ${s.mode==='loeschen'?'selected':''}>Löschen</option></select>`;
    let picker='';
    if(s.mode==='aenderung'||s.mode==='loeschen'){
      const list=inboxRefList(doc,s);
      if(list==='loading')picker=`<div class="sug-hint">Schulden des Zielfalls „${esc(doc.caseLabel||'')}“ werden geladen …</div>`;
      else if(list===null)picker=inboxCanCrossCase(doc)?`<div class="sug-hint">Schulden des Zielfalls konnten nicht geladen werden.</div>`:`<div class="sug-hint">Zum Ändern/Löschen bitte den betroffenen Fall öffnen (bei zugeordnetem Fall werden die Schulden automatisch geladen).</div>`;
      else if(!list.length)picker=`<div class="sug-hint">Keine Schulden im Fall${doc.caseLabel?` „${esc(doc.caseLabel)}“`:' (geöffneter Fall)'}.</div>`;
      else picker=`<div class="sug-stamm-field"><span class="sug-stamm-flabel">Schuld</span><select class="sug-stamm-new" ${dis} onchange="window.__inboxSugRefPick('${doc.id}',${i},this.value)"><option value="">– Schuld wählen –</option>${list.map(d=>`<option value="${escAttr(d.id)}" ${s.matchId===d.id?'selected':''}>${esc(d.label)}</option>`).join('')}</select></div>`;
    }
    let form='';
    if(s.mode!=='loeschen'){
      const sf=(key,ph,cls,type)=>`<input type="${type||'text'}"${type==='number'?' step="0.01"':''} class="${cls||'sug-mid'}" value="${escAttr(s[key]||'')}" placeholder="${escAttr(ph)}" ${dis} onchange="window.__inboxSugField('${doc.id}',${i},'${key}',this.value)">`;
      const statusSel=`<select class="sug-sm" ${dis} title="Status" onchange="window.__inboxSugField('${doc.id}',${i},'status',this.value)">${[['offen','Offen'],['ratenzahlung','In Ratenzahlung'],['pausiert','Pausiert'],['erledigt','Erledigt']].map(o=>`<option value="${o[0]}" ${s.status===o[0]?'selected':''}>${o[1]}</option>`).join('')}</select>`;
      const ivSel=`<select class="sug-sm" ${dis} title="Ratenintervall" onchange="window.__inboxSugField('${doc.id}',${i},'ratenintervall',this.value)">${['täglich','wöchentlich','14-tägig','monatlich','vierteljährlich','halbjährlich','jährlich'].map(o=>`<option value="${o}" ${s.ratenintervall===o?'selected':''}>${o}</option>`).join('')}</select>`;
      const srCat=`<input type="text" data-combo="vaDebtCats" autocomplete="off" class="sug-mid" value="${escAttr(s.kategorie||'')}" placeholder="Kategorie (Vermögensverz.)" ${dis} onchange="window.__inboxSugField('${doc.id}',${i},'kategorie',this.value)">`;
      form=`<div class="sug-contact-grid">${sf('glaeubiger','Inkasso / Gläubiger','sug-wide')}${srCat}${sf('aktenzeichen','Aktenzeichen')}${sf('forderungsbeginn','Forderungsbeginn','sug-mid','date')}${sf('hauptforderung','Hauptforderung (€)','sug-sm','number')}${sf('mahnkosten','Mahnkosten (€)','sug-sm','number')}${sf('bearbeitungskosten','Bearb.-Kosten (€)','sug-sm','number')}${sf('prozesskosten','Prozesskosten (€)','sug-sm','number')}${sf('ratenhoehe','Ratenhöhe (€)','sug-sm','number')}${ivSel}${statusSel}${sf('verwendungszweck','Verwendungszweck','sug-wide')}${sf('iban','IBAN Gläubiger','sug-mid')}${sf('bic','BIC','sug-sm')}${sf('kontoinhaber','Kontoinhaber')}</div>`;
    }
    fields=`<div class="sug-stamm"><div class="sug-stamm-topic"><strong>Schuldenregulierung</strong> <span class="sug-stamm-badge">${s.mode==='neu'?'Neue Schuld':s.mode==='loeschen'?'Schuld löschen':'Schuld ändern'}</span></div><div class="sug-mod-toolbar">${modeSel}</div>${picker}${form}<input type="text" class="sug-wide sug-stamm-reason-inp" value="${escAttr(s.reason||'')}" placeholder="Begründung / Stichpunkte" ${dis} onchange="window.__inboxSugField('${doc.id}',${i},'reason',this.value)"></div>`;
  }
  else if(s.kind==='frist'){
    // Frist: Neu / Ändern / Löschen (Kalender + Aufgabe werden bei der Übernahme mit erzeugt).
    const modeSel=`<select class="sug-sm" ${dis} title="Aktion" onchange="window.__inboxSugRefMode('${doc.id}',${i},this.value)"><option value="neu" ${s.mode==='neu'?'selected':''}>Neu</option><option value="aenderung" ${s.mode==='aenderung'?'selected':''}>Ändern</option><option value="loeschen" ${s.mode==='loeschen'?'selected':''}>Löschen</option></select>`;
    let picker='';
    if(s.mode==='aenderung'||s.mode==='loeschen'){
      const list=inboxRefList(doc,s);
      if(list==='loading')picker=`<div class="sug-hint">Fristen des Zielfalls „${esc(doc.caseLabel||'')}“ werden geladen …</div>`;
      else if(list===null)picker=inboxCanCrossCase(doc)?`<div class="sug-hint">Fristen des Zielfalls konnten nicht geladen werden.</div>`:`<div class="sug-hint">Zum Ändern/Löschen bitte den betroffenen Fall öffnen (bei zugeordnetem Fall werden die Fristen automatisch geladen).</div>`;
      else if(!list.length)picker=`<div class="sug-hint">Keine (nicht aus Schuldenregulierung stammenden) Fristen im Fall${doc.caseLabel?` „${esc(doc.caseLabel)}“`:' (geöffneter Fall)'}.</div>`;
      else picker=`<div class="sug-stamm-field"><span class="sug-stamm-flabel">Frist</span><select class="sug-stamm-new" ${dis} onchange="window.__inboxSugRefPick('${doc.id}',${i},this.value)"><option value="">– Frist wählen –</option>${list.map(f=>`<option value="${escAttr(f.id)}" ${s.matchId===f.id?'selected':''}>${esc(f.label)}</option>`).join('')}</select></div>`;
    }
    let form='';
    if(s.mode!=='loeschen'){
      const ff=(key,ph,cls,type)=>`<input type="${type||'text'}"${key==='institution'?' data-combo="sd_institution" autocomplete="off"':''} class="${cls||'sug-mid'}" value="${escAttr(s[key]||'')}" placeholder="${escAttr(ph)}" ${dis} onchange="window.__inboxSugField('${doc.id}',${i},'${key}',this.value)">`;
      const catSel=`<select class="sug-mid" ${dis} title="Kategorie" onchange="window.__inboxSugField('${doc.id}',${i},'category',this.value)">${INBOX_FRIST_CATS.map(c=>`<option value="${c[0]}" ${(s.category||'sonstige')===c[0]?'selected':''}>${esc(c[1])}</option>`).join('')}</select>`;
      form=`<div class="sug-contact-grid">${ff('title','Titel der Frist','sug-wide')}${catSel}${ff('institution','Institution / Gegenüber')}${ff('baseDate','Bescheiddatum','sug-mid','date')}${ff('dueDate','Fällig am','sug-mid','date')}${ff('note','Notiz','sug-wide')}${planDokuCheck()}</div>`;
    }
    fields=`<div class="sug-stamm"><div class="sug-stamm-topic"><strong>Fristen</strong> <span class="sug-stamm-badge">${s.mode==='neu'?'Neue Frist':s.mode==='loeschen'?'Frist löschen':'Frist ändern'}</span></div><div class="sug-mod-toolbar">${modeSel}</div>${picker}${form}<input type="text" class="sug-wide sug-stamm-reason-inp" value="${escAttr(s.reason||'')}" placeholder="Begründung / Fundstelle" ${dis} onchange="window.__inboxSugField('${doc.id}',${i},'reason',this.value)"></div>`;
  }
  else if(s.kind==='genehmigung'){
    // Neu / Ändern / Löschen bestehender Genehmigungsvorgänge (nur im geöffneten Fall – AP-Modul).
    const gMode=(s.mode==='aenderung'||s.mode==='loeschen')?s.mode:'neu';
    const gf=(key,ph,cls)=>`<input type="text"${key==='art'?' data-combo="apCats" autocomplete="off"':''} class="${cls||'sug-mid'}" value="${escAttr(s[key]||'')}" placeholder="${escAttr(ph)}" ${dis} onchange="window.__inboxSugField('${doc.id}',${i},'${key}',this.value)">`;
    const STAT=[['','(Status unverändert)'],['beabsichtigt','beabsichtigt / Entwurf'],['erwogen','erwogen'],['beantragt','beantragt'],['genehmigt','genehmigt'],['abgelehnt','abgelehnt'],['erledigt','erledigt / vollzogen'],['nicht_erforderlich','nicht erforderlich']];
    const statusSel=(gMode==='aenderung')?`<select class="sug-mid" ${dis} title="Status" onchange="window.__inboxSugField('${doc.id}',${i},'status',this.value)">${STAT.map(o=>`<option value="${o[0]}" ${(s.status||'')===o[0]?'selected':''}>${esc(o[1])}</option>`).join('')}</select>`:'';
    const badge=`<span class="sug-stamm-badge">${gMode==='loeschen'?'Vorgang löschen':gMode==='aenderung'?'Vorgang ändern':'Neuer Vorgang (Entwurf)'}</span>`;
    const body=(gMode==='loeschen')?'<span class="sug-hint" style="flex:1 1 100%;margin:0">Der gewählte Genehmigungsvorgang wird beim Übernehmen gelöscht.</span>'
      :`<div class="sug-contact-grid">${gf('art','Genehmigungsart (z. B. Wohnungsauflösung)','sug-wide')}${gf('vorgang','Vorgang / Geschäft','sug-wide')}${statusSel}</div><input type="text" class="sug-wide sug-stamm-reason-inp" value="${escAttr(s.reason||'')}" placeholder="Begründung / Abwägung" ${dis} onchange="window.__inboxSugField('${doc.id}',${i},'reason',this.value)">`;
    fields=`<div class="sug-stamm"><div class="sug-stamm-topic"><strong>Genehmigung (betreuungsgerichtlich)</strong> ${badge}</div>${inboxEditBar(doc,i,s,dis)}${body}</div>`;
  }
  else if(s.kind==='gdp'){
    // Wunsch / Ziel / Bedarf / Entscheidung / Pruefung (Modul „Bedarfe & Wille").
    // Aufbau wie bei Genehmigung: Kasten mit Kopfzeile, Modusleiste und thematischen Feldzeilen.
    const mode=(s.mode==='aenderung'||s.mode==='loeschen')?s.mode:'neu';
    const types=[
      ['wish','Wunsch'],
      ['goal','Ziel'],
      ['need','Bedarf'],
      ['decision','Entscheidung'],
      ['review','Prüfung']
    ];
    const gOpt=inboxGdpOptions();
    const typeSel=`<select class="sug-mid" ${dis} title="Art des Eintrags" onchange="window.__inboxSugField('${doc.id}',${i},'entryType',this.value)">${types.map(o=>`<option value="${o[0]}" ${(s.entryType||'wish')===o[0]?'selected':''}>${esc(o[1])}</option>`).join('')}</select>`;
    // Freitextfeld, optional mit Vorschlagsliste (Combobox).
    const gf=(key,ph,cls,combo)=>`<input type="text"${combo?` data-combo="${combo}" autocomplete="off"`:''} class="${cls||'sug-mid'}" value="${escAttr(s[key]||'')}" placeholder="${escAttr(ph)}" ${dis} onchange="window.__inboxSugField('${doc.id}',${i},'${key}',this.value)">`;
    // Datum und Zahl zeigen keinen Platzhalter – diese Felder bekommen ein sichtbares Label.
    const gl=(key,label,type)=>`<label class="sug-lblfield sug-mid"><span>${esc(label)}</span><input type="${type}" value="${escAttr(s[key]||'')}" ${dis} onchange="window.__inboxSugField('${doc.id}',${i},'${key}',this.value)"></label>`;
    const badge=`<span class="sug-stamm-badge">${mode==='loeschen'?'Eintrag löschen':mode==='aenderung'?'Eintrag ändern':'Neuer Eintrag'}</span>`;
    const target=(mode==='neu')?'':`<div class="sug-contact-grid">${gf('targetTitle','Zu ändernden Eintrag auswählen oder Titel angeben','sug-wide')}</div>`;
    const body=(mode==='loeschen')
      ?`${target}<div class="sug-hint">Der ausgewählte Eintrag in „Bedarfe &amp; Wille“ wird beim Übernehmen gelöscht.</div>`
      :`${target}<div class="sug-contact-grid">${typeSel}${gf('title','Kurzer, eindeutiger Titel','sug-wide')}</div>`
       +`<div class="sug-contact-grid"><textarea class="sug-wide" style="flex:1 1 100%" rows="2" placeholder="Beschreibung / festgestellter Wille / Entscheidungsgrundlage" ${dis} onchange="window.__inboxSugField('${doc.id}',${i},'description',this.value)">${esc(s.description||'')}</textarea></div>`
       +`<div class="sug-contact-grid">${gf('area','Lebensbereich','sug-mid','gdp_area')}${gf('status','Status','sug-mid','gdp_status')}${gf('priority','Priorität','sug-mid','gdp_priority')}${gf('responsible','Verantwortlich','sug-mid')}</div>`
       +`<div class="sug-contact-grid">${gl('targetDate','Ziel- / Entscheidungsdatum','date')}${gl('reviewDate','Prüftermin / Wiedervorlage','date')}${gl('progress','Fortschritt (%)','number')}</div>`
       +`<div class="sug-contact-grid">${gf('source','Quelle / Fundstelle','sug-wide')}</div>`;
    fields=`<div class="sug-stamm"><div class="sug-stamm-topic"><strong>Bedarfe &amp; Wille</strong> ${badge}</div>${inboxEditBar(doc,i,s,dis)}${body}<input type="text" class="sug-wide sug-stamm-reason-inp" value="${escAttr(s.reason||'')}" placeholder="Begründung des Vorschlags / Fundstelle" ${dis} onchange="window.__inboxSugField('${doc.id}',${i},'reason',this.value)"></div>`;
  }
  else if(s.kind==='vorsorge'){
    // Vorsorge & persönliche Verfügungen (caseData.provisions, objekt-keyed je Verfügungsart):
    // Setzen/Aktualisieren (Status + Aktenzeichen) oder Entfernen. Fallübergreifend wie Stammdaten.
    const mode=(s.mode==='loeschen')?'loeschen':'set';
    const modeSel=`<select class="sug-sm" ${dis} title="Setzen oder Entfernen?" onchange="window.__inboxSugFieldRR('${doc.id}',${i},'mode',this.value)"><option value="set" ${mode==='set'?'selected':''}>Setzen / Aktualisieren</option><option value="loeschen" ${mode==='loeschen'?'selected':''}>Entfernen</option></select>`;
    const kindSel=`<select class="sug-wide" ${dis} title="Verfügungsart" onchange="window.__inboxSugField('${doc.id}',${i},'provKind',this.value)">${INBOX_VORSORGE_TYPES.map(t=>`<option value="${t[0]}" ${(s.provKind||'')===t[0]?'selected':''}>${esc(t[1])}</option>`).join('')}</select>`;
    let inputs='';
    if(mode!=='loeschen'){
      inputs=`<input type="text" class="sug-mid" data-combo="sd_vorsorgestatus" autocomplete="off" value="${escAttr(s.status||'')}" placeholder="Status (z. B. vorhanden)" ${dis} onchange="window.__inboxSugField('${doc.id}',${i},'status',this.value)">`
        +`<input type="text" class="sug-mid" value="${escAttr(s.fileNumber||'')}" placeholder="Aktenzeichen / Fundstelle" ${dis} onchange="window.__inboxSugField('${doc.id}',${i},'fileNumber',this.value)">`
        ;
    }
    fields=`<div class="sug-stamm"><div class="sug-stamm-topic"><strong>Vorsorge &amp; Verfügungen</strong> <span class="sug-stamm-badge">${mode==='loeschen'?'Eintrag entfernen':'Status setzen'}</span></div><div class="sug-mod-toolbar">${modeSel}</div><div class="sug-contact-grid">${kindSel}${inputs}</div><input type="text" class="sug-wide sug-stamm-reason-inp" value="${escAttr(s.reason||'')}" placeholder="Begründung / Fundstelle im Schreiben" ${dis} onchange="window.__inboxSugField('${doc.id}',${i},'reason',this.value)"></div>`;
  }
  else if(s.kind==='action'){
    // Büroweite / Fall-Lebenszyklus-Aktion: Modus-Umschalter Direkt umsetzen ⟷ Vorbereiten.
    // „Direkt umsetzen" zeigt (falls für die Aktion definiert) eine echte Eingabemaske und schreibt
    // beim Übernehmen direkt ins Zielmodul; „Vorbereiten" (bzw. Aktionen ohne Maske) öffnet das Menü.
    const def=INBOX_ACTIONS[s.actionKey]||{};
    // Vorschlag zu einer nicht mehr existierenden Aktion (z. B. altes 'case.versand', entfernt
    // 2026-07-17): Häkchen entfernen, damit ein Sammel-Übernehmen nicht an „Unbekannte Aktion."
    // hängenbleibt. Die Maske wird unten durch einen klaren Hinweis ersetzt (statt leerer „Aktion"-Box).
    const actionGone=!INBOX_ACTIONS[s.actionKey];
    if(actionGone&&s.accepted){s.accepted=false;inboxPersist(doc);}
    const mode=s.mode||def.defaultMode||'direkt';
    const hasForm=inboxActionHasForm(s.actionKey);
    const modeSel=`<select class="sug-sm" ${dis} title="Wie umsetzen?" onchange="window.__inboxSugActionMode('${doc.id}',${i},this.value)"><option value="direkt" ${mode==='direkt'?'selected':''}>Direkt umsetzen</option><option value="vorbereiten" ${mode==='vorbereiten'?'selected':''}>Vorbereiten</option></select>`;
    const rec=def.defaultMode==='vorbereiten'?'Empfohlen: Vorbereiten (Dokument vorbereiten, nicht automatisch senden).':'Empfohlen: Direkt umsetzen (bleibt intern im Büro).';
    const scopeNote=def.caseScoped?` <span class="sug-hint" style="flex:0 0 auto;margin:0">Fallbezogen${doc.caseLabel?` · Fall „${esc(doc.caseLabel)}"`:''} – bitte den richtigen Fall geöffnet haben.</span>`:'';
    let body;
    if(mode==='direkt'&&hasForm){
      const fm=s.form||{};
      const cellCtl=(spec)=>{
        const val=fm[spec.key]!=null?fm[spec.key]:'';
        // WICHTIG: NICHT sug-wide/sug-mid (die setzen flex-basis) – die Zelle ist eine Flex-SPALTE,
        // dort würde der flex-basis-Wert zur HÖHE (→ riesige Boxen). Breite steuert die Zelle selbst.
        const cls='sug-act-ctl';
        const onch=`onchange="window.__inboxSugActionField('${doc.id}',${i},'${spec.key}',this.value)"`;
        if(spec.type==='select'){
          const opts=(spec.options||[]).map(o=>`<option value="${escAttr(o[0])}" ${String(val)===String(o[0])?'selected':''}>${esc(o[1])}</option>`).join('');
          return `<select class="${cls}" ${dis} title="${escAttr(spec.label)}" ${onch}>${opts}</select>`;
        }
        if(spec.type==='vehicle'){
          const veh=Array.isArray(s._vehicles)?s._vehicles:null;
          if(!veh){if(!s._vehLoading){s._vehLoading=true;inboxLoadVehicles().then(v=>{s._vehicles=v;s._vehLoading=false;inboxRerenderKeepScroll();});}return `<select class="${cls}" disabled><option>Fahrzeuge werden geladen…</option></select>`;}
          if(!veh.length)return `<span class="sug-hint" style="margin:0">Kein Fahrzeug im Fahrtenbuch – dort zuerst anlegen.</span>`;
          const opts=`<option value="">— Fahrzeug wählen —</option>`+veh.map(v=>`<option value="${escAttr(v.id)}" ${String(val)===String(v.id)?'selected':''}>${esc(v.label)}</option>`).join('');
          return `<select class="${cls}" ${dis} title="Fahrzeug" ${onch}>${opts}</select>`;
        }
        if(spec.type==='driver'){
          const drv=Array.isArray(s._drivers)?s._drivers:null;
          if(!drv){if(!s._drvLoading){s._drvLoading=true;inboxLoadDrivers().then(d=>{s._drivers=d;s._drvLoading=false;inboxRerenderKeepScroll();});}return `<select class="${cls}" disabled><option>Fahrer werden geladen…</option></select>`;}
          const opts=`<option value="">— nicht zugeordnet —</option>`+drv.map(d=>`<option value="${escAttr(d.id)}" ${String(val)===String(d.id)?'selected':''}>${esc(d.name)}</option>`).join('');
          return `<select class="${cls}" ${dis} title="Fahrer" ${onch}>${opts}</select>`;
        }
        if(spec.type==='caseselect'){
          const labels=Array.isArray(inboxCaseLabelsCache)?inboxCaseLabelsCache:[];
          const opts=`<option value="">— (kein Fall) —</option>`+labels.map(l=>`<option value="${escAttr(l)}" ${val===l?'selected':''}>${esc(l)}</option>`).join('');
          return `<select class="${cls}" ${dis} title="${escAttr(spec.label)}" ${onch}>${opts}</select>`;
        }
        const t=spec.type==='num'?'number':spec.type==='date'?'date':'text';
        const step=spec.type==='num'?' step="0.01"':'';
        const profileCombo=(s.actionKey==='buero.profile'&&spec.key==='value')?({salutation:'sd_anrede',postalCode:'sd_plz',city:'sd_ort',country:'sd_land'})[fm.field]||'':'';
        return `<input type="${t}"${step}${profileCombo?` data-combo="${profileCombo}" autocomplete="off"`:''} class="${cls}" value="${escAttr(val)}" placeholder="${escAttr(spec.label)}" ${dis} ${onch}>`;
      };
      // spec.br = Zeilenumbruch davor (voll-breiter Nullhöhen-Spacer erzwingt Umbruch im Flex-Wrap),
      // spec.half = ~halbe Zeilenbreite (zwei Felder pro Zeile, z. B. Start links / Ziel rechts).
      const cells=(INBOX_ACTION_FIELDS[s.actionKey]||[]).map(spec=>{
        const flexv=spec.half?'1 1 45%':(spec.wide?'2 1 240px':'1 1 150px');
        const brk=spec.br?'<div style="flex:1 1 100%;height:0;margin:0"></div>':'';
        return `${brk}<label class="sug-act-cell" style="flex:${flexv}"><span>${esc(spec.label)}</span>${cellCtl(spec)}</label>`;
      }).join('');
      // „Fall archivieren" geht nur online (Server-Fallspeicher) → Warnung nur im Lokal-Modus.
      // „Neuen Fall anlegen" im Lokal-Modus öffnet stattdessen den Fallbeginn-Assistenten (vorbefüllt) –
      // kein Fehler, sondern ein Info-Hinweis (blau). Online funktioniert beides direkt.
      const localCaseNew=(s.actionKey==='case.new'&&inboxIsLocal());
      const archiveLocal=(s.actionKey==='case.archive'&&inboxIsLocal());
      const onlineHint=archiveLocal?`<div class="sug-hint" style="margin:2px 0 0">Nur im Online-Modus möglich (Fälle liegen auf dem Server) – im Lokal-Modus einen Fall über die Stammdaten-Excel/den Fallbeginn anlegen.</div>`
        :localCaseNew?`<div class="sug-hint" style="margin:2px 0 0;background:#eef6ff;border-color:#bcd7f0;color:#1c4f7a">Lokal öffnet „Übernehmen" den <strong>Fallbeginn-Assistenten</strong> – vorbefüllt mit diesen Angaben. Dort optional Unterlagen hochladen und den Fall übernehmen.</div>`
        :'';
      // Fahrtkosten: Kilometer per Kartenanbieter aus Start/Ziel bestimmen (wie im Fahrtenbuch).
      const routeIcon='<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px;margin-right:4px"><circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="6" r="2.5"/><line x1="7.8" y1="16.2" x2="16.2" y2="7.8" stroke-dasharray="2 2.6"/></svg>';
      const kmBtn=(s.actionKey==='buero.mileage')?`<div style="margin-top:5px"><button type="button" class="inbox-plan-btn" ${dis} title="Entfernung Start→Ziel über den eingestellten Kartenanbieter berechnen und in „Kilometer" eintragen" onclick="window.__inboxActionCalcKm('${doc.id}',${i})">${routeIcon}Entfernung berechnen (Start → Ziel)</button></div>`:'';
      const savedNote=localCaseNew?'':`<div style="font-size:11px;color:#1b7a3d;margin-top:2px">✓ Wird beim Übernehmen direkt gespeichert.</div>`;
      body=`<div class="sug-contact-grid sug-act-grid">${cells}</div>${kmBtn}${onlineHint}${savedNote}`;
    }else{
      // Modulöffnende Aktion (z. B. Betreuungsübersicht/Versand): expliziter Direkt-Öffnen-Button, der
      // ohne Umweg über „Übernehmen" ins Zielmenü springt (reine Navigation, markiert nichts als erledigt).
      const openLabel=(def.label||'Menü').replace(/\s+(vorbereiten|ändern|anlegen|archivieren)$/i,'').trim()||'Menü';
      const openBtn=(typeof def.open==='function')?`<div style="margin-top:6px"><button type="button" class="inbox-plan-btn" onclick="window.__inboxOpenActionModule('${doc.id}',${i})" title="Öffnet „${escAttr(openLabel)}" direkt – ohne den Vorschlag als erledigt zu markieren">→ ${esc(openLabel)} öffnen</button></div>`:'';
      body=`<div style="font-size:12px;color:#4a5b68">Beim Übernehmen wird das zuständige Menü geöffnet, um die Aktion abzuschließen.${scopeNote}</div>${openBtn}`;
    }
    fields=actionGone
      ? `<div class="sug-stamm"><div class="sug-stamm-topic"><strong>Nicht mehr verfügbare Aktion</strong> <span class="sug-stamm-badge">entfernt</span></div><div class="sug-hint" style="margin:2px 0 0">Die Aktion „${esc(String(s.actionKey||'unbekannt'))}" gibt es in dieser Version nicht mehr – dieser alte Vorschlag lässt sich nicht mehr übernehmen. Bitte über das × löschen.</div></div>`
      : `<div class="sug-stamm"><div class="sug-stamm-topic"><strong>${esc(def.label||'Aktion')}</strong> <span class="sug-stamm-badge">${def.caseScoped?'Fall':'Büro'}-Aktion</span></div><div class="sug-mod-toolbar">${modeSel}<span class="sug-ret-hint" style="font-size:11px;color:#7a8794;font-style:italic">${rec}</span></div>${body}<input type="text" class="sug-wide sug-stamm-reason-inp" value="${escAttr(s.note||'')}" placeholder="Notiz (optional)" ${dis} onchange="window.__inboxSugField('${doc.id}',${i},'note',this.value)"></div>`;
  }
  else if(s.kind==='taskareas'){
    // Aufgabenkreise: resultierende GESAMTLISTE (editierbar). Vergleich zum bisherigen Fallstand,
    // wenn der Vorschlag den geöffneten Fall betrifft: „neu"-Badge je Zeile + „Entfällt"-Hinweis.
    const cur=inboxCurrentTaskAreas(doc);
    const curNames=cur?new Set(cur.map(a=>a.name.toLowerCase())):null;
    const propNames=new Set((Array.isArray(s.areas)?s.areas:[]).map(a=>String(a.name||'').trim().toLowerCase()).filter(Boolean));
    const rows=(Array.isArray(s.areas)?s.areas:[]).map((a,ai)=>{
      const isNew=curNames&&a.name&&!curNames.has(String(a.name||'').trim().toLowerCase());
      const badge=isNew?'<span class="sug-ta-badge sug-ta-new" style="background:#e6f4ea;color:#1b7a3d;border-radius:8px;padding:1px 7px;font-size:11px">neu</span>':'';
      const rm=s.applied?'':`<button type="button" class="sug-ta-remove" title="Aufgabenkreis entfernen" style="border:none;background:none;color:#c0392b;cursor:pointer;font-size:16px;line-height:1" onclick="window.__inboxSugTaskAreaRemove('${doc.id}',${i},${ai})">×</button>`;
      return `<div class="sug-taskarea-row" style="display:flex;align-items:center;gap:8px;margin:3px 0"><input type="text" data-combo="sd_aufgabenkreis" autocomplete="off" class="sug-ta-name" value="${escAttr(a.name||'')}" placeholder="Aufgabenkreis" ${dis} style="flex:1;min-width:160px" onchange="window.__inboxSugTaskAreaField('${doc.id}',${i},${ai},this.value)"><label class="sug-ta-consent" title="Einwilligungsvorbehalt für diesen Aufgabenkreis" style="display:inline-flex;align-items:center;gap:4px;font-size:12px;white-space:nowrap"><input type="checkbox" ${a.consentReservation?'checked':''} ${dis} onchange="window.__inboxSugTaskAreaConsent('${doc.id}',${i},${ai},this.checked)"> Einwilligungsvorbehalt</label>${badge}${rm}</div>`;
    }).join('');
    const removed=cur?cur.filter(a=>!propNames.has(a.name.toLowerCase())).map(a=>a.name):[];
    const before=cur?`<div class="sug-ta-before" style="font-size:12px;color:#5a6b7b;margin:2px 0">Bisher im Fall: ${cur.length?cur.map(a=>esc(a.name)+(a.consentReservation?' (EV)':'')).join(', '):'— keine —'}</div>`:'';
    const removedLine=removed.length?`<div class="sug-ta-removed" style="font-size:12px;color:#c0392b;margin:2px 0">Entfällt: ${removed.map(esc).join(', ')}</div>`:'';
    const addBtn=s.applied?'':`<button type="button" class="sug-ta-add" style="margin-top:4px;border:1px dashed #9bb0c3;background:none;border-radius:6px;padding:3px 10px;cursor:pointer;font-size:12px" onclick="window.__inboxSugTaskAreaAdd('${doc.id}',${i})">+ Aufgabenkreis</button>`;
    fields=`<div class="sug-stamm"><div class="sug-stamm-topic"><strong>Aufgabenkreise (Betreuungsumfang)</strong> <span class="sug-stamm-badge">resultierende Gesamtliste</span>${s.reason?` <span class="sug-stamm-reason">${esc(s.reason)}</span>`:''}</div>${before}${removedLine}<div class="sug-taskarea-list">${rows}</div>${addBtn}</div>`;
  }
  else if(s.kind==='kontakt'){
    // Persönlicher Kontakt (§ 1863 BGB): Datum + Art + Notiz; Übernahme schreibt in Betreuungsverlauf UND Kontaktmonitor.
    const artInput=`<input type="text" data-combo="km_art" autocomplete="off" class="sug-mid" value="${escAttr(s.art||'')}" placeholder="Art des Kontakts" ${dis} onchange="window.__inboxSugField('${doc.id}',${i},'art',this.value)">`;
    const noteInput=`<input type="text" data-combo="km_notiz" autocomplete="off" class="sug-wide" value="${escAttr(s.note||'')}" placeholder="Notiz für den Betreuungsverlauf" ${dis} onchange="window.__inboxSugField('${doc.id}',${i},'note',this.value)">`;
    fields=`<span class="sug-hint" style="flex:1 1 100%;margin:0 0 2px">Persönlicher Kontakt (§ 1863 BGB) – wird im Betreuungsverlauf und im Kontaktmonitor erfasst.</span>${inp('date','sug-date','','date')}${artInput}${noteInput}`;
  }
  else if(s.kind==='contact'){
    // Ziel (Fall-Adressverzeichnis ⟷ büroweites Adressbuch) + Modus (Neu/Ändern/Löschen). Büroweit
    // kann seit dieser Runde ebenfalls ändern/löschen (Nutzerfrage „wieso sollte der Posteingang das
    // nicht können?"): der Server hat PUT/DELETE /api/office-contacts/:id längst, es fehlte nur die
    // Verdrahtung – und die Häkchen-/Übernehmen-Prüfung ist hier dieselbe wie bei Fall-Kontakten.
    const target=(s.target==='buero')?'buero':'fall';
    const mode=(s.mode==='aenderung'||s.mode==='loeschen')?s.mode:'neu';
    const targetSel=`<select class="sug-sm" ${dis} title="Ziel-Adressbuch" onchange="window.__inboxSugFieldRR('${doc.id}',${i},'target',this.value)"><option value="fall" ${target==='fall'?'selected':''}>Fall-Adressverzeichnis</option><option value="buero" ${target==='buero'?'selected':''}>Büroweites Adressbuch</option></select>`;
    const modeSel=`<select class="sug-sm" ${dis} title="Neu/Ändern/Löschen" onchange="window.__inboxSugFieldRR('${doc.id}',${i},'mode',this.value)"><option value="neu" ${mode==='neu'?'selected':''}>Neuer Kontakt</option><option value="aenderung" ${mode==='aenderung'?'selected':''}>Kontakt ändern</option><option value="loeschen" ${mode==='loeschen'?'selected':''}>Kontakt löschen</option></select>`;
    const f2=(key,ph,cls)=>{
      const fallKeys={role:'ab_role',salutation:'ab_salutation',title:'ab_title',institution:'sd_institution',house:'sd_hausnummer',postal:'ab_plz',city:'ab_ort'};
      const bueroKeys={role:'ba_role',salutation:'ba_salutation',title:'ba_title',institution:'ba_institution',house:'sd_hausnummer',postal:'ba_postal',city:'ba_city'};
      const comboKey=(target==='buero'?bueroKeys:fallKeys)[key]||'';
      if(comboKey)return `<input type="text" data-combo="${escAttr(comboKey)}" autocomplete="off" class="${cls||'sug-mid'}" value="${escAttr(s[key]||'')}" placeholder="${escAttr(ph)}" ${dis} onchange="window.__inboxSugField('${doc.id}',${i},'${key}',this.value)">`;
      // Sortierte Combobox (datalist) aus den Original-Adressbuchlisten bzw. dem Daten-Blatt, wo vorhanden.
      const opts=key==='category'?inboxContactCategoryOpts():key==='role'?inboxContactRoleOpts():key==='salutation'?inboxContactSalutationOpts():key==='postal'?inboxDatenSheetOpts('plz'):key==='city'?inboxDatenSheetOpts('ort'):null;
      const {la,dl}=inboxDatalistFor(doc,i,'c_'+key,opts);
      return `<input type="text"${la} class="${cls||'sug-mid'}" value="${escAttr(s[key]||'')}" placeholder="${escAttr(ph)}" ${dis} onchange="window.__inboxSugField('${doc.id}',${i},'${key}',this.value)">${dl}`;
    };
    const badge=`<span class="sug-stamm-badge">${target==='buero'?'Büroweit':(mode==='loeschen'?'Löschen':mode==='aenderung'?'Ändern':'Neu')}</span>`;
    // Ändern/Löschen: den KONKRETEN bestehenden Kontakt auswählen (Nutzerwunsch). Ohne Auswahl greift
    // weiterhin die unscharfe Namens-Heuristik – bei mehreren gleichnamigen Kontakten war das Glückssache.
    let picker='';
    if(mode==='aenderung'||mode==='loeschen'){
      if(s._contacts===undefined&&!s._cLoading)inboxPrefetchContacts(doc,i);
      if(s._cLoading||s._contacts===undefined)picker=`<select class="sug-mid" disabled><option>Kontakte werden geladen…</option></select>`;
      else if(s._contacts===null)picker=`<span class="sug-hint" style="flex:1 1 auto;margin:0">${target==='buero'?'Büroweites Adressbuch nicht verfügbar.':`Nur im geöffneten Fall möglich – bitte den Fall${doc.caseLabel?` „${esc(doc.caseLabel)}"`:''} öffnen.`}</span>`;
      else if(!s._contacts.length)picker=`<span class="sug-hint" style="flex:1 1 auto;margin:0">${target==='buero'?'Keine Kontakte im büroweiten Adressbuch.':'Keine Kontakte im Adressverzeichnis dieses Falls.'}</span>`;
      else picker=`<select class="sug-wide" ${dis} title="Welchen bestehenden Kontakt ${mode==='loeschen'?'löschen':'ändern'}?" onchange="window.__inboxSugContactPick('${doc.id}',${i},this.value)"><option value="">— Kontakt wählen —</option>${s._contacts.map(c=>`<option value="${escAttr(c.id)}" ${String(s.matchId||'')===String(c.id)?'selected':''}>${esc(c.label)}</option>`).join('')}</select>`;
    }
    // Status wie im Adressbuch (Aktiv/Beendet) – „Beendet" blendet den Kontakt dort nur aus, löscht ihn nicht.
    const stCur=inboxContactStatus(s);
    const statusSel=`<select class="sug-sm" ${dis} title="Status des Kontakts (Beendet = im Adressbuch ausgeblendet, nicht gelöscht)" onchange="window.__inboxSugField('${doc.id}',${i},'status',this.value)"><option value="Aktiv" ${stCur==='Aktiv'?'selected':''}>Aktiv</option><option value="Beendet" ${stCur==='Beendet'?'selected':''}>Beendet</option></select>`;
    const hint=(target==='fall'&&mode==='loeschen')?'<div class="sug-hint" style="flex:1 1 100%;margin:2px 0">Ohne Auswahl oben wird der Kontakt über Name/Institution gesucht – bei mehreren gleichnamigen bitte gezielt auswählen.</div>':'';
    fields=`<div class="sug-stamm"><div class="sug-stamm-topic"><strong>Adressverzeichnis</strong> ${badge}${s.reason?` <span class="sug-stamm-reason">${esc(s.reason)}</span>`:''}</div><div class="sug-mod-toolbar">${targetSel}${modeSel}${picker}</div>`+
      `<div class="sug-contact-grid">${f2('category','Kategorie')}${f2('role','Rolle')}${statusSel}${f2('salutation','Anrede','sug-sm')}${f2('firstName','Vorname')}${f2('lastName','Nachname')}${f2('institution','Institution','sug-wide')}${f2('street','Straße')}${f2('house','Nr.','sug-sm')}${f2('postal','PLZ','sug-sm')}${f2('city','Ort')}${f2('phone','Telefon')}${f2('mobile','Mobil')}${f2('email','E-Mail','sug-wide')}${f2('fax','Fax')}${f2('fileNumber','Aktenzeichen')}${hint}</div></div>`;
  }
  else{
    // Dokumentart als Auswahlliste aus den Dokumentarten der App (REPORTS-Titel); Standard Freidokument.
    const cur=String(s.docType||'').trim()||'Freidokument';
    const typeSel=`<select class="sug-mid" ${dis} title="Dokumentart" onchange="window.__inboxSugField('${doc.id}',${i},'docType',this.value)">${inboxDocTypes().map(t=>`<option value="${escAttr(t)}" ${cur===t?'selected':''}>${esc(t)}</option>`).join('')}</select>`;
    // Direkt ins Dokument springen (Nutzerwunsch) – unabhängig vom Übernehmen, reine Navigation.
    const toDocBtn=`<button type="button" class="inbox-plan-btn" style="flex:0 0 auto" title="Öffnet „${escAttr(cur)}" im Dokumentenmenü des geöffneten Falls" onclick="window.__inboxDocToMenu('${doc.id}',${i})">→ Zum Dokument</button>`;
    fields=`${typeSel}${inp('title','sug-mid','Bezeichnung des Schreibens')}${inp('reason','sug-wide','Begründung / Stichpunkte')}${toDocBtn}`;
  }
  // Loeschen-x nur fuer noch nicht uebernommene Zeilen (uebernommene sind Historie); Zeilen-ID
  // fuer den Fokus nach "+ Hinzufuegen" (siehe __inboxSugAdd).
  const del=s.applied?'':`<button type="button" class="sug-del" title="Vorschlag löschen" onclick="window.__inboxSugDelete('${doc.id}',${i})">×</button>`;
  // Einzel-Ausführen: kleiner viereckiger Button (▷) neben Haken/× – übernimmt NUR diesen einen Vorschlag
  // sofort (unabhängig vom Häkchen). Bei übernommenen Zeilen ausgeblendet.
  const run=s.applied?'':`<button type="button" class="sug-run" title="Nur diesen Vorschlag jetzt übernehmen" onclick="window.__inboxApplyOne('${doc.id}',${i})">▷</button>`;
  // Haken (Übernehmen) + Löschen-x rechtsbündig (Nutzerwunsch) in einer eigenen Aktions-Spalte.
  // Vorschläge mit eigenem Kasten (.sug-stamm) tragen Haken+X rechts oben IM Kasten (CSS sug-row-boxed);
  // kastenlose Zeilen (Termin/Aufgabe – Kopf ist die volle Modus-Leiste) behalten die Buttons darüber.
  const boxed=/\bsug-stamm\b/.test(fields);
  return `<div class="inbox-sug-row${s.applied?' applied':''}${boxed?' sug-row-boxed':''}" id="inboxSug-${doc.id}-${i}"><div class="sug-rowmain">${fields}</div><div class="sug-rowact">${s.applied?'<span class="sug-applied-mark">✓ übernommen</span>':''}${run}${cb}${del}</div></div>`;
}
// Aufbewahrungs-Empfehlung als farbige Badge-Zeile (Nutzerwunsch): getrennt nach Papier-Original
// (streng - nur gesetzlich relevante Originale) und digitaler Ablage (großzügiger).
// Aufbewahrungs-Empfehlung (Nutzerwunsch): IMMER sichtbar – neutral („offen"), solange keine Analyse
// stattfand, und jederzeit von Hand über zwei Auswahlfelder (Papier-Original / digitale Ablage)
// änderbar. Nach einer KI-Analyse sind die erkannten Werte vorbelegt.
function inboxRetentionHTML(doc){
  const r=doc.retention||{};
  const paper=r.paper||'',digital=r.digital||'';
  const neutral=(!paper&&!digital);
  const analyzed=doc.status==='analysiert'||doc.status==='verarbeitet';
  const psel=`<select class="inbox-ret-sel" title="Papier-Original – für die Betreuungsakte physisch aufbewahren?" onchange="window.__inboxRetentionField('${doc.id}','paper',this.value)"><option value="" ${paper===''?'selected':''}>Papier: (offen)</option><option value="erforderlich" ${paper==='erforderlich'?'selected':''}>Papier-Original aufbewahren</option><option value="nicht_erforderlich" ${paper==='nicht_erforderlich'?'selected':''}>Kein Papier-Original nötig</option></select>`;
  const dsel=`<select class="inbox-ret-sel" title="Digitale Ablage – Scan/PDF in der Fallablage aufbewahren?" onchange="window.__inboxRetentionField('${doc.id}','digital',this.value)"><option value="" ${digital===''?'selected':''}>Digital: (offen)</option><option value="aufbewahren" ${digital==='aufbewahren'?'selected':''}>Digital aufbewahren</option><option value="nicht_noetig" ${digital==='nicht_noetig'?'selected':''}>Digital nicht nötig</option></select>`;
  const reason=r.reason?`<span class="inbox-ret-reason">${esc(r.reason)}</span>`:'';
  const hint=(neutral&&!analyzed)?'<span class="inbox-ret-hint">noch nicht bewertet – per KI-Analyse oder von Hand setzen</span>':'';
  const icon=`<svg class="inbox-ret-ic" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="4" rx="1"></rect><path d="M5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8"></path><line x1="10" y1="12" x2="14" y2="12"></line></svg>`;
  return `<div class="inbox-retention${neutral?' neutral':''}" title="Aufbewahrung für die Betreuungsakte – von der KI empfohlen oder von Hand einstellbar"><span class="inbox-ret-lbl">${icon} Aufbewahrung:</span>${psel}${dsel}${reason}${hint}</div>`;
}
// Widerspruchs-/Antragsfrist (Nutzerwunsch): 1 Monat ab Bescheiddatum ist die typische
// Widerspruchsfrist. Monatsüberlauf (z. B. 31.01. + 1 Monat) fällt auf den letzten Tag des Zielmonats.
function inboxAddOneMonth(iso){
  const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(iso||'');if(!m)return '';
  const day=Number(m[3]);
  const d=new Date(Number(m[1]),Number(m[2])-1,day);
  d.setMonth(d.getMonth()+1);
  if(d.getDate()!==day)d.setDate(0);
  const p=n=>String(n).padStart(2,'0');
  return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`;
}
// Dringlichkeit einer offenen Frist relativ zu heute (überfällig/heute/≤7 Tage/sonst). Erledigte
// bzw. mit eingelegtem Widerspruch abgeschlossene Fristen sind neutral (grün).
function inboxFristUrgency(fr){
  if(!fr)return {level:'none',days:null,badge:''};
  if(fr.status==='erledigt')return {level:'done',days:null,badge:'<span class="inbox-frist-badge fb-done">erledigt</span>'};
  if(fr.status==='widerspruch_eingelegt')return {level:'done',days:null,badge:'<span class="inbox-frist-badge fb-done">Widerspruch eingelegt</span>'};
  const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(fr.dueDate||'');
  if(!m)return {level:'nodate',days:null,badge:'<span class="inbox-frist-badge fb-open">Frist offen (kein Datum)</span>'};
  const today=new Date();today.setHours(0,0,0,0);
  const due=new Date(Number(m[1]),Number(m[2])-1,Number(m[3]));
  const days=Math.round((due-today)/86400000);
  if(days<0)return {level:'over',days,badge:`<span class="inbox-frist-badge fb-over">überfällig seit ${-days} Tag(en)!</span>`};
  if(days===0)return {level:'soon',days,badge:'<span class="inbox-frist-badge fb-soon">heute fällig!</span>'};
  if(days<=7)return {level:'soon',days,badge:`<span class="inbox-frist-badge fb-soon">in ${days} Tag(en) fällig</span>`};
  return {level:'ok',days,badge:`<span class="inbox-frist-badge fb-ok">in ${days} Tagen fällig</span>`};
}
// Frist-Zeile in der Dokumentkarte: Art-Auswahl (Keine/Widerspruch/Antrag/Sonstige); bei gesetzter
// Frist zusätzlich Bescheiddatum, Fällig-am (+1-Monat-Knopf), Status und Dringlichkeits-Badge.
function inboxFristHTML(doc){
  const f=doc.frist&&doc.frist.type?doc.frist:null;
  const t=f?f.type:'';
  const opt=(v,l)=>`<option value="${v}" ${t===v?'selected':''}>${l}</option>`;
  const sel=`<select class="inbox-frist-type" title="Fristart" onchange="window.__inboxFristType('${doc.id}',this.value)">${opt('','Keine Frist')}${opt('widerspruch','Widerspruchsfrist (1 Monat)')}${opt('antrag','Antragsfrist')}${opt('sonstige','Sonstige Frist')}</select>`;
  let detail='';
  if(f){
    const u=inboxFristUrgency(f);
    detail=`<label class="inbox-frist-fld">Bescheiddatum <input type="date" value="${escAttr(f.baseDate||'')}" onchange="window.__inboxFristField('${doc.id}','baseDate',this.value)"></label>`+
      `<label class="inbox-frist-fld">Fällig am <input type="date" value="${escAttr(f.dueDate||'')}" onchange="window.__inboxFristField('${doc.id}','dueDate',this.value)"></label>`+
      `<button type="button" class="btn light inbox-frist-calc" title="Fällig = Bescheiddatum + 1 Monat" onclick="window.__inboxFristRecalc('${doc.id}')">+1 Monat</button>`+
      `<select class="inbox-frist-status" title="Bearbeitungsstatus" onchange="window.__inboxFristField('${doc.id}','status',this.value)"><option value="offen" ${f.status==='offen'?'selected':''}>offen</option><option value="widerspruch_eingelegt" ${f.status==='widerspruch_eingelegt'?'selected':''}>Widerspruch eingelegt</option><option value="erledigt" ${f.status==='erledigt'?'selected':''}>erledigt</option></select>`+
      `<button type="button" class="btn light inbox-frist-calc" title="Diese Frist in das Fristenmenü (aktuell geöffneter Fall) übernehmen – wird dort rot in Kalender und Aufgaben eingetragen" onclick="window.__inboxFristToMenu('${doc.id}')">→ Fristenmenü</button>`+
      u.badge;
  }
  const lvl=f?inboxFristUrgency(f).level:'none';
  return `<div class="inbox-frist inbox-frist-${lvl}"><span class="inbox-frist-lbl">⏱ Frist:</span>${sel}${detail}</div>`;
}
// Genehmigungshinweis (Nutzerwunsch): erkennt die KI ein genehmigungspflichtiges Geschäft, wird es
// hier angezeigt und kann mit „→ Genehmigungen" als Vorgang (Status „beabsichtigt / Entwurf")
// in das Genehmigungen-Menü des aktuell geöffneten Falls übernommen werden.
function inboxGenehmigungHTML(doc){
  const g=doc.genehmigung&&doc.genehmigung.pflichtig?doc.genehmigung:null;
  if(!g)return '';
  const lvl=g.pflichtig==='ja'?'soon':'ok';
  const badge=g.pflichtig==='ja'?'<span class="inbox-frist-badge fb-soon">genehmigungspflichtig</span>':'<span class="inbox-frist-badge fb-open">evtl. genehmigungspflichtig</span>';
  const label=esc(g.art||g.vorgang||'genehmigungspflichtiges Geschäft');
  const taken=g.status==='uebernommen';
  return `<div class="inbox-frist inbox-frist-${lvl}"><span class="inbox-frist-lbl">⚖ Genehmigung:</span>`+
    `<span style="font-size:12px;color:#33455a;flex:1;min-width:120px">${label}</span>${badge}`+
    (taken?'<span class="inbox-frist-badge fb-done">übernommen</span>':`<button type="button" class="btn light inbox-frist-calc" title="Als Genehmigungsvorgang (Status „beabsichtigt / Entwurf“) in das Menü Genehmigungen des aktuell geöffneten Falls übernehmen" onclick="window.__inboxGenehmigungToMenu('${doc.id}')">→ Genehmigungen</button>`)+
  `</div>`;
}
function inboxDocCaseBadge(doc){
  return doc.caseLabel?`<span class="inbox-doc-case" title="Zugeordneter Fall">${esc(doc.caseLabel)}</span>`:`<span class="inbox-doc-case inbox-doc-nocase" title="Diesem Dokument ist noch kein Fall zugeordnet">Kein Fall</span>`;
}
function inboxCardHTML(doc){
  const statusCls=doc.status==='verarbeitet'?'verarbeitet':doc.status==='analysiert'?'analysiert':doc.status==='ocr'?'ocr':'neu';
  const statusLabel={neu:'Neu',ocr:'Text erkannt',analysiert:'Analysiert',verarbeitet:'Verarbeitet'}[statusCls];
  const fileMissing=inboxIsLocal()&&!inboxLocalFiles[doc.id];
  const groups=[['stammdaten','Stammdaten, Finanzen & Gesundheit (Datenänderungen)'],['vorsorge','Vorsorge & Verfügungen'],['taskareas','Aufgabenkreise (Betreuungsumfang)'],['gdp','Bedarfe &amp; Wille (Wünsche, Ziele, Bedarfe, Maßnahmen, Entscheidungen, Überprüfungen)'],['schuld','Schuldenregulierung'],['frist','Fristen'],['genehmigung','Genehmigungen'],['contact','Adressverzeichnis / Kontakt'],['event','Terminvorschläge'],['todo','Aufgaben'],['followup','Wiedervorlagen'],['doku','Dokumentation (Betreuungsverlauf)'],['kontakt','Persönliche Kontakte (§ 1863 BGB)'],['doc','Zu erstellende Dokumente'],['action','Fälle & Büro (Aktionen)']]
    .map(([kind,title])=>{
      const rows=(doc.suggestions||[]).map((s,i)=>s.kind===kind?inboxSugRowHTML(doc,s,i):'').join('');
      return rows?`<div class="inbox-sug-group"><h5>${title}</h5>${rows}</div>`:'';
    }).join('');
  const caseOpts=inboxCasesCache.map(c=>{const same=inboxCasesCache.filter(x=>x.label===c.label).length;const selected=doc.caseId?String(doc.caseId)===c.id:(!same||same===1)&&doc.caseLabel===c.label;return '<option value="'+escAttr(c.id)+'" '+(selected?'selected':'')+'>'+esc(inboxCaseDisplay(c))+'</option>';}).join('');
  const collapsed=inboxCollapsed.has(doc.id);
  // Noch offene (angehakte, nicht übernommene) Vorschläge – Zähler + Aktiv-Zustand des Übernehmen-Buttons
  // in der Kopfzeilen-Aktionsleiste (Nutzerwunsch: dort statt am Kartenende).
  const pendingSug=(doc.suggestions||[]).filter(s=>s&&s.accepted&&!s.applied).length;
  const chev=`<button type="button" class="inbox-doc-collapse" title="${collapsed?'Aufklappen':'Zuklappen'}" aria-expanded="${collapsed?'false':'true'}" onclick="window.__inboxToggleCollapse('${doc.id}')"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg></button>`;
  return `<div data-inbox-status="${escAttr(doc.status||'neu')}" class="inbox-doc-card${collapsed?' collapsed':''}">
    <div class="inbox-doc-head">
      ${chev}
      <span class="inbox-status inbox-status-${statusCls}">${statusLabel}</span>
      ${inboxDocCaseBadge(doc)}
      <span class="inbox-doc-name-col"><span class="inbox-name" id="inboxName-${doc.id}">${esc(inboxRenamedName(doc))}</span><br><span class="inbox-orig">Original: ${esc(doc.fileName||'')}${doc.size?` · ${Math.ceil(doc.size/1024)} KB`:''}</span></span>
      <span class="inbox-doc-actions">
        <button type="button" class="btn light" title="Als Kopie in einen Ordner des Dokumentenspeichers einsortieren - das Original bleibt im Posteingang" onclick="__inboxDocInOrdner('${doc.id}')">In Ordner …</button>
        <button type="button" class="btn light" id="inboxOcrBtn-${doc.id}" ${(fileMissing&&!doc.ocrText)?'disabled':''} title="${doc.ocrText?'Texterkennung erneut ausführen':'Texterkennung (OCR)'} – nur lokal, keine KI, kein Datenversand. Bei Word/Excel/Text wird der Text direkt gelesen." onclick="window.__inboxOcr('${doc.id}')">${doc.ocrText?'OCR erneut':'OCR'}</button>
        <span class="inbox-ai-cell">
          <button type="button" class="btn" id="inboxAnalyzeBtn-${doc.id}" ${(fileMissing&&!doc.ocrText)?'disabled':''} title="KI-Analyse – Weg wählen: Direktverbindung (API) oder JSON-Auftrag für einen externen Chatbot" onclick="window.__inboxAiMenu('${doc.id}')">KI ▾</button>
          ${inboxAiMenuOpen.has(doc.id)?`<span class="inbox-ai-drop">
            <button type="button" class="btn" title="Analyse über die konfigurierte KI-Direktverbindung (füllt Absender, Zusammenfassung und Vorschläge)" onclick="window.__inboxAnalyze('${doc.id}')">KI (Direkt)</button>
            <div class="inbox-ai-drop-sep">KI (JSON) – ohne API, über einen externen Chatbot</div>
            <button type="button" class="btn light" title="Auftrags-JSON mit fertigem Prompt, Antwort-Schema und dem erkannten Text herunterladen" onclick="window.__inboxAiJsonExport('${doc.id}')">Auftrag ↓</button>
            <button type="button" class="btn light" id="inboxCopyPromptBtn-${doc.id}" title="Denselben Auftrag als TEXT in die Zwischenablage – direkt in ein Chatfenster einfügen; die JSON-Antwort dann über „Ergebnis ↑" einlesen" onclick="window.__inboxAiCopyPrompt('${doc.id}')">Prompt kopieren ⧉</button>
            <label class="btn light" style="cursor:pointer" title="Antwort-JSON des Chatbots einlesen und als Vorschläge übernehmen">Ergebnis ↑<input type="file" accept="application/json,.json" style="display:none" onchange="window.__inboxAiJsonImport(this,'${doc.id}')"></label>
          </span>`:''}
        </span>
        <button type="button" class="btn light" ${fileMissing?'disabled':''} title="Datei nach dem Büro-Muster umbenannt herunterladen (YYMMDD Nachname Vorname Absender Kurzbeschreibung)" onclick="window.__inboxDownload('${doc.id}')">Herunterladen</button>
        <button type="button" class="btn inbox-apply-btn" ${pendingSug?'':'disabled'} title="Übernimmt alle angehakten Vorschläge dieses Dokuments. Einzelne Vorschläge lassen sich mit dem ▷-Button in der jeweiligen Zeile sofort übernehmen." onclick="window.__inboxApplySelected('${doc.id}')">Übernehmen${pendingSug?` (${pendingSug})`:''}</button>
        <button type="button" class="btn danger inbox-del-btn" title="Dokument aus dem Posteingang löschen" onclick="window.__inboxDelete('${doc.id}')">Löschen</button>
      </span>
    </div>
    <div class="inbox-doc-body">
    ${fileMissing?'<div class="inbox-file-missing">Die Datei selbst ist nach dem Neuladen nicht mehr in dieser Sitzung verfügbar (im Lokal-Modus werden nur Metadaten und Analyse-Ergebnisse gespeichert). OCR-Text/Zusammenfassung/Vorschläge bleiben nutzbar.</div>':''}
    <div class="inbox-fields">
      <div class="review-field"><label>Fall (für Zuordnung + Dateiname)</label><select onchange="window.__inboxCasePick('${doc.id}',this.value)"><option value="">Kein Fall zugeordnet</option>${caseOpts}</select></div>
      <div class="review-field"><label>Absender</label><input value="${escAttr(doc.sender||'')}" onchange="window.__inboxField('${doc.id}','sender',this.value)"></div>
      <div class="review-field"><label>Kurzbeschreibung (max. 3 Worte)</label><input value="${escAttr(doc.shortDesc||'')}" onchange="window.__inboxField('${doc.id}','shortDesc',this.value)"></div>
      <div class="review-field"><label>Datum des Schreibens</label><input type="date" value="${escAttr(doc.receivedDate||'')}" onchange="window.__inboxField('${doc.id}','receivedDate',this.value)"></div>
    </div>
    ${doc.summary?`<div class="inbox-summary"><strong>Zusammenfassung:</strong> ${esc(doc.summary)}</div>`:''}
    ${inboxZielHTML(doc)}
    ${inboxRetentionHTML(doc)}
    ${inboxFristHTML(doc)}
    ${inboxGenehmigungHTML(doc)}
    ${groups}
    ${inboxPlanBarHTML(doc)}
    <div class="review-field" style="margin-top:10px"><label>KI-Notizen zu diesem Dokument</label><textarea class="inbox-notes" rows="1" oninput="window.__inboxGrowNotes(this)" onchange="window.__inboxNotes('${doc.id}',this.value)">${esc(doc.aiNotes||'')}</textarea></div>
    ${doc.ocrText?`<details class="inbox-ocr"><summary>OCR-Text anzeigen</summary><pre>${esc(doc.ocrText)}</pre></details>`:''}
    </div>
  </div>`;
}
window.__inboxDocsGet=async function(){try{await inboxLoad()}catch(_e){}return Array.isArray(inboxDocs)?inboxDocs.slice():[];}; /* Dashboard-Detailliste */
async function renderInboxModal(skipLoad){
  // skipLoad=true: reines Neu-Rendern aus dem aktuellen In-Memory-Stand OHNE Server-Neuabruf. Wichtig,
  // weil inboxLoad() online die inboxDocs neu vom Server holt und dabei ALLE Laufzeitfelder (_modEntries
  // u. a.) verwirft – ein aus dem Render angestoßener Prefetch würde sonst endlos neu rendern (Modal
  // ließ sich weder scrollen noch schließen). inboxRerenderKeepScroll nutzt daher skipLoad=true.
  if(!skipLoad){await inboxLoad();inboxCaseLabelsCache=await inboxCaseLabels();}
  document.getElementById('modalTitle').textContent='Posteingang';
  document.getElementById('modalBody').innerHTML=`<div class="inbox-view">
    <div class="inbox-toolbar">
      <label class="btn" style="cursor:pointer" title="PDF und Bilder (mit OCR) sowie Word, Excel, LibreOffice/ODF, PowerPoint, CSV, Text, RTF und E-Mails (.eml) – bei diesen wird der Text direkt gelesen. Alte Binärformate (.doc/.xls/.ppt) und .msg lassen sich ablegen, liefern aber keinen Textauszug.">+ Post hochladen (PDF, Bild, Word, Excel …)<input type="file" multiple accept="${INBOX_ACCEPT}" style="display:none" onchange="window.__inboxUpload(this)"></label>
      <button type="button" class="btn light" id="inboxBulkOcrBtn" ${inboxDocs.length?'':'disabled'} title="Lokale Texterkennung für alle Dokumente ohne erkannten Text - keine KI, kein Datenversand" onclick="window.__inboxOcrAll()">Texterkennung für alle (OCR)</button>
      <span class="inbox-ai-cell">
        <button type="button" class="btn light" id="inboxBulkAnalyzeBtn" ${inboxDocs.length?'':'disabled'} title="KI für alle Dokumente – Weg wählen: Direktverbindung (API) oder JSON-Auftrag für einen externen Chatbot" onclick="window.__inboxAiBulkMenu()">KI für alle ▾</button>
        ${inboxAiBulkMenuOpen?`<span class="inbox-ai-drop">
          <button type="button" class="btn" title="KI-Direktverbindung für alle noch nicht analysierten Dokumente (führt bei Bedarf zuerst die Texterkennung aus)" onclick="window.__inboxAnalyzeAll()">KI (Direkt) – alle</button>
          <div class="inbox-ai-drop-sep">KI (JSON) – ohne API, über einen externen Chatbot</div>
          <button type="button" class="btn light" title="Auftrags-JSON für ALLE Dokumente herunterladen (fertiger Prompt, Antwort-Schema und die erkannten Texte)" onclick="window.__inboxAiJsonExportAll()">Auftrag für alle ↓</button>
          <button type="button" class="btn light" id="inboxBulkCopyPromptBtn" title="Denselben Auftrag für ALLE Dokumente als TEXT in die Zwischenablage – in ein Chatfenster einfügen; die JSON-Antwort dann über „Ergebnis einlesen ↑" übernehmen" onclick="window.__inboxAiCopyPromptAll()">Prompt kopieren ⧉</button>
          <label class="btn light" style="cursor:pointer" title="Antwort-JSON eines externen Chatbots einlesen – die Ergebnisse werden über die Dokument-ID zugeordnet">Ergebnis einlesen ↑<input type="file" accept="application/json,.json" style="display:none" onchange="window.__inboxAiJsonImport(this,'')"></label>
        </span>`:''}
      </span>
      <button type="button" class="btn light" ${inboxDocs.length?'':'disabled'} onclick="window.__inboxDownloadAllZip()">Alle umbenannt herunterladen (ZIP)</button>
      <button type="button" class="btn danger" ${inboxDocs.length?'':'disabled'} onclick="window.__inboxClearAll()">${inboxDateAll?'Posteingang leeren':'Tag leeren'}</button>
      <div class="inbox-daybar">${inboxDateSwitcherHTML()}${inboxCaseFilterHTML()}</div>
    </div>
    <div class="inbox-hint">Nach dem Hochladen „Analysieren“ klicken: OCR liest den Scan, die KI erstellt Zusammenfassung, Fall-Zuordnung, Aufbewahrungs-Empfehlung und Vorschläge für Termine, Aufgaben, Wiedervorlagen und Dokumentation - alles vor der Übernahme anpassbar. Der Posteingang ist tageweise gefiltert; über das Datum kann gezielt ein bestimmter Posteingang geöffnet werden. Jedes Dokument trägt seine eigene Fall-Zuordnung und wird bei der Übernahme in genau diesen Fall geschrieben (auch bei gemischten Fällen); über den <strong>Fall-Filter</strong> oben rechts lässt sich die Liste auf einen Fall eingrenzen. Dateiname-Muster: <strong>YYMMDD Nachname Vorname Absender Kurzbeschreibung</strong>.${inboxIsLocal()?' Im Lokal-Modus werden nur Metadaten/Ergebnisse gespeichert - die umbenannte Datei bitte herunterladen und in der eigenen Fallablage ablegen; die Übernahme in die Falldokumentation gilt dem gerade geöffneten Fall.':''}</div>
    ${inboxVisibleDocs().length>1?`<div class="inbox-collapse-controls"><button type="button" onclick="window.__inboxCollapseAll(false)">Alle aufklappen</button><span class="sep">·</span><button type="button" onclick="window.__inboxCollapseAll(true)">Alle zuklappen</button></div>`:''}
    <div id="inboxList" class="modal-scroll">${inboxDocs.length?(inboxVisibleDocs().length?inboxVisibleDocs().map(inboxCardHTML).join(''):`<div class="calmini-agenda-empty">Kein Dokument für ${inboxDateAll?'die aktuelle Auswahl':'den '+inboxDateFilter}${inboxCaseFilter==='__all'?'':' und den gewählten Fall-Filter'}.</div>`):'<div class="calmini-agenda-empty">Noch keine Dokumente im Posteingang.</div>'}</div>
  </div>`;
  document.getElementById('modal').classList.remove('hidden');
  document.querySelectorAll('.inbox-notes').forEach(ta=>{if(ta.value)window.__inboxGrowNotes(ta)});
}
window.openInboxModal=function(){renderInboxModal()};

/* --- Sidebar-Eintrag (Buero-Gruppe, gleiches Muster wie Fahrtkostennachweis) --- */
function inboxTriggerHTML(){
  return `<button type="button" class="service-accounts-btn no-print" data-inbox-menu onclick="window.openInboxModal()"><span style="display:flex;align-items:center;gap:9px"><span class="nav-icon-svg"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 16 12 14 15 10 15 8 12 2 12"></polyline><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"></path></svg></span><span>Posteingang</span></span> <span class="ai-status-indicator" data-inbox-count title="Unbearbeitete Posteingänge">•</span></button>`;
}
function installInboxMenu(){
  document.querySelectorAll('.sidebar-bottom').forEach(box=>{
    if(box.querySelector('[data-inbox-menu]'))return;
    box.insertAdjacentHTML('beforeend',inboxTriggerHTML());
  });
}
window.addEventListener('appLoginReady',(e)=>{
  // Online: gleiche Sichtbarkeitsregel wie die Fall-Rechte des Servers (requireViewCases).
  if(e.detail&&e.detail.mode==='online'){
    const u=window.__currentUser;
    if(u&&!u.isAdmin&&u.canViewCases===false)return;
  }
  installInboxMenu();
});

/* --- Rueckkopplung (Nutzerwunsch Weg B): sobald ein Dokument in der Export- und Versand-
   historie als VERSENDET bestaetigt wird, werden die aus dem Posteingang erzeugten
   "Dokument erstellen:"-Aufgaben (erkennbar am INBOX_AUTO_DOC_MARKER in der Beschreibung)
   automatisch als erledigt markiert - je Dokumentart: die "Dokumentart:"-Zeile der Aufgabe
   muss zum Titel des versendeten Dokumenttyps passen (fehlende Zeile = Freidokument, Alt-
   Aufgaben aus frueheren Versionen). Fallbezogen: Aufgaben mit abweichendem caseLabel
   (Namensabgleich gegen den gerade geoeffneten Fall) bleiben unangetastet. --- */
async function inboxCompleteDocTodos(reportId,sentEntry){
  const def=(typeof REPORTS!=='undefined'&&Array.isArray(REPORTS)?REPORTS:[]).find(r=>r&&r.id===reportId);
  const typeTitle=def&&def.title?String(def.title):(reportId==='free_document'?'Freidokument':'');
  if(!typeTitle)return;
  const fn=(typeof fullName==='function'?fullName():'').trim();
  const matchesType=t=>{
    if(t.done)return false;
    if(!/^Dokument erstellen:/i.test(String(t.title||'')))return false;
    const desc=String(t.description||'');
    if(!desc.includes(INBOX_AUTO_DOC_MARKER)&&!desc.includes(INBOX_AUTO_DOC_MARKER_LEGACY))return false;
    const m=desc.match(/Dokumentart:\s*([^\n]+)/);
    const todoType=m?m[1].trim():'Freidokument';
    if(todoType!==typeTitle)return false;
    if(t.caseLabel&&fn){
      const person=inboxPersonFromCaseLabel(t.caseLabel);
      if(person&&!person.split(/\s+/).every(part=>fn.includes(part)))return false;
    }
    return true;
  };
  // Warten mehrere Schreiben desselben Dokumenttyps (mehrere offene Aufgaben), wird per
  // Titel-Abgleich nur die zum VERSENDETEN Schreiben passende erledigt: Aufgabentitel
  // ("Dokument erstellen: X") gegen Betreffzeile/Betreff/Dateiname des Versandeintrags.
  // Ohne eindeutigen Treffer werden wie bisher alle Aufgaben des Typs erledigt.
  const norm=s=>String(s||'').toLowerCase().replace(/\s+/g,' ').trim();
  const tokens=s=>norm(s).split(/[^a-zäöüß0-9]+/i).filter(Boolean);
  const sentHints=[
    reportId==='free_document'?state?.reports?.free_document?.fields?.free_reference?.value:'',
    sentEntry&&sentEntry.subject,sentEntry&&sentEntry.documentTitle,sentEntry&&sentEntry.filename
  ].map(norm).filter(Boolean);
  const hintTokens=new Set(sentHints.flatMap(tokens));
  const todoCore=t=>norm(String(t.title||'').replace(/^Dokument erstellen:\s*/i,''));
  // Token-Ueberlappung statt striktem Substring ("Antrag B" soll "Antrag auf B" treffen):
  // mindestens 60% der Aufgabentitel-Woerter muessen im Versandeintrag vorkommen.
  const matchesTitle=t=>{
    const tk=tokens(todoCore(t));
    if(!tk.length)return false;
    const hit=tk.filter(w=>hintTokens.has(w)).length;
    return hit/tk.length>=0.6;
  };
  // Zwei-Pass-Auswahl: gibt es Titel-Treffer, werden NUR diese erledigt; sonst alle des Typs.
  const pickTargets=list=>{
    const ofType=list.filter(matchesType);
    const byTitle=ofType.filter(matchesTitle);
    return (ofType.length>1&&byTitle.length)?byTitle:ofType;
  };
  let done=0;
  if(inboxIsLocal()){
    const key=window.TODO_STORAGE_KEY||'betreuungsbuero.todos.v1';
    let list=[];try{list=JSON.parse(localStorage.getItem(key)||'[]')}catch(_e){}
    for(const t of pickTargets(list)){
      t.done=true;done++;
      if(typeof window.createAutoDokuEntry==='function')await window.createAutoDokuEntry({
        sourceModule:'task',sourceId:String(t.id||''),action:'completed',
        payload:{caseLabel:t.caseLabel||'',title:t.title||'',description:t.description||'',dueDate:t.dueAt||''}
      });
    }
    if(done){
      localStorage.setItem(key,JSON.stringify(list));
      try{if(typeof window.__calendarTodoLocalSaved==='function')window.__calendarTodoLocalSaved()}catch(_e){}
    }
  }else{
    try{
      const res=await fetch('/api/todos',{credentials:'same-origin'});
      if(!res.ok)return;
      const todos=((await res.json()).todos)||[];
      for(const t of pickTargets(todos)){
        const r=await fetch(`/api/todos/${encodeURIComponent(t.id)}`,{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({done:true})});
        if(r.ok){
          done++;
          if(typeof window.createAutoDokuEntry==='function')await window.createAutoDokuEntry({
            sourceModule:'task',sourceId:String(t.id||''),action:'completed',
            payload:{caseId:t.caseId||'',caseLabel:t.caseLabel||'',title:t.title||'',description:t.description||'',dueDate:t.dueAt||''}
          });
        }
      }
    }catch(_e){return}
  }
  if(done){
    toast(`${done} Aufgabe(n) „Dokument erstellen“ automatisch als erledigt markiert (Versand bestätigt).`);
    try{if(typeof window.__refreshCalendarTodoIndicators==='function')window.__refreshCalendarTodoIndicators()}catch(_e){}
  }
}
const inboxBaseMarkStatus=window.phase4MarkStatus;
if(typeof inboxBaseMarkStatus==='function'){
  window.phase4MarkStatus=function(id,status,channel){
    const result=inboxBaseMarkStatus.apply(this,arguments);
    try{
      if(status==='sent'){
        const entry=typeof phase4Find==='function'?phase4Find(id):null;
        if(entry)inboxCompleteDocTodos(entry.reportId,entry);
      }
    }catch(_e){/* Rueckkopplung ist optional - Versandbestaetigung selbst nie blockieren */}
    return result;
  };
  try{phase4MarkStatus=window.phase4MarkStatus}catch(_e){}
}
})();
