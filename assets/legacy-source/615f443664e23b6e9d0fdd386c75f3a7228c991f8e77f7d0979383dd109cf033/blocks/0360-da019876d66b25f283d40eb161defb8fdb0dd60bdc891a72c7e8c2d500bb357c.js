
(function(){
'use strict';
/* Modul 4 (Nutzerwunsch): betreuungsgerichtliche Genehmigungen. Verfolgt genehmigungspflichtige
   Geschäfte pro Fall (Antrag -> Status -> Beschluss). Daten unter state.caseData.approvals (Array)
   -> automatischer Online-Sync über den Stammdaten-Blob, lokale Persistenz via saveState(). Bezieht
   sich auf den GEÖFFNETEN Fall. state ist ein Top-Level-let, cross-script als bare identifier nutzbar. */
function esc2(s){return window.esc?window.esc(s==null?'':String(s)):String(s==null?'':s)}
function att(s){return window.escAttr?window.escAttr(s==null?'':String(s)):String(s==null?'':s)}
function apData(){const cd=state.caseData||(state.caseData={});if(!Array.isArray(cd.approvals))cd.approvals=[];return cd.approvals}
function caseOpen(){const cd=state.caseData||{},p=cd.person||{},c=cd.care||{};return !!(p.firstName||p.lastName||c.fileNumber)}
function personName(){try{const n=typeof fullName==='function'?fullName():'';return n||''}catch(_e){return ''}}
function nid(){return 'ap'+Math.random().toString(36).slice(2,9)}
function todayIso(){const d=new Date(),p=n=>String(n).padStart(2,'0');return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`}
function deIso(iso){const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(iso||'');return m?`${m[3]}.${m[2]}.${m[1]}`:''}
function sorted(){return apData().map((e,i)=>({e,i})).sort((a,b)=>{const da=a.e.date||'',db=b.e.date||'';if(da!==db)return da<db?1:-1;return b.i-a.i}).map(x=>x.e)}
function find(id){return apData().find(e=>e.id===id)}
// Typische genehmigungspflichtige Geschäfte nach dem Betreuungsrecht (2023er-Reform, §§ BGB).
const CATS=['Wohnungsauflösung / Kündigung Mietvertrag','Größere Vermögensverfügung / Grundstücksgeschäft','Freiheitsentziehende Unterbringung (§ 1831 BGB)','Freiheitsentziehende Maßnahme (§ 1831 Abs. 4 BGB)','Ärztliche Zwangsmaßnahme (§ 1832 BGB)','Einwilligung in gefährliche Heilbehandlung / Operation (§ 1829 BGB)','Erbausschlagung / Erbauseinandersetzung','Darlehensaufnahme / Bürgschaft','Heimvertrag / Wechsel der Wohnform','Schenkung','Prozessführung / Vergleich','Sonstiges'];
const STATES=[['beabsichtigt','beabsichtigt / Entwurf'],['erwogen','erwogen'],['beantragt','beantragt'],['genehmigt','genehmigt'],['abgelehnt','abgelehnt'],['erledigt','erledigt / vollzogen'],['nicht_erforderlich','nicht erforderlich']];
try{window.__apStates=STATES;}catch(_e){}
// „offen" für den Menü-Indikator = noch nicht abgeschlossen (nicht abgelehnt/erledigt/nicht erforderlich).
const AP_CLOSED=['abgelehnt','erledigt','nicht_erforderlich'];
// Wille der betroffenen Person (Nutzerwunsch, Werteliste wie im Stammdatenblatt „Betr.G. Genehmigung").
const WILLE=['','Einwilligung','Widerstand','Beratungsbedarf','Einwilligung nach Beratung','Widerstand nach Beratung'];
function apAutoDokuV168(e){
  if(!e||typeof window.createAutoDokuEntry!=='function')return Promise.resolve(null);
  const planning=e.status==='beabsichtigt'||e.status==='erwogen'||!e.status;
  return window.createAutoDokuEntry({
    sourceModule:'approval',sourceId:String(e.id||''),action:planning?'created':'processed',
    payload:{caseId:window.__activeServerCaseId||'',date:e.umsetzungDate||e.decisionDate||e.date||todayIso(),
      title:e.category||e.matter||'',matter:e.matter||'',status:e.status||'erwogen',
      note:[e.wille&&`Wille: ${e.wille}`,e.note||''].filter(Boolean).join(' – ')}
  });
}
function renderRows(){
  return sorted().map(e=>{
    const st=e.status||'erwogen',wl=e.wille||'';
    return `<tr class="ap-main">
      <td><input type="date" value="${att(e.date||'')}" onchange="window.__apField('${e.id}','date',this.value)"></td>
      <td><input data-combo="apCats" autocomplete="off" value="${att(e.category||'')}" placeholder="Art des Geschäfts" onchange="window.__apField('${e.id}','category',this.value)"></td>
      <td><input value="${att(e.matter||'')}" placeholder="Vorgang / Details (z. B. Kündigung Wohnung Musterstr. 1)" onchange="window.__apField('${e.id}','matter',this.value)"></td>
      <td><select onchange="window.__apField('${e.id}','wille',this.value)">${WILLE.map(w=>`<option value="${att(w)}" ${wl===w?'selected':''}>${w?esc2(w):'–'}</option>`).join('')}</select></td>
      <td><select onchange="window.__apField('${e.id}','status',this.value)">${STATES.map(s=>`<option value="${s[0]}" ${st===s[0]?'selected':''}>${esc2(s[1])}</option>`).join('')}</select></td>
      <td><input type="date" value="${att(e.decisionDate||'')}" title="Beschlussdatum" onchange="window.__apField('${e.id}','decisionDate',this.value)"></td>
      <td><input type="date" value="${att(e.umsetzungDate||'')}" title="Umsetzung am" onchange="window.__apField('${e.id}','umsetzungDate',this.value)"></td>
      <td class="ap-actions"><button class="ap-usedoc" title="Daten in das Dokument „Betreuungsgerichtliche Genehmigung" übernehmen und dorthin springen" onclick="window.__apToDoc('${e.id}')">→ Dokument</button><button class="ap-del" title="Eintrag löschen" onclick="window.__apDelete('${e.id}')">×</button></td>
    </tr>
    <tr class="ap-note-row"><td colspan="8"><label>KI-Einschätzung / Notiz (wird bei „→ Dokument" automatisch in das KI-Notizfeld übernommen)</label><textarea placeholder="z. B. Ergebnis der KI-Dokumentprüfung: ob eine gerichtliche Genehmigung erforderlich ist, maßgebliche Abwägungsgründe, Empfehlung …" oninput="window.__apGrow(this)" onchange="window.__apField('${e.id}','note',this.value)">${esc2(e.note||'')}</textarea></td></tr>`;
  }).join('')||`<tr><td colspan="8" style="color:var(--muted);padding:10px">Noch keine Genehmigungsvorgänge erfasst. Mit „+ Genehmigung hinzufügen" den ersten Vorgang anlegen – oder oben ein Dokument mit KI prüfen lassen.</td></tr>`;
}
// --- Fall-Umschalter (wie in anderen Menüs): lädt den gewählten Fall zum Bearbeiten, stellt beim
//     Schließen den Ursprungsfall wieder her. Nur online mit ≥2 zwischengespeicherten Fällen. ---
let apReturnCaseId=null,apSwitching=false;
function apSwitcherHTML(){
  if(!window.__wieOnline())return ''; /* Demo: Cache+open() aus der RAM-Registry (s. demoBoot) */
  const cache=window.__onlineCaseCache;if(!cache||cache.size<2)return '';
  const activeId=window.__offenerFallId?window.__offenerFallId():(window.__activeServerCaseId||'');
  const items=[...cache.entries()].map(([id,e])=>({id,label:(e&&e.label)||'(ohne Bezeichnung)'})).sort((a,b)=>String(a.label).localeCompare(String(b.label),'de',{sensitivity:'base'}));
  const opts=items.map(it=>`<option value="${att(it.id)}" ${it.id===activeId?'selected':''}>${esc2(it.label)}</option>`).join('');
  const note=apReturnCaseId?' <span class="ab-return-note">– beim Schließen zurück zum Ursprungsfall</span>':'';
  return `<div class="review-field ab-case-switcher hi-switcher"><label>Fall wechseln (lädt die Genehmigungen zum Bearbeiten)${note}</label><select id="apCaseSwitcherSel" onchange="window.__apSwitchCase(this.value)">${opts}</select></div>`;
}
window.__apSwitchCase=async function(id){
  const activeId=window.__offenerFallId?window.__offenerFallId():(window.__activeServerCaseId||'');if(!id||id===activeId)return;
  const selEl=document.getElementById('apCaseSwitcherSel');if(selEl)selEl.disabled=true;
  apSwitching=true;
  try{
    if(apReturnCaseId===null)apReturnCaseId=activeId;
    if(window.__onlineCaseSync&&typeof window.__onlineCaseSync.open==='function'){await window.__onlineCaseSync.open(id);await new Promise(r=>setTimeout(r,140));}
    window.openApprovalsModal();
  }catch(_e){if(selEl)selEl.disabled=false;if(window.toast)toast('Der Fall konnte nicht geladen werden.');}
  finally{apSwitching=false;}
};
window.__apRestoreOriginCase=function(){
  if(apSwitching)return;const back=apReturnCaseId;apReturnCaseId=null;
  if(back&&back!==(window.__activeServerCaseId||'')&&window.__onlineCaseSync&&typeof window.__onlineCaseSync.open==='function'){window.__onlineCaseSync.open(back).catch(()=>{});}
};
(function(){const orig=window.closeModal;window.closeModal=function(){const r=orig?orig.apply(this,arguments):undefined;try{window.__apRestoreOriginCase&&window.__apRestoreOriginCase()}catch(_e){}return r;};})();
/* Echtzeit-Kollaboration: Patches anderer Fenster/Nutzer zeichnen dieses Modul neu, wenn es
   gerade offen ist (Marker verhindert das Kapern fremder Modale). Tipp-Schutz: während in einem
   Feld des Modals getippt wird, wird NICHT neu gezeichnet (sonst ginge die Eingabe verloren). */
document.addEventListener('betreuung:remote-change',function(ev){
  try{
    var ps=(ev&&ev.detail&&ev.detail.paths)||[];
    if(ps.length&&!ps.some(function(p){return /^approvals/.test(String(p))}))return;
    var b=document.getElementById('modalBody');
    if(!b||!b.querySelector(' .ap-view,.ap-mobile'))return;
    /* Fokus-Schutz (Nutzerfund 2026-07-19): tippt der Nutzer gerade im Modal, wird das
       Neuzeichnen aufgeschoben und beim Verlassen des Feldes nachgeholt statt verworfen. */
    var doRender=function(){var b2=document.getElementById('modalBody');if(b2&&b2.querySelector(' .ap-view,.ap-mobile'))render()};
    if(typeof window.__uiSyncWhenIdle==='function'){window.__uiSyncWhenIdle('remoteModal:ap',function(){return document.getElementById('modalBody')},doRender);return;}
    var ae=document.activeElement;
    if(ae&&b.contains(ae)&&/^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName))return;
    render();
  }catch(_e){}
});
function bodyHTML(){
  return `<div class="ap-view">
    ${apSwitcherHTML()}
    ${caseOpen()?'':'<div class="ap-hint">Es ist aktuell kein Fall geöffnet. Öffnen Sie einen Fall, um dessen genehmigungspflichtige Geschäfte zu verwalten.</div>'}
    <p class="ap-intro" style="font-size:12.5px;color:var(--muted);margin:0 0 8px">Betreuungsgerichtliche Genehmigungen${personName()?` für <strong>${esc2(personName())}</strong>`:''}${(state.caseData&&state.caseData.care&&state.caseData.care.courtName)?` · ${esc2(state.caseData.care.courtName)}`:''}. Erfassen Sie genehmigungspflichtige Geschäfte mit Antragsdatum, Wille der betroffenen Person, Status, Beschluss- und Umsetzungsdatum.</p>
    <div class="ap-ai-upload">
      <button type="button" class="btn light" id="apDocBtn" onclick="document.getElementById('apDocFile').click()">Dokument(e) mit KI prüfen</button>
      <input type="file" id="apDocFile" accept=".pdf,image/*" multiple style="display:none" onchange="window.__apUploadDoc(this)">
      <input type="text" id="apDocQuestion" class="ap-ai-q" placeholder="Optional: konkrete Fragestellung an die KI (z. B. „Ist die Kündigung genehmigungspflichtig?“)" title="Wird der KI-Analyse als zusätzliche Fragestellung mitgegeben">
      <span class="ap-ai-hint" id="apDocHint">Ein oder mehrere Dokumente hochladen (z. B. Kündigung, Heimvertrag, Arztbrief) – die KI schätzt ein, ob eine gerichtliche Genehmigung erforderlich ist, und legt daraus einen Vorgang mit Notiz (Abwägungsgründe, Empfehlung) an.</span>
    </div>
    <div class="ap-foot" style="margin-top:0;margin-bottom:10px">
      <button type="button" class="btn" onclick="window.__apAdd()">+ Genehmigung hinzufügen</button>
      <span style="margin-left:auto;display:inline-flex;gap:8px"><button type="button" class="btn light" onclick="window.__apPdf()">Übersicht als PDF</button><button type="button" class="btn light" onclick="window.__apExcel()">Übersicht als Excel</button></span>
    </div>
    <div class="modal-scroll" style="overflow-x:auto"><table class="ap-table" style="min-width:1200px">
      <colgroup><col style="width:104px"><col style="width:255px"><col><col style="width:195px"><col style="width:155px"><col style="width:104px"><col style="width:104px"><col style="width:124px"></colgroup>
      <thead><tr><th>Antragsdatum</th><th>Art</th><th>Vorgang / Details</th><th>Wille der betroffenen Person</th><th>Status</th><th>Beschluss am</th><th>Umsetzung am</th><th></th></tr></thead>
      <tbody>${renderRows()}</tbody>
    </table></div>
  </div>`;
}
// Nur wachsen, nie automatisch schrumpfen – so bleibt eine manuell (per Ziehen) vergrößerte Höhe erhalten.
function apGrow(el){if(!el)return;if(el.scrollHeight>el.clientHeight+1)el.style.height=(el.scrollHeight+2)+'px';}
window.__apGrow=apGrow;
function apGrowAll(){document.querySelectorAll('.ap-note-row textarea').forEach(apGrow);}
function render(){if(apMobileRender())return;const b=document.getElementById('modalBody');if(b){b.innerHTML=bodyHTML();apGrowAll();}}
window.openApprovalsModal=function(){if(apMobileRender())return;document.getElementById('modalTitle').textContent='Betreuungsgerichtliche Genehmigungen';document.getElementById('modalBody').innerHTML=bodyHTML();apGrowAll();document.getElementById('modal').classList.remove('hidden');};
/* Wie __apAdd, aber ohne render() - der Schnelldialog liegt selbst in #modalBody. */
window.__apQuickCreate=function(initial){
  const src=initial&&typeof initial==='object'?initial:{};
  const status=String(src.status||'erwogen'),will=String(src.wille||'');
  const e={id:nid(),date:String(src.date||todayIso()),
    category:String(src.category||src.art||'').trim(),matter:String(src.matter||src.vorgang||'').trim(),
    wille:WILLE.includes(will)?will:'',status:STATES.some(i=>i[0]===status)?status:'erwogen',
    decisionDate:String(src.decisionDate||''),umsetzungDate:String(src.umsetzungDate||''),
    note:String(src.note||'').trim(),sourceModule:String(src.sourceModule||''),sourceId:String(src.sourceId||''),
    sourceType:'',sourceRef:'',linkedActionKind:''};
  apData().push(e);
  saveState();
  Promise.resolve(apAutoDokuV168(e)).catch(()=>{});
  const b=document.getElementById('modalBody');
  if(b&&b.querySelector(' .ap-view,.ap-mobile'))render();
  return e;
};
window.__apAdd=function(initial){
  initial=initial&&typeof initial==='object'?initial:{};
  const requestedStatus=String(initial.status||'erwogen');
  const requestedWill=String(initial.wille||'');
  const e={
    id:nid(),
    date:String(initial.date||todayIso()),
    category:String(initial.category||initial.art||'').trim(),
    matter:String(initial.matter||initial.vorgang||'').trim(),
    wille:WILLE.includes(requestedWill)?requestedWill:'',
    status:STATES.some(item=>item[0]===requestedStatus)?requestedStatus:'erwogen',
    decisionDate:String(initial.decisionDate||''),
    umsetzungDate:String(initial.umsetzungDate||''),
    note:String(initial.note||'').trim(),
    sourceModule:String(initial.sourceModule||''),
    sourceId:String(initial.sourceId||''),
    sourceType:String(initial.sourceType||''),
    sourceRef:String(initial.sourceRef||''),
    linkedActionKind:String(initial.linkedActionKind||'')
  };
  apData().push(e);
  saveState();
  Promise.resolve(apAutoDokuV168(e)).catch(()=>{});
  render();
  return e;
};
window.__apField=function(id,key,val){const e=find(id);if(!e)return;e[key]=val;saveState();Promise.resolve(apAutoDokuV168(e)).catch(()=>{});if(key==='date'||key==='status')render();};
window.__apDelete=function(id){if(!confirm('Diesen Genehmigungsvorgang wirklich löschen?'))return;const list=apData();const i=list.findIndex(e=>e.id===id);if(i>=0)list.splice(i,1);saveState();render();};
// „→ Dokument": Daten des Eintrags ins Dokument „Betreuungsgerichtliche Genehmigung" übernehmen, die
// Notiz ins KI-Notizfeld (promptNotes) kopieren, dorthin springen (Nutzerwunsch).
window.__apToDoc=function(id){
  const e=find(id);if(!e)return;
  try{
    state.reports=state.reports||{};
    const r=state.reports.court_approval=state.reports.court_approval||{fields:{}};r.fields=r.fields||{};
    const setF=(fid,val)=>{const v=String(val==null?'':val);if(v)r.fields[fid]={value:v,source:'manual',reviewed:true};};
    setF('ca_art',e.category);setF('ca_vorgang',e.matter);setF('ca_wille',e.wille);setF('ca_beschluss',e.decisionDate);setF('ca_umsetzung',e.umsetzungDate);
    if(e.note&&String(e.note).trim()){r.fields.ca_begruendung=r.fields.ca_begruendung||{};r.fields.ca_begruendung.promptNotes=String(e.note);}
    saveState();
  }catch(_e){console.error(_e);}
  try{window.closeModal&&window.closeModal();}catch(_e){}
  try{
    // Direkt zum Editor springen (Nutzerwunsch): Arbeitsbereich einblenden, Bericht öffnen, hinscrollen.
    const ws=document.getElementById('workspace');
    if(ws&&ws.classList.contains('hidden')&&typeof enterWorkspace==='function')enterWorkspace();
    (window.openReport||openReport)('court_approval');
    const rc=document.getElementById('reportContainer');if(rc&&rc.scrollIntoView)rc.scrollIntoView({behavior:'smooth',block:'start'});
    toast('Dokument „Betreuungsgerichtliche Genehmigung" geöffnet – Daten übernommen.');
  }catch(_e){toast('Das Dokument konnte nicht geöffnet werden – bitte manuell in der Dokumentenliste öffnen.');}
};
// KI-Dokumentprüfung (analog Gesundheitsmenü): OCR + KI-Einschätzung, ob eine gerichtliche Genehmigung
// nötig ist; legt einen neuen Vorgang mit Notiz an. Fortschritt/Fehler im Hinweisfeld.
function apDocStatus(msg,kind){const h=document.getElementById('apDocHint');if(!h)return;if(!apDocStatus._orig)apDocStatus._orig=h.textContent;if(msg==null){h.textContent=apDocStatus._orig;h.style.color='';h.style.fontWeight='';}else{h.textContent=msg;h.style.color=kind==='err'?'#b3261e':(kind==='ok'?'#1f7a4d':'#2a6bb0');h.style.fontWeight='600';}}
function apSchema(){return {type:'object',additionalProperties:false,required:['genehmigungspflichtig','art','vorgang','wille','begruendung','empfehlung'],properties:{
  genehmigungspflichtig:{type:'string',enum:['ja','nein','unklar']},
  art:{type:'string',enum:['',...CATS]},
  vorgang:{type:'string'},
  wille:{type:'string',enum:WILLE},
  begruendung:{type:'string'},
  empfehlung:{type:'string'}
}};}
function apPrompt(text,question){return window.__aiTpl('ap.system') + `${String(question||'').trim()?`\n\nBerücksichtige dabei ausdrücklich die konkrete Fragestellung des Betreuers und gehe in der Begründung darauf ein: „${String(question).trim().slice(0,400)}"`:''}
Gib ausschließlich JSON nach dem Schema zurück:
- genehmigungspflichtig: "ja" | "nein" | "unklar"
- art: die passendste Genehmigungsart aus der vorgegebenen Liste (oder "")
- vorgang: kurze, konkrete Beschreibung des Geschäfts/der Maßnahme (1 Satz)
- wille: erkennbarer Wille der betroffenen Person aus der Liste (oder "")
- begruendung: maßgebliche Abwägungsgründe (2-4 Sätze, sachlich, Amtsdeutsch)
- empfehlung: konkrete Handlungsempfehlung an die Betreuung (1-2 Sätze)
Erfinde keine Fakten. Nenne Aktenzeichen/Beträge/Fristen nur, wenn sie im Text stehen.

DOKUMENTINHALT:
${String(text||'').slice(0,9000)}`;}
function applyApExtract(out){
  const gp=out.genehmigungspflichtig==='ja'?'erforderlich':out.genehmigungspflichtig==='nein'?'nicht erforderlich':'unklar';
  const note=`Einschätzung der KI: Gerichtliche Genehmigung ${gp}.`+(out.begruendung?`\nAbwägungsgründe: ${String(out.begruendung).trim()}`:'')+(out.empfehlung?`\nEmpfehlung: ${String(out.empfehlung).trim()}`:'');
  apData().push({id:nid(),date:todayIso(),category:CATS.includes(out.art)?out.art:'',matter:String(out.vorgang||'').trim(),wille:WILLE.includes(out.wille)?out.wille:'',status:'erwogen',decisionDate:'',umsetzungDate:'',note});
  saveState();render();
  toast('KI-Einschätzung übernommen: neuer Genehmigungsvorgang angelegt.');
}
async function apAnalyzeFiles(files){
  const c=(typeof ensureAIConfig==='function')?ensureAIConfig():null;
  if(!c||typeof aiProviderKeyConfigured!=='function'||!aiProviderKeyConfigured(c.provider)){apDocStatus('Bitte zuerst die KI-Direktverbindung einrichten (Einstellungen → KI-Direktverbindung).','err');toast('Bitte zuerst die KI-Direktverbindung einrichten.');return;}
  const question=(document.getElementById('apDocQuestion')||{}).value||'';
  const btn=document.getElementById('apDocBtn');if(btn)btn.disabled=true;
  try{window.__workToast&&window.__workToast.start('ap-ocr-ai',{title:'Genehmigungen: OCR/KI',message:`${files.length} Dokument(e) werden vorbereitet …`,progress:.04});}catch(_e){}
  const prog={_p:0,_s:''};
  Object.defineProperty(prog,'__ocrToastId',{value:'ap-ocr-ai'});
  Object.defineProperty(prog,'__ocrToastTitle',{value:'Genehmigungen: OCR/KI'});
  Object.defineProperty(prog,'__ocrToastGrouped',{value:true});
  Object.defineProperty(prog,'ocrProgress',{get(){return this._p},set(v){this._p=v;apDocStatus(`Texterkennung … ${Math.max(0,Math.min(100,Math.round(v)))} %`);try{window.__workToast&&window.__workToast.update('ap-ocr-ai',{title:'Genehmigungen: OCR/KI',message:`Texterkennung … ${Math.max(0,Math.min(100,Math.round(v)))} %`,current:Math.max(0,Math.min(100,Math.round(v))),total:100});}catch(_e){}}});
  Object.defineProperty(prog,'ocrStatus',{get(){return this._s},set(v){this._s=v;if(v)apDocStatus(`${v}${Number.isFinite(this._p)?` … ${Math.round(this._p)} %`:''}`);if(v)try{window.__workToast&&window.__workToast.update('ap-ocr-ai',{title:'Genehmigungen: OCR/KI',message:`${v}${Number.isFinite(this._p)?` … ${Math.round(this._p)} %`:''}`,current:Number.isFinite(this._p)?this._p:20,total:100});}catch(_e){}}});
  try{
    let text='';
    if(typeof accEnsureLocalOcrV1575==='function')await accEnsureLocalOcrV1575();
    for(let i=0;i<files.length;i++){
      apDocStatus(`Dokument ${i+1} von ${files.length}: Texterkennung …`);
      try{window.__workToast&&window.__workToast.update('ap-ocr-ai',{title:'Genehmigungen: OCR/KI',message:`Dokument ${i+1} von ${files.length}: Texterkennung …`,current:i,total:files.length});}catch(_e){}
      try{const r=await window.accLocalOcrTextV1575(files[i],prog);text+=(text?'\n\n':'')+String((r&&r.text)||'');}catch(e){console.error(e);}
    }
    if(!text.trim()){apDocStatus('Aus den Dokumenten konnte kein Text erkannt werden.','err');try{window.__workToast&&window.__workToast.error('ap-ocr-ai','Aus den Dokumenten konnte kein Text erkannt werden.',{title:'Genehmigungen: OCR/KI'});}catch(_e){}toast('Aus den Dokumenten konnte kein Text erkannt werden.',{type:'error'});return;}
    apDocStatus('KI prüft die Genehmigungspflicht …');
    try{window.__workToast&&window.__workToast.update('ap-ocr-ai',{title:'Genehmigungen: OCR/KI',message:'KI prüft die Genehmigungspflicht …',progress:.78});}catch(_e){}
    window.__aiModuleKey='approvals';const apSupp=await aiModuleOriginalsV45('approvals',files);let out=await providerCall(apPrompt(text,question),apSchema(),c,[],'extract',apSupp);
    if(typeof out==='string'){try{out=JSON.parse(out)}catch(_e){out=null}}
    if(!out||typeof out!=='object'){apDocStatus('Die KI-Antwort konnte nicht gelesen werden.','err');try{window.__workToast&&window.__workToast.error('ap-ocr-ai','Die KI-Antwort konnte nicht gelesen werden.',{title:'Genehmigungen: OCR/KI'});}catch(_e){}toast('Die KI-Antwort konnte nicht gelesen werden.',{type:'error'});return;}
    applyApExtract(out);
    apDocStatus('Fertig – neuer Vorgang mit KI-Einschätzung angelegt.','ok');
    try{window.__workToast&&window.__workToast.success('ap-ocr-ai','Neuer Genehmigungsvorgang angelegt.',{title:'Genehmigungen: OCR/KI'});}catch(_e){}
  }catch(e){console.error(e);apDocStatus('KI-Prüfung fehlgeschlagen: '+(e&&e.message||e),'err');try{window.__workToast&&window.__workToast.error('ap-ocr-ai','KI-Prüfung fehlgeschlagen: '+(e&&e.message||e),{title:'Genehmigungen: OCR/KI'});}catch(_e){}toast('KI-Prüfung fehlgeschlagen: '+(e&&e.message||e),{type:'error'});}
  finally{const b=document.getElementById('apDocBtn');if(b)b.disabled=false;}
}
window.__apUploadDoc=function(inp){const files=inp&&inp.files?[...inp.files]:[];if(inp)inp.value='';if(files.length)apAnalyzeFiles(files);};
// ===== Backup: dediziertes Arbeitsblatt „Betreuungsgerichtliche Genehmig" in der Stammdaten-Excel =====
// Layout wie die Referenz-Arbeitsmappe (Nr. | Art | Vorgang / Details | Wille | Status | Beschluss am |
// Umsetzung am), Notiz als Zusatzspalte. Append-only in den Stammdaten-Export injiziert + Import-Rücklesung.
const AP_SHEET='04 - BetrG Genehmigung'; // Blattname wie im aktuellen Stammdaten-Muster (nur genutzt, wenn kein „…genehmig…"-Blatt existiert)
function apXesc(s){return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}
function apColL(i){let s='';i++;while(i>0){const m=(i-1)%26;s=String.fromCharCode(65+m)+s;i=Math.floor((i-1)/26);}return s;}
window.__apHasData=function(){try{return apData().some(e=>e&&(e.category||e.matter||e.wille||e.decisionDate||e.umsetzungDate||e.note||(e.status&&e.status!=='erwogen')));}catch(_e){return false;}};
function apSubheadline(){
  const p=(state.caseData&&state.caseData.person)||{};
  const dob=p.birthDate?((typeof fmtDEDate==='function')?fmtDEDate(p.birthDate):String(p.birthDate)):'';
  const nm=personName()||'';
  const care=(state.caseData&&state.caseData.care)||{};
  const court=care.courtName||'';
  const fileNumber=care.fileNumber||'';
  const parts=['Stand: '+new Date().toLocaleDateString('de-DE')];
  if(nm)parts.push(nm+(dob?` (*${dob})`:''));
  if(court)parts.push(court);
  if(fileNumber)parts.push(fileNumber);
  return parts.join(' · ');
}
// Excel-Styles exakt wie Vorlage „04 - BetrG Genehmigung": Arial 12, schwarz; Titel+Kopf fett;
// Daten/Kopf mit dünnem Rahmen; Datumsspalten numFmt 164 (d/m/yyyy), Nr. als Ganzzahl (numFmt 1).
// Indizes (=Standalone-Stylemap): 0 normal o.Rahmen · 1 fett o.Rahmen (Titel) · 2 fett+Rahmen (Kopf)
// · 3 Ganzzahl+Rahmen (Nr.) · 4 Datum+Rahmen · 5 normal+Rahmen (Text).
function apStylesXml(){
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+
  '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'+
  '<numFmts count="1"><numFmt numFmtId="164" formatCode="d/m/yyyy;@"/></numFmts>'+
  '<fonts count="2">'+
    '<font><sz val="12"/><color rgb="FF000000"/><name val="Arial"/><family val="2"/></font>'+
    '<font><b/><sz val="12"/><color rgb="FF000000"/><name val="Arial"/><family val="2"/></font>'+
  '</fonts>'+
  '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>'+
  '<borders count="2">'+
    '<border><left/><right/><top/><bottom/><diagonal/></border>'+
    '<border><left style="thin"><color indexed="64"/></left><right style="thin"><color indexed="64"/></right><top style="thin"><color indexed="64"/></top><bottom style="thin"><color indexed="64"/></bottom><diagonal/></border>'+
  '</borders>'+
  '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'+
  '<cellXfs count="6">'+
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'+
    '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>'+
    '<xf numFmtId="0" fontId="1" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1"/>'+
    '<xf numFmtId="1" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>'+
    '<xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>'+
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"/>'+
  '</cellXfs>'+
  '<cellStyles count="1"><cellStyle name="Standard" xfId="0" builtinId="0"/></cellStyles>'+
  '</styleSheet>';
}
// Excel-Datums-Serial (Tage seit 1899-12-30) für echte Datumszellen; null bei leerem/ungültigem Datum.
function apExcelSerial(iso){const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(iso||'');if(!m)return null;const d=Date.UTC(+m[1],+m[2]-1,+m[3]),ep=Date.UTC(1899,11,30);return Math.round((d-ep)/86400000);}
// Hidden-Blatt „Daten" mit den vorgegebenen Auswahllisten (Art zu lang für Inline-Formel).
function apDatenSheetXml(){
  const A=CATS,B=STATES.map(s=>s[1]),C=WILLE.filter(Boolean);
  const n=Math.max(A.length,B.length,C.length);let body='';
  for(let r=0;r<n;r++){const cells=[];
    if(A[r]!=null)cells.push(`<c r="A${r+1}" t="inlineStr"><is><t xml:space="preserve">${apXesc(A[r])}</t></is></c>`);
    if(B[r]!=null)cells.push(`<c r="B${r+1}" t="inlineStr"><is><t xml:space="preserve">${apXesc(B[r])}</t></is></c>`);
    if(C[r]!=null)cells.push(`<c r="C${r+1}" t="inlineStr"><is><t xml:space="preserve">${apXesc(C[r])}</t></is></c>`);
    if(cells.length)body+=`<row r="${r+1}">${cells.join('')}</row>`;}
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'+
    `<dimension ref="A1:C${Math.max(n,1)}"/><sheetViews><sheetView workbookViewId="0"/></sheetViews><sheetFormatPr defaultRowHeight="15"/>`+
    `<sheetData>${body}</sheetData></worksheet>`;
}
function apSheetXml(sm){
  sm=sm||{title:1,sub:0,head:2,nr:3,date:4,text:5}; // Standalone-Stylemap (Indizes aus apStylesXml)
  const list=sorted().slice().reverse();
  const dcell=iso=>({v:apExcelSerial(iso),s:sm.date,n:true}); // echte Datumszelle (numFmt d/m/yyyy), leer bei null
  const rows=[];
  rows.push([{v:'Betreuungsgerichtliche Genehmigungen',s:sm.title}]);   // Titel (fett Arial 12, schwarz)
  rows.push([{v:apSubheadline(),s:sm.sub}]);                            // Zwischenunterschrift: Stand · Name (*dob) · Amtsgericht · Aktenzeichen
  rows.push([]);
  rows.push(['Nr.','Antragsdatum','Art','Vorgang / Details','Wille der betroffenen Person','Status','Beschluss am','Umsetzung am'].map(h=>({v:h,s:sm.head}))); // Kopfzeile (fett), Layout wie „04 - BetrG Genehmigung"
  list.forEach((e,i)=>rows.push([{v:i+1,s:sm.nr,n:true},dcell(e.date),{v:e.category||'',s:sm.text},{v:e.matter||'',s:sm.text},{v:e.wille||'',s:sm.text},{v:stLabel(e.status),s:sm.text},dcell(e.decisionDate),dcell(e.umsetzungDate)]));
  let maxCol=1;
  const body=rows.map((cells,ri)=>{const rn=ri+1;if(!cells.length)return `<row r="${rn}"/>`;maxCol=Math.max(maxCol,cells.length);const cs=cells.map((cell,ci)=>{const obj=(cell&&typeof cell==='object')?cell:{v:cell,s:0};const ref=apColL(ci)+rn;const sAttr=(obj.s!=null)?` s="${obj.s}"`:'';if(obj.n){if(obj.v===''||obj.v==null)return `<c r="${ref}"${sAttr}/>`;return `<c r="${ref}"${sAttr}><v>${obj.v}</v></c>`;}const val=String(obj.v==null?'':obj.v);if(val===''&&obj.s==null)return '';if(val==='')return `<c r="${ref}"${sAttr}/>`;return `<c r="${ref}"${sAttr} t="inlineStr"><is><t xml:space="preserve">${apXesc(val)}</t></is></c>`;}).join('');return `<row r="${rn}">${cs}</row>`;}).join('');
  const dim=`A1:${apColL(maxCol-1)}${rows.length}`;
  // Dropdowns (vorgegebene Daten) referenzieren das Blatt „Daten": Art (Spalte C), Wille (E), Status (F).
  const dv='<dataValidations count="3">'+
    `<dataValidation type="list" allowBlank="1" showInputMessage="1" showErrorMessage="1" sqref="C5:C1000"><formula1>Daten!$A$1:$A$${CATS.length}</formula1></dataValidation>`+
    `<dataValidation type="list" allowBlank="1" showInputMessage="1" showErrorMessage="1" sqref="E5:E1000"><formula1>Daten!$C$1:$C$${WILLE.filter(Boolean).length}</formula1></dataValidation>`+
    `<dataValidation type="list" allowBlank="1" showInputMessage="1" showErrorMessage="1" sqref="F5:F1000"><formula1>Daten!$B$1:$B$${STATES.length}</formula1></dataValidation>`+
    '</dataValidations>';
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'+
    `<dimension ref="${dim}"/><sheetViews><sheetView workbookViewId="0"/></sheetViews>`+
    '<sheetFormatPr defaultRowHeight="15"/>'+
    '<cols><col min="1" max="1" width="7.17"/><col min="2" max="2" width="15"/><col min="3" max="3" width="63.33"/><col min="4" max="4" width="50"/><col min="5" max="5" width="28.33"/><col min="6" max="6" width="18.33"/><col min="7" max="8" width="15"/></cols>'+
    `<sheetData>${body}</sheetData>${dv}</worksheet>`;
}
// Genehmigungen (#29 Ansatz B): in die kuratierte „04 - BetrG Genehmigung"-Struktur füllen (x14-Dropdowns
// Art/Wille/Status C/E/F bleiben erhalten). Spalten A-H = Nr|Antragsdatum|Art|Vorgang/Details|Wille|Status|
// Beschluss am|Umsetzung am (deckungsgleich mit den kuratierten Kopfzeilen). Fällt auf das Alt-Verhalten zurück.
window.__apInjectSheet=function(entries){
  try{
    if(typeof window.__fillCuratedSheet==='function'){
      const list=sorted().slice().reverse();
      // Datumsspalten (B/G/H) als deutsch formatierter Text, da die kuratierte Datenzeile für diese Spalten
      // keinen Datumsstil vorgibt (sonst würde die Datums-Seriennummer roh angezeigt, z.B. 46037).
      const de=iso=>{try{return iso?((typeof fmtDEDate==='function')?fmtDEDate(iso):String(iso)):'';}catch(_e){return '';}};
      const rows=list.map((e,i)=>[
        {v:i+1,n:true},
        {v:de(e.date)},
        {v:e.category||''},
        {v:e.matter||''},
        {v:e.wille||''},
        {v:stLabel(e.status)},
        {v:de(e.decisionDate)},
        {v:de(e.umsetzungDate)}
      ]);
      const stand=(typeof apSubheadline==='function'?apSubheadline():('Stand: '+new Date().toLocaleDateString('de-DE')));
      if(window.__fillCuratedSheet(entries,{matchKey:'genehmig',headerLastRow:4,firstDataRow:5,rows,fixedCells:[{ref:'A2',v:stand}]}))return true;
    }
  }catch(e){try{console.error('Genehmigungs-Fill fehlgeschlagen',e)}catch(_e){}}
  return window.__apInjectSheetLegacy(entries);
};
window.__apInjectSheetLegacy=function(entries){
  try{
    const dec=new TextDecoder(),enc=new TextEncoder();
    const findE=name=>entries.find(x=>x.name===name);
    const wbE=findE('xl/workbook.xml'),relE=findE('xl/_rels/workbook.xml.rels'),ctE=findE('[Content_Types].xml');
    if(!wbE||!relE||!ctE)return false;
    let wb=dec.decode(wbE.data),rel=dec.decode(relE.data),ct=dec.decode(ctE.data);
    let partPath='';
    // Vorhandenes Genehmigungs-Blatt fuzzy suchen (deckt „04 - BetrG Genehmigung" wie ältere Namen ab),
    // damit kein Doppelblatt entsteht.
    let existing=null;for(const m of wb.matchAll(/<sheet\b[^>]*\/>/g)){const nm=(m[0].match(/name="([^"]*)"/)||[])[1]||'';if(norm(nm).includes('genehmig')){existing=m;break;}}
    if(existing){const ridM=existing[0].match(/r:id="([^"]+)"/);if(ridM){const relM=rel.match(new RegExp('<Relationship\\b[^>]*\\bId="'+ridM[1].replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'"[^>]*/>'));if(relM){const tM=relM[0].match(/Target="([^"]+)"/);if(tM)partPath='xl/'+tM[1].replace(/^\//,'').replace(/^xl\//,'');}}}
    if(!partPath){
      if(!/<\/sheets>/.test(wb)||!/<\/Relationships>/.test(rel)||!/<\/Types>/.test(ct))return false;
      let maxRid=0;for(const m of rel.matchAll(/Id="rId(\d+)"/g))maxRid=Math.max(maxRid,+m[1]);
      let maxSid=0;for(const m of wb.matchAll(/sheetId="(\d+)"/g))maxSid=Math.max(maxSid,+m[1]);
      const rid='rId'+(maxRid+1);let n=0;do{n++;partPath='xl/worksheets/sheetGenehmigung'+n+'.xml';}while(entries.some(x=>x.name===partPath));
      wb=wb.replace('</sheets>',`<sheet name="${apXesc(AP_SHEET)}" sheetId="${maxSid+1}" r:id="${rid}"/></sheets>`);
      rel=rel.replace('</Relationships>',`<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/${partPath.split('/').pop()}"/></Relationships>`);
      ct=ct.replace('</Types>',`<Override PartName="/${partPath}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`);
      wbE.data=enc.encode(wb);relE.data=enc.encode(rel);ctE.data=enc.encode(ct);
    }
    // Stil-Indizes aus dem vorhandenen Vorlagenblatt übernehmen, damit die injizierte Tabelle exakt wie
    // „04 - BetrG Genehmigung" aussieht (die Indizes verweisen auf die styles.xml der Stammdaten-Mappe).
    const partE=findE(partPath);
    let sm;
    if(partE){try{const cur=dec.decode(partE.data);const sOf=(rowN,col)=>{const rm=cur.match(new RegExp('<row r="'+rowN+'"[^>]*>[\\s\\S]*?</row>'));if(!rm)return null;const cm=rm[0].match(new RegExp('<c r="'+col+rowN+'"[^>]*\\bs="(\\d+)"'));return cm?+cm[1]:null;};
      const title=sOf(1,'A'),sub=sOf(2,'A'),head=sOf(4,'A'),nr=sOf(5,'A'),date=sOf(5,'B'),text=sOf(5,'C');
      if(head!=null)sm={title:title!=null?title:head,sub:sub!=null?sub:0,head,nr:nr!=null?nr:head,date:date!=null?date:head,text:text!=null?text:head};
    }catch(_e){}}
    const sheetXml=apSheetXml(sm);
    if(partE)partE.data=enc.encode(sheetXml);else entries.push({name:partPath,data:enc.encode(sheetXml)});
    return true;
  }catch(e){try{console.error('Genehmigungs-Blatt-Injektion fehlgeschlagen',e)}catch(_e){}return false;}
};
// Import-Rücklesung: dedupliziert (category|matter|Beschlussdatum) angehängt, dt. Datum → ISO.
async function apReadSheet(book){
  try{
    if(!book||!Array.isArray(book.sheets))return;
    const sh=book.sheets.find(s=>norm(s.name)===norm(AP_SHEET));if(!sh)return;
    let rows;try{rows=await XLSX.sheet(book,sh);}catch(_e){return;}
    if(!rows||!rows.length)return;
    const cell=(r,c)=>String((rows[r]&&rows[r][c])!=null?rows[r][c]:'').trim();
    // Kopfzeile finden (Zeile mit „Nr." in Spalte A und „Art" irgendwo) – deckt altes wie neues Layout ab.
    let hr=-1;for(let r=0;r<rows.length;r++){const h=(rows[r]||[]).map(x=>norm(String(x==null?'':x)));if(h[0]==='nr'&&h.some(x=>x==='art')){hr=r;break;}}
    if(hr<0)return;
    // Spalten anhand der Kopf-Beschriftungen zuordnen (neues Muster: Nr./Antragsdatum/Art/Vorgang/Wille/Status/Beschluss/Umsetzung).
    const H=(rows[hr]||[]).map(x=>norm(String(x==null?'':x)));
    const findCol=pred=>{for(let i=0;i<H.length;i++)if(pred(H[i]))return i;return -1;};
    let cDate=findCol(h=>h.includes('antrag')),cArt=findCol(h=>h==='art'),cMatter=findCol(h=>h.includes('vorgang')||h.includes('details')),cWille=findCol(h=>h.includes('wille')),cStatus=findCol(h=>h.includes('status')),cBeschl=findCol(h=>h.includes('beschluss')),cUms=findCol(h=>h.includes('umsetzung'));
    if(cArt<0)cArt=2;if(cMatter<0)cMatter=3;if(cWille<0)cWille=4;if(cStatus<0)cStatus=5;if(cBeschl<0)cBeschl=6;if(cUms<0)cUms=7;
    const iso=v=>{v=String(v||'').trim();const de=/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(v);if(de)return `${de[3]}-${de[2].padStart(2,'0')}-${de[1].padStart(2,'0')}`;const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(v);return m?m[0]:'';};
    const stKey=lbl=>{const f=STATES.find(s=>norm(s[1])===norm(lbl)||norm(s[0])===norm(lbl));return f?f[0]:'erwogen';};
    const list=apData();
    for(let r=hr+1;r<rows.length;r++){
      const cat=cell(r,cArt),matter=cell(r,cMatter);if(!cat&&!matter&&!cell(r,cWille)&&!cell(r,cBeschl)&&!cell(r,cUms))continue;
      const key=(cat+'|'+matter+'|'+iso(cell(r,cBeschl))).toLowerCase();
      if(list.some(e=>((e.category||'')+'|'+(e.matter||'')+'|'+(e.decisionDate||'')).toLowerCase()===key))continue;
      list.push({id:nid(),date:(cDate>=0?iso(cell(r,cDate)):'')||todayIso(),category:cat,matter,wille:WILLE.includes(cell(r,cWille))?cell(r,cWille):'',status:stKey(cell(r,cStatus)),decisionDate:iso(cell(r,cBeschl)),umsetzungDate:iso(cell(r,cUms)),note:''});
    }
    try{saveState();}catch(_e){}
  }catch(_e){}
}
(function(){try{const base=window.importMaster;if(typeof base==='function'){window.importMaster=async function(){const r=await base.apply(this,arguments);try{await apReadSheet(parsedMasterArchive);}catch(_e){}return r;};try{importMaster=window.importMaster;}catch(_e){}}}catch(_e){}})();
function safe(t){return (typeof pdfSafeText==='function')?pdfSafeText(String(t==null?'':t)):String(t==null?'':t)}
function stLabel(s){const f=STATES.find(x=>x[0]===s);return f?f[1]:(s||'')}
async function buildPdf(){
  const pdf=await PDFLib.PDFDocument.create();
  const reg=await pdf.embedFont(PDFLib.StandardFonts.Helvetica);
  const bold=await pdf.embedFont(PDFLib.StandardFonts.HelveticaBold);
  const W=841.89,H=595.28,mx=40,mb=44;
  const cols=[{k:'date',l:'Antrag',w:56},{k:'cat',l:'Art des Geschäfts',w:150},{k:'matter',l:'Vorgang / Details',w:0},{k:'wille',l:'Wille',w:140},{k:'status',l:'Status',w:84},{k:'dec',l:'Beschluss',w:58},{k:'ums',l:'Umsetzung',w:58}];
  const used=cols.reduce((s,c)=>s+c.w,0);cols[2].w=(W-2*mx)-used;
  let page,y;const blue=PDFLib.rgb(0.12,0.31,0.47),ink=PDFLib.rgb(0.1,0.15,0.2);
  const tw=(t,f,s)=>f.widthOfTextAtSize(safe(t),s);
  function cell(t,x,yy,f,s){page.drawText(safe(t),{x,y:yy,size:s,font:f,color:ink})}
  function wrap2(t,w,f,s){
    t=safe(t);const words=t.split(/\s+/).filter(Boolean);let cur='',out=[];
    words.forEach(word=>{let trial=cur?cur+' '+word:word;if(tw(trial,f,s)>w&&cur){out.push(cur);cur=word;}else cur=trial;});
    if(cur)out.push(cur);if(!out.length)out=[''];
    out=out.slice(0,2);
    if(out.length===2)while(out[1].length>1&&tw(out[1],f,s)>w)out[1]=out[1].slice(0,-1);
    return out;
  }
  function apDob(){const p=(state.caseData&&state.caseData.person)||{};const b=p.birthDate;if(!b)return '';const s=(typeof fmtDEDate==='function')?fmtDEDate(b):String(b);return s?` (*${s})`:'';}
  function apOffice(){try{if(typeof officeCompany==='function'&&officeCompany())return officeCompany();}catch(_e){}try{if(typeof OFFICE!=='undefined'&&OFFICE&&OFFICE.name)return String(OFFICE.name);}catch(_e){}return '';}
  function head(){page.drawText(safe('Betreuungsgerichtliche Genehmigungen'),{x:mx,y:H-46,size:15,font:bold,color:blue});const care=(state.caseData&&state.caseData.care)||{};const sub=[personName()+apDob(),care.courtName||'',care.fileNumber||''].filter(Boolean).join(' · ');if(sub)page.drawText(safe(sub),{x:mx,y:H-64,size:10.5,font:reg,color:PDFLib.rgb(0.25,0.32,0.4)});}
  // Fußzeile wie beim Notfall-Infoblatt: „Stand: DD.MM.YYYY · <Büro>" unten auf jeder Seite.
  function foot(){const office=apOffice();const t='Stand: '+new Date().toLocaleDateString('de-DE')+(office?' · '+office:'');page.drawText(safe(t),{x:mx,y:24,size:8.5,font:reg,color:PDFLib.rgb(0.5,0.55,0.6)});}
  function thead(yy){page.drawRectangle({x:mx,y:yy-3,width:W-2*mx,height:15,color:blue});let x=mx+3;cols.forEach(c=>{page.drawText(safe(c.l),{x,y:yy,size:8.5,font:bold,color:PDFLib.rgb(1,1,1)});x+=c.w;});}
  function newPage(first){page=pdf.addPage([W,H]);y=first?H-84:H-46;if(first)head();thead(y);y-=18;foot();}
  newPage(true);
  sorted().forEach(e=>{
    const cells={date:deIso(e.date),cat:e.category||'',matter:e.matter||'',wille:e.wille||'',status:stLabel(e.status),dec:deIso(e.decisionDate),ums:deIso(e.umsetzungDate)};
    const lines=cols.map(c=>wrap2(cells[c.k]||'',c.w-5,reg,8.5));
    const rowH=Math.max(14,lines.reduce((m,l)=>Math.max(m,l.length),1)*10+3);
    if(y<mb+rowH)newPage(false);
    let x=mx+3;
    cols.forEach((c,ci)=>{lines[ci].forEach((ln,li)=>cell(ln,x,y-(li*10),reg,8.5));x+=c.w;});
    y-=rowH;
  });
  if(!apData().length){cell('Keine Genehmigungsvorgänge erfasst.',mx+3,y,reg,10);}
  return await pdf.save();
}
function download(bytes,name){try{const blob=new Blob([bytes],{type:'application/pdf'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;a.__fnFinal=true;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(url);a.remove()},120);}catch(_e){toast('Download fehlgeschlagen.')}}
window.__apPdf=async function(){
  if(!apData().length){toast('Keine Genehmigungsvorgänge vorhanden.');return}
  try{const bytes=await buildPdf();let fn='';try{if(typeof window.__fnTplName==='function')fn=window.__fnTplName('genehmigungenPdf',{});}catch(_e){}const fallback=[fileTimestamp(),personName()||'', 'Genehmigungen'].filter(Boolean).join(' ');download(bytes,(fn||fallback)+'.pdf');}catch(e){console.error(e);toast('PDF konnte nicht erzeugt werden.')}
};
// Übersicht als eigenständige Excel-Datei (Nutzerwunsch): minimale Arbeitsmappe mit genau dem
// Genehmigungen-Blatt (gleiche Spalten + Dropdowns wie das Stammdaten-Backup).
window.__apExcel=function(){
  if(!apData().length){toast('Keine Genehmigungsvorgänge vorhanden.');return}
  try{
    const enc=new TextEncoder();
    const NS_CT='http://schemas.openxmlformats.org/package/2006/content-types';
    const NS_R='http://schemas.openxmlformats.org/package/2006/relationships';
    const ct='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+
      `<Types xmlns="${NS_CT}"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>`+
      '<Default Extension="xml" ContentType="application/xml"/>'+
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'+
      '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'+
      '<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'+
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>';
    const rels='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+
      `<Relationships xmlns="${NS_R}"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;
    const wb='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'+
      '<sheets><sheet name="Genehmigungen" sheetId="1" r:id="rId1"/><sheet name="Daten" sheetId="2" state="hidden" r:id="rId2"/></sheets></workbook>';
    const wbRels='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+
      `<Relationships xmlns="${NS_R}"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;
    const entries=[
      {name:'[Content_Types].xml',data:enc.encode(ct)},
      {name:'_rels/.rels',data:enc.encode(rels)},
      {name:'xl/workbook.xml',data:enc.encode(wb)},
      {name:'xl/_rels/workbook.xml.rels',data:enc.encode(wbRels)},
      {name:'xl/styles.xml',data:enc.encode(apStylesXml())},
      {name:'xl/worksheets/sheet1.xml',data:enc.encode(apSheetXml())},
      {name:'xl/worksheets/sheet2.xml',data:enc.encode(apDatenSheetXml())}
    ];
    const bytes=(window.phase4ZipStore||phase4ZipStore)(entries);
    let fn='';try{if(typeof window.__fnTplName==='function')fn=window.__fnTplName('genehmigungenXlsx',{});}catch(_e){}
    const fallback=[fileTimestamp(),personName()||'', 'Genehmigungen'].filter(Boolean).join(' ');
    const fname=(fn||fallback)+'.xlsx';
    const blob=new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
    const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=fname;a.__fnFinal=true;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(url);a.remove()},150);
    toast('Excel-Übersicht erstellt.');
  }catch(e){console.error(e);toast('Excel konnte nicht erzeugt werden.');}
};
// Übernahme aus dem Posteingang (Nutzerwunsch): legt einen Genehmigungsvorgang mit Status
// „beabsichtigt / Entwurf" an (Art/Vorgang/KI-Einschätzung als Notiz) für den aktuell geöffneten Fall.
window.__apImportFromInbox=function(data){
  try{
    if(!data)return false;
    const note=('Aus Posteingang übernommen. '+(String(data.reason||'').trim()?('Einschätzung der KI: '+String(data.reason).trim()):'')).trim();
    const e={id:nid(),date:todayIso(),category:String(data.art||'').trim(),matter:String(data.vorgang||'').trim(),wille:'',status:(STATES.some(x=>x[0]===String(data.status||''))?String(data.status):'beabsichtigt'),decisionDate:'',umsetzungDate:'',note};
    apData().push(e);Promise.resolve(apAutoDokuV168(e)).catch(()=>{});
    saveState();
    try{refreshApprovalsIndicator();}catch(_e){}
    return true;
  }catch(e){console.error(e);return false;}
};
// Posteingang-Zugriff auf bestehende Vorgänge des GEÖFFNETEN Falls (Ändern/Löschen OHNE confirm()).
window.__apListForInbox=function(){try{return apData().map(e=>({id:e.id,category:e.category||'',matter:e.matter||'',date:e.date||'',status:e.status||''}));}catch(_e){return [];}};
window.__apUpdateFromInbox=function(id,patch){try{const e=find(id);if(!e)return false;Object.assign(e,patch||{});saveState();Promise.resolve(apAutoDokuV168(e)).catch(()=>{});render();try{refreshApprovalsIndicator();}catch(_x){}return true;}catch(_e){return false;}};
window.__apDeleteFromInbox=function(id){try{const list=apData();const i=list.findIndex(e=>e.id===id);if(i<0)return false;list.splice(i,1);saveState();render();try{refreshApprovalsIndicator();}catch(_x){}return true;}catch(_e){return false;}};
window.__gdpApprovalGet=async id=>apData().find(item=>String(item&&item.id)===String(id))||null;
window.__gdpApprovalList=async sourceId=>apData().filter(item=>
  String(item&&item.sourceModule||'')==='goalDecisionPlanning'&&String(item&&item.sourceId||'')===String(sourceId)
);
window.__gdpApprovalDelete=async id=>window.__apDeleteFromInbox(id);
function triggerHTML(){return `<button type="button" class="service-accounts-btn no-print" data-approvals-menu onclick="window.openApprovalsModal()"><span style="display:flex;align-items:center;gap:9px"><span class="nav-icon-svg"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg></span><span>Genehmigungen</span></span> <span class="ai-status-indicator" data-approvals-count title="Offene Genehmigungen"></span></button>`}
function install(){document.querySelectorAll('.sidebar-bottom').forEach(box=>{if(box.querySelector('[data-approvals-menu]'))return;box.insertAdjacentHTML('beforeend',triggerHTML())})}
// Menü-Indikator: Anzahl OFFENER Genehmigungen nur am Eintrag „Genehmigungen".
// Der Gruppenkopf „Fallakte" wird von der Fallübersicht mit offenen Wiedervorlagen versorgt.
function refreshApprovalsIndicator(){
  let open=0;
  try{open=(apData()||[]).filter(a=>a&&!AP_CLOSED.includes(a.status||'erwogen')).length;}catch(_e){open=0;}
  // Genehmigungen-Eintrag: IMMER sichtbar – neutraler Punkt „•", wenn keine Genehmigung offen ist.
  document.querySelectorAll('[data-approvals-count]').forEach(el=>{
    el.className='ai-status-indicator';
    el.textContent=open?String(open):'•';
    el.title=open?(open+' offene Genehmigung'+(open===1?'':'en')):'Keine offene Genehmigung';
  });
}
window.__refreshApprovalsIndicator=refreshApprovalsIndicator;
const _apRenderBase=render;
render=function(){_apRenderBase();try{refreshApprovalsIndicator();}catch(_e){}};
window.addEventListener('appLoginReady',install);
window.addEventListener('appLoginReady',()=>{try{refreshApprovalsIndicator();}catch(_e){}});
setTimeout(install,760);
setInterval(refreshApprovalsIndicator,2000);
setTimeout(refreshApprovalsIndicator,1200);

let apMobile=null;
function apMobileRender(){const C=window.__mobileCompletion;if(!C?.active())return false;
 const fields=[{section:'Antrag',key:'date',label:'Antragsdatum',type:'date'},{key:'category',label:'Art des Geschäfts',combo:'apCats'},{key:'matter',label:'Vorgang / Details',type:'textarea'},{key:'wille',label:'Wille der betroffenen Person',options:WILLE},{section:'Entscheidung und Umsetzung',key:'status',label:'Status',options:STATES},{key:'decisionDate',label:'Beschluss am',type:'date'},{key:'umsetzungDate',label:'Umsetzung am',type:'date'},{key:'note',label:'KI-Einschätzung / Notiz',type:'textarea'}];
 if(!apMobile)apMobile=C.collection({id:'approvals',title:'Genehmigungen',marker:'ap-mobile',tabs:[{label:'Alle',key:'closed',value:''},{label:'Laufend',key:'closed',value:'open'},{label:'Abgeschlossen',key:'closed',value:'closed'}],subtitle:personName,records:()=>sorted().map(r=>({id:r.id,raw:r,title:r.matter||r.category||'Genehmigung',meta:[r.category,STATES.find(s=>s[0]===r.status)?.[1]||r.status,deIso(r.date)].filter(Boolean).join(' · '),preview:r.note,entries:fields.filter(f=>f.key).map(f=>[f.label,f.key==='status'?STATES.find(s=>s[0]===r.status)?.[1]:r[f.key]])})),filters:[{key:'status',label:'Status',options:STATES,match:(r,v)=>r.raw.status===v},{key:'category',label:'Art des Geschäfts',options:()=>[...new Set([...CATS,...apData().map(r=>r.category).filter(Boolean)])],match:(r,v)=>r.raw.category===v},{key:'closed',label:'Bearbeitungsstand',options:[['open','Laufend'],['closed','Abgeschlossen']],match:(r,v)=>AP_CLOSED.includes(r.raw.status)===(v==='closed')},{key:'will',label:'Wille',options:WILLE.filter(Boolean),match:(r,v)=>r.raw.wille===v}],
 createLabel:'Genehmigung erfassen',create:api=>api.edit(null,{title:'Neue Genehmigung',fields,values:{date:todayIso(),status:'erwogen'},commit:v=>window.__apQuickCreate(v)}),edit:r=>({title:'Genehmigung bearbeiten',fields,values:r.raw,commit:v=>{Object.assign(find(r.id),v);saveState();Promise.resolve(apAutoDokuV168(find(r.id))).catch(()=>{})}}),actions:(r,api)=>[{label:'Zum Dokument',icon:'file',onClick:()=>window.__apToDoc(r.id)},{label:'Löschen',onClick:()=>{window.__apDelete(r.id);if(!find(r.id))api.list()}}],tools:()=>{const src=document.createElement('div');src.innerHTML=bodyHTML();return[src.querySelector('.hi-switcher'),src.querySelector('.ap-ai-upload'),{label:'Übersicht als PDF',onClick:()=>window.__apPdf()},{label:'Übersicht als Excel',onClick:()=>window.__apExcel()}]}});
 return apMobile.render();}
})();
