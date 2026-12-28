
(function(){
'use strict';
/* Block 3 (Nutzerwunsch): großer, geführter Fallabschluss (Outtake). Vollbild-Assistent (wie Intake,
   in Rot) aus dem Submenü „Fallorganisation". Führt durch: Abschlussgrund/Enddatum → Schlussbericht +
   Schlussrechnungslegung (§ 1872 BGB) → Prüfung offener Punkte (Fristen/Genehmigungen/Rechnungen/
   Vermögen) → Herausgabe (§ 1872 Abs. 2/3) → Übergabepaket (ZIP) → Archivierung. */
function esc(s){return window.esc?window.esc(s==null?'':String(s)):String(s==null?'':s)}
function att(s){return window.escAttr?window.escAttr(s==null?'':String(s)):String(s==null?'':s)}
function sanitize(s){return String(s||'').replace(/[\\/:*?"<>|]+/g,' ').replace(/\s+/g,' ').trim()}
function fullNm(){try{return (typeof fullName==='function'?fullName():'')||'Fall'}catch(_e){return 'Fall'}}
// state ist ein top-level let (lexikalisch-global, NICHT window.state) - der frühere
// window.state-Guard lieferte daher IMMER {} und der Offene-Punkte-Schritt sah nie Falldaten.
function cd(){try{return (state&&state.caseData)||{}}catch(_e){return {}}}

const CO={step:0,reason:'',endDate:'',recipient:'',recipientType:'',checks:{},ack:{},draftId:'',docPlan:[],maxStep:0,retCal:true,retYears:10,retEventId:''};
/* Zwischenstand-Persistenz wie beim Fallbeginn (Nutzerwunsch 2026-07-17): online im geteilten
   Server-JSON-Speicher (/api/office-json/case_outtakes), lokal in der Büroorga-JSON
   (bueroLocal.caseOuttakes). Die Lade-/Lösch-/Fortsetzen-Handler sind bewusst auf window exponiert:
   die gemeinsame Startbildschirm-Liste (__ciRenderStartList im Intake-Block) zeigt beide Läufe. */
function coOnline(){return window.__appMode==='online';}
window.__coStoreLoad=async function(strict){
  if(coOnline()){try{const r=await fetch('/api/office-json/case_outtakes',{credentials:'same-origin'});if(r.ok){const d=await r.json();return Array.isArray(d.data&&d.data.entries)?d.data.entries:[];}throw new Error('Gespeicherte Läufe konnten nicht geladen werden (HTTP '+r.status+').');}catch(error){if(strict)throw error;}return [];}
  window.bueroLocal=window.bueroLocal||{};return Array.isArray(window.bueroLocal.caseOuttakes)?window.bueroLocal.caseOuttakes:[];
};
async function coStoreSave(list){
  if(coOnline()){const r=await fetch('/api/office-json/case_outtakes',{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({data:{entries:list}})});if(!r.ok)throw new Error('Fallabschluss konnte nicht gespeichert werden (HTTP '+r.status+').');return;}
  window.bueroLocal=window.bueroLocal||{};window.bueroLocal.caseOuttakes=list;try{window.saveBueroLocal()}catch(_e){}
}
let coSaveTimer=null,coPendingSave=null,coSaveQueue=Promise.resolve();
// Snapshot before any await; serialize read/modify/write so overlapping saves cannot lose a run.
function coSaveDraft(fertig,force){
  if(!CO.draftId){if(!force&&!CO.reason&&!CO.endDate&&CO.step===0&&!fertig)return;CO.draftId='co-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,7);}
  clearTimeout(coSaveTimer);
  const entry=JSON.parse(JSON.stringify({id:CO.draftId,label:CO.caseLabel||fullNm()||'Fall',status:fertig?'abgeschlossen':'offen',updatedAt:new Date().toISOString(),
        state:{caseId:CO.caseId||coActiveCaseRef().caseId,step:CO.step,reason:CO.reason,endDate:CO.endDate,recipient:CO.recipient,recipientType:CO.recipientType,settlementMode:CO.settlementMode,recAddr:CO.recAddr||{},checks:CO.checks,ack:CO.ack||{},docPlan:CO.docPlan||[],docSeeded:!!CO.docSeeded,maxStep:Math.max(CO.maxStep||0,CO.step),retCal:CO.retCal!==false,retYears:Number(CO.retYears)||10,retEventId:CO.retEventId||''}}));
  const enqueue=job=>{const task=coSaveQueue.catch(()=>{}).then(async()=>{
    const list=(await window.__coStoreLoad(true)).slice(),i=list.findIndex(x=>x&&x.id===job.id);
    if(i>=0&&list[i].status==='abgeschlossen'&&job.status!=='abgeschlossen')job.status='abgeschlossen';
    if(i>=0)list[i]=job;else list.unshift(job);
    await coStoreSave(list);
    try{window.__ciRenderStartList&&window.__ciRenderStartList();}catch(_e){}
    return true;
  });coSaveQueue=task;return task;};
  const background=job=>enqueue(job).catch(error=>{window.__desktopCaseWizard?.saveStatus('co',job.id,'error');toast('Zwischenstand konnte nicht gespeichert werden: '+error.message);}).then(ok=>{if(ok)window.__desktopCaseWizard?.saveStatus('co',job.id,'saved');});
  if(coPendingSave&&coPendingSave.id!==entry.id)background(coPendingSave);
  coPendingSave=null;
  window.__desktopCaseWizard?.saveStatus('co',entry.id,'saving');
  if(force)return enqueue(entry).then(ok=>{window.__desktopCaseWizard?.saveStatus('co',entry.id,'saved');return ok;},error=>{window.__desktopCaseWizard?.saveStatus('co',entry.id,'error');throw error;});
  coPendingSave=entry;
  coSaveTimer=setTimeout(()=>{const job=coPendingSave;coPendingSave=null;if(job)background(job);},400);
}
function coMobileCapture(){
  if(!document.getElementById('coOverlay')?.classList.contains('ci-open'))return;
  for(const [id,key] of [['coReason','reason'],['coEnd','endDate'],['coSettle','settlementMode']]){const el=document.getElementById(id);if(el)CO[key]=el.value;}
  if(document.getElementById('coRec'))coCaptureHand();
}
window.__coSaveNow=async function(){try{coMobileCapture();window.__mobileCaseWizard?.captureDocument();await coSaveDraft(false,true);toast('Zwischenstand des Fallabschlusses gespeichert.');return true;}catch(error){toast('Speichern fehlgeschlagen: '+error.message);return false;}};
// Gespeicherte Läufe direkt auf der Modul-Startseite (Schritt 1 des Outtake).
window.__coRenderSavedInline=async function(){
  const box=document.getElementById('coSavedInline');if(!box)return;
  try{
    const list=await window.__coStoreLoad();
    if(!Array.isArray(list)||!list.length){box.innerHTML='';return;}
    const zeile=e=>`<div style="display:flex;align-items:center;gap:10px;justify-content:space-between;border:1px solid var(--line);border-radius:8px;padding:6px 10px;margin-top:6px;flex-wrap:wrap"><div style="min-width:0"><strong>${esc(e.label||'—')}</strong> <span style="font-size:11px;font-weight:700;border-radius:20px;padding:2px 8px;background:${e.status==='abgeschlossen'?'#e6f2e8;color:#237a3b':'#fdf3e2;color:#a36400'}">${e.status==='abgeschlossen'?'abgeschlossen':'offen'}</span> <span style="font-size:11.5px;color:var(--muted)">${esc(String(e.updatedAt||'').slice(0,10))}</span></div><div class="button-row" style="margin:0"><button type="button" class="btn light" onclick="window.__coResume('${att(e.id)}')">${e.status==='abgeschlossen'?'Ansehen':'Fortsetzen'}</button><button type="button" class="btn light" onclick="window.__coDeleteSaved('${att(e.id)}').then(()=>window.__coRenderSavedInline())">Löschen</button></div></div>`;
    box.innerHTML=`<div class="ci-card" style="margin-bottom:14px"><h2 style="margin-top:0">Gespeicherte Läufe</h2><p class="desc">Zwischenstände und abgeschlossene Fallabschluss-Läufe – zum Fortsetzen oder Nachschlagen.</p>${list.map(zeile).join('')}</div>`;
  }catch(_e){box.innerHTML='';}
};
window.__coResume=async function(id){
  if(CO.draftId&&document.getElementById('coOverlay')?.classList.contains('ci-open')&&await window.__coSaveNow()===false)return false;
  try{window.__docInline?.restore();}catch(_e){}
  const list=await window.__coStoreLoad();const e=list.find(x=>x&&x.id===id);
  if(!e){toast('Gespeicherter Fallabschluss nicht gefunden.');return;}
  const st=e.state||{};
  const current=coActiveCaseRef();
  if(st.caseId&&String(st.caseId)!==current.caseId){
    if(coOnlineMode()&&window.__onlineCaseSync?.open){try{await window.__onlineCaseSync.open(st.caseId,e.label);}catch(error){toast('Fall konnte nicht geöffnet werden: '+error.message);return false;}}
    if(coActiveCaseRef().caseId!==String(st.caseId)){toast('Bitte zuerst den zu diesem Abschluss gehörenden Fall öffnen: '+e.label);return false;}
  }else if(!st.caseId&&e.label&&e.label!==fullNm()) {toast('Dieser ältere Lauf hat keine Fall-ID. Bitte zuerst den zugehörigen Fall öffnen: '+e.label);return false;}
  CO.caseId=coActiveCaseRef().caseId;CO.caseLabel=e.label||fullNm();CO._collapsed={};CO._openTasks=undefined;CO._openEvents=undefined;CO._openInbox=undefined;CO._openInvoices=undefined;CO._openReload=true;CO._editRow=null;CO.ack={};
  CO._docOpen=null;CO.step=Math.min(Math.max(Number(st.step)||0,0),7);CO.reason=st.reason||'';CO.endDate=st.endDate||'';CO.recipient=st.recipient||'';CO.recipientType=st.recipientType||'';CO.settlementMode=st.settlementMode||'rechnung';CO.recAddr=st.recAddr||{};CO.checks=st.checks||{};CO.ack=st.ack||{};CO.draftId=e.id;CO.docPlan=Array.isArray(st.docPlan)?st.docPlan:[];CO.docSeeded=!!st.docSeeded||CO.docPlan.length>0;CO.maxStep=Math.max(Number(st.maxStep)||0,CO.step);
  CO.retCal=st.retCal!==false;CO.retYears=Number(st.retYears)||10;CO.retEventId=st.retEventId||'';
  window.__coBack(CO.step);
};
window.__coDeleteSaved=async function(id){
  if(!confirm('Diesen gespeicherten Fallabschluss-Lauf löschen?'))return false;
  try{
    if(coPendingSave?.id===id){clearTimeout(coSaveTimer);coPendingSave=null;}
    await coSaveQueue.catch(()=>{});
    await coStoreSave((await window.__coStoreLoad(true)).filter(x=>x&&x.id!==id));

    try{window.__ciRenderStartList&&window.__ciRenderStartList();}catch(_e){}
    return true;
  }catch(error){toast('Löschen fehlgeschlagen: '+error.message);return false;}
};
const STEPS=['Abschlussgrund','Offene Punkte','Schlussbericht & -rechnung','Herausgabe','Übergabepaket','Dokumente erstellen & versenden','Archivierung','Zusammenfassung und Abschluss'];
const REASONS=['Tod der betreuten Person','Aufhebung der Betreuung','Betreuerwechsel','Zuständigkeitswechsel','sonstiger Grund'];

function ensureOverlay(){let ov=document.getElementById('coOverlay');if(!ov){ov=document.createElement('div');ov.id='coOverlay';document.body.appendChild(ov);}return ov;}
function stepsHTML(){return `<div class="ci-steps">${STEPS.map((t,i)=>`<div class="ci-step ${i===CO.step?'active':''} ${i<CO.step?'done':''}"><span class="n">${i<CO.step?'✓':(i+1)}</span>${esc(t)}</div>`).join('')}</div>`;}
// DD.MM.YYYY fuer die Kopfzeile.
function coDeDate(v){const t=String(v||'').trim();const m=t.match(/^(\d{4})-(\d{2})-(\d{2})/);return m?(m[3]+'.'+m[2]+'.'+m[1]):t;}
// Kopfzeile "Vorname Nachname (*01.01.1990) - (+01.01.2020) · Amtsgericht (Az.: XXXX) · Grund · 01.01.2020"
function coHeaderSub(){
  const c=cd();const person=c.person||{},care=c.care||{};
  const name=fullNm()||'Fall';
  let kopf=name;
  if(person.birthDate)kopf+=' (*'+coDeDate(person.birthDate)+')';
  if(CO.reason==='Tod der betreuten Person'&&CO.endDate)kopf+=' - (+'+coDeDate(CO.endDate)+')';
  const teile=[kopf];
  if(care.courtName)teile.push(care.courtName+(care.fileNumber?(' (Az.: '+care.fileNumber+')'):''));
  else if(care.fileNumber)teile.push('Az.: '+care.fileNumber);
  if(CO.reason)teile.push(CO.reason);
  if(CO.endDate)teile.push(coDeDate(CO.endDate));
  return teile.join(' · ');
}
function frame(body){
  try{window.__docInline&&window.__docInline.restore();}catch(_e){} // adoptierte Knoten retten
  coSaveDraft();const ov=ensureOverlay();ov.innerHTML=`<div class="ci-head"><h1>Fallabschluss – geführter Outtake</h1><span class="ci-sub">${esc(coHeaderSub())}</span><button class="ci-close" title="Aktuellen Stand speichern – Fortsetzen jederzeit über die Modul-Startseite oder den Startbildschirm" onclick="return window.__coSaveNow()">Zwischenstand speichern</button><button class="ci-close" style="margin-left:0" onclick="return window.__coSaveAndClose()">Speichern und schließen</button></div>${stepsHTML()}<div class="ci-body"><nav class="ci-nav">${coNavHTML()}</nav><div class="ci-panel">${body}</div></div>`;try{window.__docCycleKit&&window.__docCycleKit.navCss();window.__docCycleKit&&window.__docCycleKit.hideReturn();}catch(_e){}ov.classList.add('ci-open');
  window.__mobileCaseWizard?.prepare(ov,{kind:'co',step:CO.step,steps:STEPS,subtitle:coHeaderSub(),draft:CO.draftId,getDraft:()=>CO.draftId,docs:CO.docPlan||[],open:CO._docOpen,capture:coMobileCapture,queueSave:coSaveDraft,save:window.__coSaveNow,close:window.__coClose,go:window.__coNavGo,redraw:()=>window.__coBack(CO.step),collapse:window.__coDocCollapse});
  // Modul-Startseite (Schritt 1) zeigt die gespeicherten Läufe direkt an (Container in renderReason).
  if(CO.step===0){try{window.__coRenderSavedInline&&window.__coRenderSavedInline();}catch(_e){}}
}
function status(id,msg,kind){const el=document.getElementById(id);if(el){el.textContent=msg||'';el.className='ci-status'+(kind?(' '+kind):'');}}

// Schritt 1
function renderReason(){
  frame(`<div id="coSavedInline"></div><div class="ci-card"><h2>1 · Grund und Datum des Abschlusses</h2><p class="desc">Womit endet die Betreuung? Das Enddatum wird in die Stammdaten übernommen (Betreuungsende).</p>
    <div class="ci-grid">
      <div class="ci-fld"><label>Abschlussgrund</label><select id="coReason">${['',...REASONS].map(r=>`<option value="${att(r)}" ${CO.reason===r?'selected':''}>${r||'– bitte wählen –'}</option>`).join('')}</select></div>
      <div class="ci-fld"><label>Betreuungsende am</label><input id="coEnd" type="date" value="${att(CO.endDate||coIsoDate((cd().care&&cd().care.endDate)||''))}"></div>
      <div class="ci-fld"><label>Rechnungslegung zum Abschluss</label><select id="coSettle"><option value="rechnung" ${CO.settlementMode!=='entlastung'?'selected':''}>Schlussrechnungslegung (§ 1872 BGB)</option><option value="entlastung" ${CO.settlementMode==='entlastung'?'selected':''}>Entlastungserklärung statt Rechnungslegung</option></select></div>
    </div>
    <p class="desc" style="margin:2px 0 0;color:#6b7683;font-size:12px">Bestimmt das zweite Schlussdokument in Schritt 3: entweder eine förmliche Schlussrechnungslegung oder – wenn Erben/Berechtigte Entlastung erteilen – eine Entlastungserklärung.</p>
    <div class="ci-foot"><div class="spacer"></div><button class="ci-btn" onclick="window.__coNext1()">Weiter →</button></div></div>`);
}
window.__coNext1=function(){CO.reason=(document.getElementById('coReason')||{}).value||'';CO.endDate=(document.getElementById('coEnd')||{}).value||'';CO.settlementMode=(document.getElementById('coSettle')||{}).value||'rechnung';if(!CO.reason){toast('Bitte einen Abschlussgrund wählen.');return;}CO._openReload=true;CO.step=1;renderOpen();};

// Schritt 2
function renderReports(){
  coSeedDocPlan();coSyncSettlementDoc();
  const reps=(CO.docPlan||[]).filter(d=>d&&d.grp==='report');
  const zweit=CO.settlementMode==='entlastung'?'eine Entlastungserklärung':'eine Schlussrechnungslegung';
  const checklist=reps.map(d=>`<label class="co-check"><input type="checkbox" ${d.done.created?'checked':''} onchange="window.__coRepDone('${att(d.id)}',this.checked)"> ${esc(d.title)} erstellt</label>`).join('');
  frame(`<div class="ci-card"><h2>3 · Schlussbericht &amp; Schlussrechnungslegung (§ 1872 BGB)</h2><p class="desc">Zum Ende der Betreuung sind dem Betreuungsgericht ein Schlussbericht und – bei Vermögenssorge – ${zweit} vorzulegen. Erstellen Sie beide Dokumente unten (Editor → Exportieren &amp; Versenden, mit KI-Bausteinen) und haken Sie oben ab, was erledigt ist.</p>
      ${checklist}
    </div>
    ${coDocCardsHTML(reps)}
    <div class="ci-foot"><button class="ci-btn ghost" onclick="window.__coBack(1)">← Zurück</button><div class="spacer"></div><button class="ci-btn" onclick="window.__coBack(3)">Weiter zur Herausgabe →</button></div>`);
  coBindInlineHost();
}
window.__coRepDone=function(id,v){const d=(CO.docPlan||[]).find(x=>x&&x.id===id);if(d){d.done.created=!!v;coSaveDraft();window.__coBack(CO.step);}};
window.__coChk=function(k,v){CO.checks[k]=v;coSaveDraft();};
window.__coAck=function(tok){CO.ack=CO.ack||{};if(CO.ack[tok])delete CO.ack[tok];else CO.ack[tok]=1;try{coSaveDraft&&coSaveDraft();}catch(_e){}window.__coBack(CO.step);};
window.__coOpen=function(id){try{window.__coClose();if(typeof window.openReport==='function')window.openReport(id);}catch(_e){}};
window.__coGoOpen=function(){window.__coBack(1);};

// Schritt 3: Offene Punkte
function coOnlineMode(){return window.__appMode==='online';}
let coServerCaseRecords=[],coCaseRecordsComplete=false;
function coCaseRecords(){
  const out=(coServerCaseRecords||[]).slice();
  try{const cache=window.__onlineCaseCache;if(cache&&cache.forEach)cache.forEach((c,id)=>out.push({id:String(id),label:String(c&&c.label||'')}));}catch(_e){}
  try{(window.caseRegistry||[]).forEach((e,i)=>out.push({id:String(e&&((e.id||e.caseId||e.key))||('local-'+i)),label:String(e&&(e.label||e.name)||'')}));}catch(_e){}
  return out;
}
async function coRefreshCaseRecords(){
  if(!coOnlineMode()){coCaseRecordsComplete=true;return coCaseRecords();}
  coCaseRecordsComplete=false;
  try{
    const r=await fetch('/api/cases',{credentials:'same-origin'});
    if(r&&r.ok){
      const d=await r.json();
      coServerCaseRecords=(d.cases||[]).filter(c=>!c.archived).map(c=>({id:String(c.id||''),label:String(c.label||'')})).filter(c=>c.id);
      coCaseRecordsComplete=true;
    }
  }catch(_e){}
  return coCaseRecords();
}
function coActiveCaseRef(){
  const id=String(coOnlineMode()?window.__activeServerCaseId:((typeof caseIdentityOf==='function')?caseIdentityOf(state):'')||'');
  const rec=coCaseRecords().find(c=>c.id===id);
  const label=(rec&&rec.label)||((window.caseLabelOf?window.caseLabelOf(state):'')||'');
  return {caseId:id,caseLabel:label};
}
function coCaseMatch(item,ref){
  const itemId=String(item&&item.caseId||'');
  if(itemId)return !!ref.caseId&&itemId===ref.caseId;
  if(coOnlineMode()&&!coCaseRecordsComplete)return false;
  if(typeof window.__caseRefMatches==='function')return window.__caseRefMatches(item,ref.caseId,ref.caseLabel,coCaseRecords());
  const hits=coCaseRecords().filter(c=>c.id&&c.label===ref.caseLabel);
  return !!(ref.caseId&&hits.length===1&&hits[0].id===ref.caseId&&String(item&&item.caseLabel||'')===ref.caseLabel);
}
async function coLoadTasks(ref){
  try{
    if(coOnlineMode()){const r=await fetch('/api/todos',{credentials:'same-origin'});if(!r.ok)throw new Error('Daten konnten nicht geladen werden (HTTP '+r.status+').');const d=await r.json();return (d.todos||[]).filter(t=>t&&!t.done&&coCaseMatch(t,ref));}
    const k=window.TODO_STORAGE_KEY||'betreuungsbuero.todos.v1';const l=JSON.parse(localStorage.getItem(k)||'[]');return l.filter(t=>t&&!t.done&&coCaseMatch(t,ref));
  }catch(error){throw new Error('Offene Punkte konnten nicht vollständig geladen werden: '+error.message);}
}
async function coLoadEvents(ref){
  const now=new Date().toISOString();
  try{
    if(coOnlineMode()){const r=await fetch('/api/calendar/events',{credentials:'same-origin'});if(!r.ok)throw new Error('Daten konnten nicht geladen werden (HTTP '+r.status+').');const d=await r.json();return (d.events||[]).filter(ev=>ev&&coCaseMatch(ev,ref)&&String(ev.startAt||'')>now).sort((a,b)=>String(a.startAt).localeCompare(String(b.startAt)));}
    const k=window.CAL_STORAGE_KEY||'betreuungsbuero.calendarEvents.v1';const l=JSON.parse(localStorage.getItem(k)||'[]');return l.filter(ev=>ev&&coCaseMatch(ev,ref)&&String(ev.startAt||ev.date||'')>now).sort((a,b)=>String(a.startAt||a.date).localeCompare(String(b.startAt||b.date)));
  }catch(error){throw new Error('Offene Punkte konnten nicht vollständig geladen werden: '+error.message);}
}
async function coLoadInbox(ref){
  try{const docs=(typeof window.__inboxDocsGet==='function')?(await window.__inboxDocsGet()):[];return (docs||[]).filter(d=>d&&coCaseMatch(d,ref)&&d.status!=='verarbeitet');}catch(error){throw new Error('Offene Punkte konnten nicht vollständig geladen werden: '+error.message);}
}
async function coLoadInvoices(ref){
  try{
    if(coOnlineMode()){const r=await fetch('/api/invoices',{credentials:'same-origin'});if(!r.ok)throw new Error('Daten konnten nicht geladen werden (HTTP '+r.status+').');const d=await r.json();return (d.invoices||[]).filter(x=>x&&(window.__invoiceOffen?window.__invoiceOffen(x):!x.eingangDatum)&&coCaseMatch(x,ref));}
    const inv=(window.bueroLocal&&window.bueroLocal.invoiceEntries)||[];return inv.filter(x=>x&&!x.eingangDatum&&coCaseMatch(x,ref));
  }catch(error){throw new Error('Offene Punkte konnten nicht vollständig geladen werden: '+error.message);}
}
async function coRequest(url,method,body){
  const r=await fetch(url,{method,credentials:'same-origin',...(body===undefined?{}:{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})});
  if(!r.ok){let message='Änderung nicht gespeichert (HTTP '+r.status+').';try{const d=await r.json();if(d.error)message=d.error;}catch(_e){}throw new Error(message);}return r;
}
function coActionError(error){
  const panel=document.querySelector('#coOverlay.ci-open .ci-panel');if(panel){let box=panel.querySelector('[data-co-error]');if(!box){box=document.createElement('div');box.className='ci-warn';box.dataset.coError='';box.setAttribute('role','alert');panel.prepend(box);}box.textContent=error.message||String(error);}
  toast('Aktion fehlgeschlagen: '+(error.message||error));return false;
}
async function coTodoPatch(id,patch){
  const t=(CO._openTasks||[]).find(x=>x&&String(x.id)===String(id));
  if(coOnlineMode())await coRequest('/api/todos/'+encodeURIComponent(id),'PUT',patch);
  else{const k=window.TODO_STORAGE_KEY||'betreuungsbuero.todos.v1',l=JSON.parse(localStorage.getItem(k)||'[]'),j=l.findIndex(x=>x&&String(x.id)===String(id));if(j<0)throw new Error('Aufgabe nicht mehr vorhanden.');Object.assign(l[j],patch);if('dueAt' in patch)l[j].due=patch.dueAt;localStorage.setItem(k,JSON.stringify(l));}
  if(patch.done===true&&t&&typeof window.createAutoDokuEntry==='function')await window.createAutoDokuEntry({sourceModule:'task',sourceId:String(id),action:'completed',payload:{caseId:window.__activeServerCaseId||'',caseLabel:t.caseLabel||'',date:String(t.dueAt||'').slice(0,10),title:t.title||'',description:t.description||'',dueDate:t.dueAt||''}});
}
async function coTodoDelete(id){
  if(coOnlineMode())await coRequest('/api/todos/'+encodeURIComponent(id),'DELETE');
  else{const k=window.TODO_STORAGE_KEY||'betreuungsbuero.todos.v1';localStorage.setItem(k,JSON.stringify(JSON.parse(localStorage.getItem(k)||'[]').filter(x=>x&&String(x.id)!==String(id))));}
}
async function coEventDelete(id){
  if(coOnlineMode())await coRequest('/api/calendar/events/'+encodeURIComponent(id),'DELETE');
  else{const k=window.CAL_STORAGE_KEY||'betreuungsbuero.calendarEvents.v1';localStorage.setItem(k,JSON.stringify(JSON.parse(localStorage.getItem(k)||'[]').filter(x=>x&&String(x.id)!==String(id))));}
}
async function coEventEdit(id,patch){
  const ev=(CO._openEvents||[]).find(x=>x&&String(x.id)===String(id));if(!ev)throw new Error('Termin nicht mehr vorhanden.');
  const start=new Date(patch.startAt),oldStart=new Date(ev.startAt),end=new Date(ev.endAt);
  if(!Number.isFinite(start.getTime()))throw new Error('Bitte einen gültigen Terminbeginn eingeben.');
  patch.startAt=start.toISOString();
  if(Number.isFinite(end.getTime())&&Number.isFinite(oldStart.getTime())&&end>=oldStart)patch.endAt=new Date(start.getTime()+end.getTime()-oldStart.getTime()).toISOString();
  // PUT preserves the event ID, attachments, recurrence and external calendar linkage.
  if(coOnlineMode())await coRequest('/api/calendar/events/'+encodeURIComponent(id),'PUT',patch);
  else{const k=window.CAL_STORAGE_KEY||'betreuungsbuero.calendarEvents.v1',l=JSON.parse(localStorage.getItem(k)||'[]'),j=l.findIndex(x=>x&&String(x.id)===String(id));if(j<0)throw new Error('Termin nicht mehr vorhanden.');Object.assign(l[j],patch);localStorage.setItem(k,JSON.stringify(l));}
}

let coOpenGeneration=0;
async function renderOpen(){
  const generation=++coOpenGeneration,caseId=coActiveCaseRef().caseId;
  frame('<div class="ci-card" role="status"><h2>Offene Punkte</h2><p>Aufgaben, Termine und Unterlagen werden geladen …</p></div><div class="ci-foot"><button class="ci-btn ghost" onclick="window.__coBack(0)">← Zurück</button></div>');
  await coRefreshCaseRecords();
  const c=cd();const ref=coActiveCaseRef();
  if(CO._openTasks===undefined||CO._openReload){let loaded;try{loaded=await Promise.all([coLoadTasks(ref),coLoadEvents(ref),coLoadInbox(ref),coLoadInvoices(ref)]);}catch(error){if(generation!==coOpenGeneration)return;frame('<div class="ci-card" role="alert"><h2>Offene Punkte nicht vollständig geladen</h2><p class="desc">'+esc(error.message)+'</p><button class="ci-btn" onclick="window.__coBack(1)">Erneut laden</button></div><div class="ci-foot"><button class="ci-btn ghost" onclick="window.__coBack(0)">← Zurück</button></div>');return;}if(generation!==coOpenGeneration||coActiveCaseRef().caseId!==caseId)return;[CO._openTasks,CO._openEvents,CO._openInbox,CO._openInvoices]=loaded;CO._openReload=false;}
  if(generation!==coOpenGeneration||CO.step!==1||coActiveCaseRef().caseId!==caseId||!document.getElementById('coOverlay')?.classList.contains('ci-open'))return;
  CO.ack=CO.ack||{};
  const fr=(c.fristen||[]).map((f,i)=>({f,i})).filter(x=>x.f&&x.f.status!=='erledigt');
  const AP_CLOSED=['abgelehnt','erledigt','nicht_erforderlich'];
  const ap=(c.approvals||[]).map((a,i)=>({a,i})).filter(x=>x.a&&!AP_CLOSED.includes(x.a.status||'erwogen'));
  const hk=(c.handkasse||[]);
  const bestand=hk.reduce((a,b)=>a+((b&&b.type==='einnahme'?1:-1)*(Number(b&&b.amount)||0)),0);
  const ed=CO._editRow||{};
  const isEd=(kind,key)=>ed.kind===kind&&String(ed.key)===String(key);
  const eur=n=>Number(n||0).toFixed(2).replace('.',',')+' €';
  const deDate=v=>((window.__isoToGermanDate&&window.__isoToGermanDate(v))||v||'');
  const coDT=v=>{const m=/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(String(v||''));return m?(m[3]+'.'+m[2]+'.'+m[1]+(m[4]?(' '+m[4]+':'+m[5]):'')):(String(v||''));};
  const btn=(txt,fn,style)=>`<button type="button" onclick="${fn}" style="border:1px solid ${style==='danger'?'#e0b4b4':'#cdd8e2'};background:${style==='danger'?'#fbeeee':'#eef4fb'};color:${style==='danger'?'#9a3b3b':'#2c5a8c'};border-radius:6px;padding:2px 9px;font-size:12px;cursor:pointer;margin-left:6px;white-space:nowrap">${txt}</button>`;
  const sane=v=>String(v==null?'':v).replace(/[^\w.:@#-]/g,'_');
  const tk=(sec,v)=>sec+'#'+sane(v);
  const acked=tok=>!!CO.ack[tok];
  const angeTag=' <span style="color:#2e7d32;font-size:12px;white-space:nowrap">· ✓ angesehen</span>';
  const igBtn=tok=>btn(acked(tok)?'↩ offen':'⊘ ignorieren',"window.__coAck('"+tok+"')");
  const editForm=(kind,key,l1,v1,l2,v2)=>`<div style="flex-basis:100%;margin-top:8px;display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end;background:#f4f8fc;border:1px solid #dbe6f0;border-radius:8px;padding:8px 10px"><label style="font-size:12px;color:#5a6b7a">${l1}<br><input id="coEd1" value="${att(v1)}" style="padding:5px 8px;border:1px solid #cdd8e2;border-radius:6px;min-width:250px"></label><label style="font-size:12px;color:#5a6b7a">${l2}<br><input id="coEd2" value="${att(v2)}" style="padding:5px 8px;border:1px solid #cdd8e2;border-radius:6px;min-width:150px"></label><span>${btn('Speichern',"window.__coEdSave('"+kind+"','"+att(String(key))+"')")}${btn('Abbrechen','window.__coEdCancel()')}</span></div>`;
  const rowHTML=(main,actions,form,dim)=>`<div class="co-open-pt" style="flex-wrap:wrap${dim?';opacity:.6':''}"><span style="flex:1;min-width:0">${main}</span><span style="white-space:nowrap">${actions}</span>${form||''}</div>`;
  const revRow=(tok,main,meta)=>{const a=acked(tok);return `<div class="co-open-pt" style="${a?'opacity:.6;':''}"><span style="flex:1;min-width:0">${main}${a?angeTag:''}</span><span style="display:flex;align-items:center;gap:8px;white-space:nowrap">${meta?`<span style="color:#5a6b7a;font-size:12px;font-variant-numeric:tabular-nums">${meta}</span>`:''}${igBtn(tok)}</span></div>`;};
  const empty=t=>`<div class="co-open-pt" style="color:#5a8a5a">${t}</div>`;
  const meta2=t=>t?` <span style="color:#8794a1">· ${esc(t)}</span>`:'';

  const frRows=fr.length?fr.map(x=>{const t=tk('fristen',x.i),a=acked(t);return rowHTML(
    `<strong>${esc(x.f.title||x.f.category||'Frist')}</strong>${x.f.dueDate?' <span style="color:#8794a1">· fällig '+esc(deDate(x.f.dueDate))+'</span>':''}${a?angeTag:''}`,
    btn('✓ erledigt','window.__coFrDone('+x.i+')')+btn('✎ bearbeiten','window.__coFrEdit('+x.i+')')+igBtn(t)+btn('✕ löschen','window.__coFrDel('+x.i+')','danger'),
    isEd('frist',x.i)?editForm('frist',x.i,'Titel',x.f.title||x.f.category||'','Fällig am (JJJJ-MM-TT)',x.f.dueDate||''):'',a
  );}).join(''):empty('Keine offenen Fristen.');

  const apRows=ap.length?ap.map(x=>{const t=tk('ap',x.i),a=acked(t);return rowHTML(
    `<strong>${esc(x.a.category||x.a.matter||'Genehmigung')}</strong>${x.a.matter&&x.a.category?' <span style="color:#8794a1">· '+esc(x.a.matter)+'</span>':''}${a?angeTag:''}`,
    btn('✓ erledigt','window.__coApDone('+x.i+')')+btn('nicht erforderlich','window.__coApSkip('+x.i+')')+btn('✎ bearbeiten','window.__coApEdit('+x.i+')')+igBtn(t)+btn('✕ löschen','window.__coApDel('+x.i+')','danger'),
    isEd('ap',x.i)?editForm('ap',x.i,'Kategorie',x.a.category||'','Betreff / Sache',x.a.matter||''):'',a
  );}).join(''):empty('Keine schwebenden Genehmigungen.');

  const tasks=CO._openTasks||[];
  const tRows=tasks.length?tasks.map(t0=>{const t=tk('todos',t0.id),a=acked(t);return rowHTML(
    `<strong>${esc(t0.title||t0.text||'Aufgabe')}</strong>${(t0.dueAt||t0.due)?' <span style="color:#8794a1">· fällig '+esc(deDate(t0.dueAt||t0.due))+'</span>':''}${a?angeTag:''}`,
    btn('✓ erledigt',"window.__coTodoDone('"+att(String(t0.id))+"')")+btn('✎ bearbeiten',"window.__coTodoEdit('"+att(String(t0.id))+"')")+igBtn(t)+btn('✕ löschen',"window.__coTodoDel('"+att(String(t0.id))+"')",'danger'),
    isEd('todo',t0.id)?editForm('todo',t0.id,'Titel',t0.title||t0.text||'','Fällig am (JJJJ-MM-TT)',t0.dueAt||t0.due||''):'',a
  );}).join(''):empty('Keine offenen Aufgaben.');

  const evs=CO._openEvents||[];
  const eRows=evs.length?evs.map(ev=>{const t=tk('events',ev.id),a=acked(t);return rowHTML(
    `<strong>${esc(ev.title||'Termin')}</strong>${ev.startAt?' <span style="color:#8794a1">· '+esc(coDT(ev.startAt))+' Uhr</span>':''}${a?angeTag:''}`,
    btn('✎ bearbeiten',"window.__coEvEdit('"+att(String(ev.id))+"')")+igBtn(t)+btn('✕ löschen',"window.__coEvDel('"+att(String(ev.id))+"')",'danger'),
    isEd('event',ev.id)?editForm('event',ev.id,'Titel',ev.title||'','Beginn (JJJJ-MM-TTTHH:MM)',ev.startAt||''):'',a
  );}).join(''):empty('Keine anstehenden Termine.');

  const sd=(c.schuldenregulierung||[]);
  const sdRows=sd.length?sd.map((d,i)=>revRow(tk('schulden',i),`<strong>${esc(d.glaeubiger||'(ohne Gläubiger)')}</strong>${meta2(d.kategorie)}${d.aktenzeichen?meta2('Az. '+d.aktenzeichen):''}${meta2(d.status)}`,d.hauptforderung?eur(d.hauptforderung):'')).join(''):empty('Keine Schulden erfasst.');
  const bk=(c.banks||[]);
  const bkRows=bk.length?bk.map((b,i)=>revRow(tk('banks',i),`<strong>${esc(b.institution||b.bankName||'Konto')}</strong>${meta2(b.type)}${meta2(b.purpose)}`,b.iban?esc(b.iban):'')).join(''):empty('Keine Bankkonten erfasst.');
  const bf=(c.benefits||[]);
  const bfRows=bf.length?bf.map((x,i)=>revRow(tk('benefits',i),`<strong>${esc(x.benefit||x.type||'Leistung')}</strong>${meta2(x.provider)}${x.aktenzeichen?meta2('Az. '+x.aktenzeichen):''}`,(x.amount||x.betrag)?eur(x.amount||x.betrag):'')).join(''):empty('Keine laufenden Sozialleistungen erfasst.');
  const ib=CO._openInbox||[];
  const ibRows=ib.length?ib.map((d,i)=>revRow(tk('inbox',i),`<strong>${esc(d.subject||d.title||d.fileName||'Dokument')}</strong>${d.date?meta2(deDate(d.date)):''}${meta2(d.status)}`,'')).join(''):empty('Keine unbearbeiteten Posteingänge.');
  const inv=CO._openInvoices||[];
  const invRows=inv.length?inv.map((x,i)=>revRow(tk('invoices',i),`<strong>${esc(x.reNummer||'Rechnung')}</strong>${meta2(x.empfaenger)}${x.reDatum?meta2(deDate(x.reDatum)):''}`,(x.summe||x.total||x.gesamtbetrag)?eur(x.summe||x.total||x.gesamtbetrag):'')).join(''):empty('Keine offenen Ausgangsrechnungen.');
  const asItems=(c.assets&&c.assets.begin)||[];
  const asRows=asItems.length?asItems.map((a,i)=>revRow(tk('assets',i),`<strong>${esc(a.description||a.category||'Vermögensposten')}</strong>${meta2(a.institution)}${a.description&&a.category?meta2(a.category):''}`,(a.value||a.betrag)?eur(a.value||a.betrag):'')).join(''):empty('Keine Vermögensposten erfasst.');
  const hkRows=hk.length?('<div style="max-height:150px;overflow:auto;margin-top:6px;border:1px solid #e6edf3;border-radius:8px">'+hk.slice().reverse().slice(0,40).map(b=>`<div style="display:flex;gap:8px;padding:4px 10px;border-bottom:1px solid #f0f4f8;font-size:13px"><span style="color:#8794a1;min-width:78px">${esc(deDate(b.date))}</span><span style="flex:1;min-width:0">${esc(b.text||b.purpose||'')}</span><span style="font-variant-numeric:tabular-nums;color:${b.type==='einnahme'?'#2e7d32':'#a13a3a'}">${b.type==='einnahme'?'+':'−'}${esc(eur(b.amount))}</span></div>`).join('')+'</div>'):'<p class="desc" style="margin:6px 0 0">Keine Kassenbuch-Buchungen erfasst.</p>';

  const frOpen=fr.filter(x=>!acked(tk('fristen',x.i))).length;
  const apOpen=ap.filter(x=>!acked(tk('ap',x.i))).length;
  const tOpen=tasks.filter(t0=>!acked(tk('todos',t0.id))).length;
  const eOpen=evs.filter(ev=>!acked(tk('events',ev.id))).length;
  const sdOpen=sd.filter((d,i)=>!acked(tk('schulden',i))).length;
  const bkOpen=bk.filter((b,i)=>!acked(tk('banks',i))).length;
  const bfOpen=bf.filter((x,i)=>!acked(tk('benefits',i))).length;
  const ibOpen=ib.filter((d,i)=>!acked(tk('inbox',i))).length;
  const invOpen=inv.filter((x,i)=>!acked(tk('invoices',i))).length;
  const asOpen=asItems.filter((a,i)=>!acked(tk('assets',i))).length;
  const hkOpen=hk.length===0?0:(CO.checks.hkAbgleich?0:1);

  const okPill='<span style="background:#e3f3e6;color:#2e7d32;border-radius:10px;padding:1px 9px;font-size:11px;font-weight:600;margin-left:8px">ok</span>';
  const openPill=n=>`<span style="background:#fbeee0;color:#b5651d;border-radius:10px;padding:1px 9px;font-size:11px;font-weight:600;margin-left:8px">${n} offen</span>`;
  const sec=(key,title,open,total,body)=>{const col=!!(CO._collapsed&&CO._collapsed[key]);const cnt=(total===null||total===undefined||total==='')?'':` (${total})`;const pill=(open>0)?openPill(open):okPill;return `<h3 role="button" tabindex="0" aria-expanded="${!col}" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();this.click();}" onclick="window.__coToggleSec('${key}')" style="margin:14px 0 4px;font-size:14px;color:#2c3e50;cursor:pointer;user-select:none;display:flex;align-items:center;gap:6px"><span style="display:inline-block;width:13px;color:#8794a1;font-size:11px">${col?'▶':'▼'}</span>${esc(title)}${cnt}${pill}</h3>${col?'':body}`;};
  const hkCard=`<div class="ci-card" style="margin:0;padding:10px 12px;background:#fafcfe">
        <div style="display:flex;align-items:baseline;gap:10px;flex-wrap:wrap"><span style="color:#5a6b7a;font-size:13px">Rechnerischer Endbestand</span><strong style="font-size:18px;font-variant-numeric:tabular-nums">${esc(eur(bestand))}</strong><span style="color:#8794a1;font-size:12px">· ${hk.length} Buchung(en)</span></div>
        ${hkRows}
        <label class="ci-doc-phase${CO.checks.hkAbgleich?' done':''}" style="display:flex;margin-top:10px"><input type="checkbox" ${CO.checks.hkAbgleich?'checked':''} onclick="window.__coHkCheck(this.checked)"><span>Abgeglichen: Bestand gezählt, Belege vollständig, Endbestand dokumentiert.</span></label>
      </div>`;
  frame(`<div class="ci-card"><h2>2 · Offene Punkte</h2><p class="desc">Offene Vorgänge vor dem Abschluss erledigen oder bewusst dokumentieren. Fristen, Genehmigungen, Aufgaben und Termine kannst du hier direkt erledigen, bearbeiten oder entfernen. Alle übrigen Punkte kannst du mit „⊘ ignorieren" als angesehen abhaken – ein Abschnitt zeigt „ok", sobald nichts mehr offen ist.</p>
      <div style="display:flex;gap:14px;margin:4px 0 2px">
        <button type="button" onclick="window.__coExpandAll()" style="background:none;border:none;color:#2c5a8c;font-size:12px;cursor:pointer;padding:0;text-decoration:underline">Alle aufklappen</button>
        <button type="button" onclick="window.__coCollapseAll()" style="background:none;border:none;color:#2c5a8c;font-size:12px;cursor:pointer;padding:0;text-decoration:underline">Alle zuklappen</button>
      </div>
      ${sec('fristen','Offene Fristen',frOpen,fr.length,frRows)}
      ${sec('ap','Schwebende Genehmigungen',apOpen,ap.length,apRows)}
      ${sec('todos','Offene Aufgaben',tOpen,tasks.length,tRows)}
      ${sec('events','Anstehende Termine',eOpen,evs.length,eRows)}
      ${sec('handkasse','Handkasse / Kassenbuch',hkOpen,null,hkCard)}
      ${sec('schulden','Offene Schulden',sdOpen,sd.length,sdRows)}
      ${sec('banks','Bankkonten',bkOpen,bk.length,bkRows)}
      ${sec('benefits','Laufende Sozialleistungen',bfOpen,bf.length,bfRows)}
      ${sec('inbox','Unbearbeitete Posteingänge',ibOpen,ib.length,ibRows)}
      ${sec('invoices','Offene Ausgangsrechnungen',invOpen,inv.length,invRows)}
      ${sec('assets','Vermögensposten (zu übergeben)',asOpen,asItems.length,asRows)}
    <div class="ci-foot"><button class="ci-btn ghost" onclick="window.__coBack(0)">← Zurück</button><div class="spacer"></div><button class="ci-btn" onclick="window.__coBack(2)">Weiter: Schlussbericht &amp; -rechnung →</button></div></div>`);
}

window.__coToggleSec=function(key){CO._collapsed=CO._collapsed||{};CO._collapsed[key]=!CO._collapsed[key];window.__coBack(CO.step);};
window.__coExpandAll=function(){CO._collapsed={};window.__coBack(CO.step);};
window.__coCollapseAll=function(){CO._collapsed={fristen:1,ap:1,todos:1,events:1,handkasse:1,schulden:1,banks:1,benefits:1,inbox:1,invoices:1,assets:1};window.__coBack(CO.step);};
window.__coHkCheck=function(v){CO.checks.hkAbgleich=!!v;coSaveDraft();window.__coBack(CO.step);};
window.__coFrDone=function(i){const c=cd();if(c.fristen&&c.fristen[i]){c.fristen[i].status='erledigt';if(typeof saveState==='function')saveState();try{window.__frAutoDokuCompleteV168&&window.__frAutoDokuCompleteV168(c.fristen[i]);}catch(_e){}try{window.__refreshFristenIndicator&&window.__refreshFristenIndicator();}catch(_e){}toast('Frist als erledigt markiert.');window.__coBack(CO.step);}};
window.__coFrDel=function(i){const c=cd();if(c.fristen&&c.fristen[i]){c.fristen.splice(i,1);if(typeof saveState==='function')saveState();try{window.__refreshFristenIndicator&&window.__refreshFristenIndicator();}catch(_e){}toast('Frist entfernt.');window.__coBack(CO.step);}};
window.__coFrEdit=function(i){CO._editRow={kind:'frist',key:i};window.__coBack(CO.step);};
window.__coApDone=function(i){const c=cd();if(c.approvals&&c.approvals[i]){const e=c.approvals[i];e.status='erledigt';if(typeof saveState==='function')saveState();if(typeof window.createAutoDokuEntry==='function')window.createAutoDokuEntry({sourceModule:'approval',sourceId:String(e.id||i),action:'processed',payload:{caseId:window.__activeServerCaseId||'',date:e.umsetzungDate||e.decisionDate||e.date||'',title:e.category||e.matter||'',status:e.status,note:e.note||''}});window.__coBack(CO.step);}};
window.__coApSkip=function(i){const c=cd();if(c.approvals&&c.approvals[i]){const e=c.approvals[i];e.status='nicht_erforderlich';if(typeof saveState==='function')saveState();if(typeof window.createAutoDokuEntry==='function')window.createAutoDokuEntry({sourceModule:'approval',sourceId:String(e.id||i),action:'processed',payload:{caseId:window.__activeServerCaseId||'',date:e.umsetzungDate||e.decisionDate||e.date||'',title:e.category||e.matter||'',status:e.status,note:e.note||''}});window.__coBack(CO.step);}};
window.__coApDel=function(i){const c=cd();if(c.approvals&&c.approvals[i]){c.approvals.splice(i,1);if(typeof saveState==='function')saveState();toast('Genehmigung entfernt.');window.__coBack(CO.step);}};
window.__coApEdit=function(i){CO._editRow={kind:'ap',key:i};window.__coBack(CO.step);};
window.__coTodoDone=async function(id){try{await coTodoPatch(id,{done:true});CO._openReload=true;toast('Aufgabe erledigt.');window.__coBack(CO.step);return true;}catch(error){return coActionError(error);}};
window.__coTodoDel=async function(id){try{await coTodoDelete(id);CO._openReload=true;toast('Aufgabe gelöscht.');window.__coBack(CO.step);return true;}catch(error){return coActionError(error);}};
window.__coTodoEdit=function(id){CO._editRow={kind:'todo',key:id};window.__coBack(CO.step);};
window.__coEvDel=async function(id){try{await coEventDelete(id);CO._openReload=true;toast('Termin gelöscht.');window.__coBack(CO.step);return true;}catch(error){return coActionError(error);}};
window.__coEvEdit=function(id){CO._editRow={kind:'event',key:id};window.__coBack(CO.step);};
window.__coEdCancel=function(){CO._editRow=null;window.__coBack(CO.step);};
window.__coEdSave=async function(kind,key){
  try{
  const v1=(document.getElementById('coEd1')||{}).value||'';
  const v2=(document.getElementById('coEd2')||{}).value||'';
  const c=cd();
  if(kind==='frist'){const f=c.fristen&&c.fristen[Number(key)];if(f){f.title=v1;f.dueDate=v2;if(typeof saveState==='function')saveState();try{window.__refreshFristenIndicator&&window.__refreshFristenIndicator();}catch(_e){}}}
  else if(kind==='ap'){const a=c.approvals&&c.approvals[Number(key)];if(a){a.category=v1;a.matter=v2;if(typeof saveState==='function')saveState();}}
  else if(kind==='todo'){await coTodoPatch(key,{title:v1,dueAt:v2});}
  else if(kind==='event'){await coEventEdit(key,{title:v1,startAt:v2});}
  CO._editRow=null;CO._openReload=true;toast('Änderung gespeichert.');window.__coBack(CO.step);return true;
  }catch(error){return coActionError(error);}
};
window.__coGoHand=function(){CO.step=3;renderHand();};

// Schritt 4: Herausgabe
function renderHand(){
  const heir=CO.reason==='Tod der betreuten Person';
  const A=CO.recAddr||{};
  const cs=((state.caseData&&state.caseData.contacts)||[]).map((c,i)=>({c,i})).filter(x=>x.c);
  const nameOf=c=>[c.institution,[c.firstName,c.lastName].filter(Boolean).join(' ')].filter(Boolean).join(' · ')||c.name||'Kontakt';
  const opts='<option value="">– aus Adressverzeichnis übernehmen –</option>'+cs.map(x=>`<option value="${x.i}">${esc(nameOf(x.c))}${x.c.city?(' ('+esc(x.c.city)+')'):''}</option>`).join('');
  frame(`<div class="ci-card"><h2>4 · Herausgabe (§ 1872 Abs. 2/3 BGB)</h2><p class="desc">Verwaltetes Vermögen und die Betreuungsunterlagen sind herauszugeben – an ${heir?'die Erben':'die betreute Person bzw. den/die Nachfolger·in'}. Empfänger samt Anschrift erfassen oder aus dem Adressverzeichnis übernehmen.</p>
    <div class="ci-grid">
      <div class="ci-fld"><label>Herausgabe an</label><select id="coRecType"><option value="">– wählen –</option>${(heir?['Erbe/Erbengemeinschaft','Nachlasspfleger','Nachlassgericht']:['Betreute Person','Nachfolgende Betreuung','Bevollmächtigte·r']).map(o=>`<option ${CO.recipientType===o?'selected':''}>${o}</option>`).join('')}</select></div>
      <div class="ci-fld"><label>Aus Adressverzeichnis übernehmen</label><select id="coRecPick" onchange="window.__coRecPick(this.value)">${opts}</select></div>
      <div class="ci-fld" style="grid-column:1/-1"><label>Name / Institution des Empfängers</label><input id="coRec" value="${att(CO.recipient)}" placeholder="Name / Institution"></div>
      <div class="ci-fld"><label>Straße</label><input id="coRecStreet" value="${att(A.street)}" placeholder="Straße"></div>
      <div class="ci-fld"><label>Hausnr.</label><input id="coRecHouse" data-combo="sd_hausnummer" autocomplete="off" value="${att(A.house)}" placeholder="Nr."></div>
      <div class="ci-fld"><label>PLZ</label><input id="coRecPostal" data-combo="sd_plz" autocomplete="off" value="${att(A.postal)}" placeholder="PLZ"></div>
      <div class="ci-fld"><label>Ort</label><input id="coRecCity" data-combo="sd_ort" autocomplete="off" value="${att(A.city)}" placeholder="Ort"></div>
    </div>
    <div style="margin-top:12px">
      <label class="co-check"><input type="checkbox" ${CO.checks.verm?'checked':''} onchange="window.__coChk('verm',this.checked)"> Vermögen / Konten übergeben bzw. abgerechnet</label>
      <label class="co-check"><input type="checkbox" ${CO.checks.unterlagen?'checked':''} onchange="window.__coChk('unterlagen',this.checked)"> Betreuungsunterlagen herausgegeben</label>
      <label class="co-check"><input type="checkbox" ${CO.checks.mitteilung?'checked':''} onchange="window.__coChk('mitteilung',this.checked)"> Beteiligte/Behörden über das Ende informiert</label>
    </div>
    <div class="ci-foot"><button class="ci-btn ghost" onclick="window.__coBack(2)">← Zurück</button><div class="spacer"></div><button class="ci-btn" onclick="window.__coGoPkg()">Weiter zum Übergabepaket →</button></div></div>`);
}
function coCaptureHand(){
  const g=id=>document.getElementById(id);
  if(g('coRecType'))CO.recipientType=g('coRecType').value||'';
  if(g('coRec'))CO.recipient=g('coRec').value||'';
  if(g('coRecStreet'))CO.recAddr={street:g('coRecStreet').value||'',house:(g('coRecHouse')||{}).value||'',postal:(g('coRecPostal')||{}).value||'',city:(g('coRecCity')||{}).value||''};
}
window.__coRecPick=function(i){
  coCaptureHand();
  const c=((state.caseData&&state.caseData.contacts)||[])[Number(i)];
  if(!c){return;}
  CO.recipient=[c.institution,[c.firstName,c.lastName].filter(Boolean).join(' ')].filter(Boolean).join(', ')||c.name||'';
  CO.recAddr={street:c.street||'',house:c.house||'',postal:c.postal||'',city:c.city||''};
  coSaveDraft();window.__coBack(CO.step);
};
window.__coGoPkg=function(){coCaptureHand();coSyncHandoverDoc();CO.step=4;renderPkg();};
// Schritt 5: Übergabepaket
function renderPkg(){
  frame(`<div class="ci-card"><h2>5 · Vollständiges Übergabepaket erstellen</h2><p class="desc">Erzeugt genau ein Fallübergabe-ZIP nach § 1872 BGB: sämtliche Dokumente der Fallakte in ihrer Ordnerstruktur, Falldaten, Inhaltsverzeichnis als PDF, Übergabeprotokoll und SHA-256-Prüfsummenliste. Fehlt auch nur eine verzeichnete Datei, wird kein unvollständiges Paket erzeugt und der Fehler hier sichtbar aufgelistet.</p>
    <div style="display:flex;gap:10px;flex-wrap:wrap">
      <button class="ci-btn" onclick="window.__coZip()">Vollständiges Übergabepaket herunterladen</button>
    </div>
    <div class="ci-status" id="coPkgStat" style="margin-top:10px"></div>
    <div class="ci-foot"><button class="ci-btn ghost" onclick="window.__coBack(3)">← Zurück</button><div class="spacer"></div><button class="ci-btn" onclick="window.__coGoArchive()">Weiter: Dokumente erstellen &amp; versenden →</button></div></div>`);
}
window.__coZip=async function(){
  const caseId=String(window.__activeServerCaseId||'');
  if(window.__appMode!=='online'||!caseId){
    status('coPkgStat','Das vollständige §-1872-Paket braucht eine geöffnete Online-Fallakte. Es wurde keine unvollständige Ersatz-ZIP erzeugt.','err');
    return;
  }
  try{
    status('coPkgStat','Vollständigkeit wird geprüft und Paket wird erstellt …','');
    try{if(window.__onlineRealtime&&typeof window.__onlineRealtime.flush==='function')await window.__onlineRealtime.flush();}catch(_flush){}
    const r=await fetch('/api/documents/falluebergabe-zip?caseId='+encodeURIComponent(caseId),{credentials:'same-origin'});
    if(!r.ok){
      let d={};try{d=await r.json();}catch(_json){}
      const fehlt=Array.isArray(d.missing)?d.missing:[];
      const liste=fehlt.slice(0,12).map(x=>(x.path||x.name||x.fileId||'unbekannte Datei')).join(' · ');
      const mehr=fehlt.length>12?(' · … '+(fehlt.length-12)+' weitere'):'';
      status('coPkgStat',(d.error||('Paket fehlgeschlagen (HTTP '+r.status+').'))+(liste?(' Fehlend: '+liste+mehr):''),'err');
      return;
    }
    const blob=await r.blob();
    const dispo=String(r.headers.get('Content-Disposition')||'');
    const m=/filename\*=UTF-8''([^;]+)/i.exec(dispo);
    let name='Falluebergabe_'+sanitize(fullNm())+'.zip';
    if(m){try{name=decodeURIComponent(m[1]);}catch(_e){}}
    const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();
    setTimeout(()=>{try{URL.revokeObjectURL(url);a.remove();}catch(_e){}},4000);
    const n=r.headers.get('X-Handover-Documents')||'';
    status('coPkgStat','Vollständiges Übergabepaket erstellt'+(n?(' · '+n+' Dokument(e)'):'')+'.','ok');
    toast('Vollständiges Übergabepaket heruntergeladen.');
  }catch(e){
    console.error(e);
    status('coPkgStat','Übergabepaket fehlgeschlagen: '+String((e&&e.message)||e),'err');
  }
};
window.__coGoArchive=function(){CO.step=5;coSeedDocPlan();renderCoDocCycle();};

// Schritt 6: Archivierung
/* Aufbewahrungsfrist (Nutzerwunsch 25.08.2026): Endedatum = Betreuungsende + N Jahre. Der Termin
   ist an-/abschaltbar; angelegt wird er erst mit "Enddaten uebernehmen"/"Fall jetzt archivieren",
   damit ein blosser Blick in den Schritt nichts in den Kalender schreibt. Basis ist bewusst das
   BETREUUNGSENDE (rechtlich belastbarer Anknuepfungspunkt), nicht das Archivierungsdatum. */
/* Das Datumsfeld (type=date) versteht nur ISO; die Stammdaten fuehren das Betreuungsende deutsch.
   Ohne Umwandlung erschien ein importiertes Enddatum als leeres Feld und ging beim Weiterklicken
   verloren. Umgekehrt schreibt __coApplyEnd wieder deutsch zurueck (coDeDate). */
function coIsoDate(wert){
  const t=String(wert||'').trim();
  const de=/^(\d{2})\.(\d{2})\.(\d{4})$/.exec(t);
  if(de)return de[3]+'-'+de[2]+'-'+de[1];
  return /^\d{4}-\d{2}-\d{2}/.test(t)?t.slice(0,10):'';
}
function coRetZiel(){
  const roh=String(CO.endDate||'').trim();
  const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(roh)||/^(\d{2})\.(\d{2})\.(\d{4})$/.exec(roh);
  if(!m)return null;
  const iso=m[0].includes('.')?(m[3]+'-'+m[2]+'-'+m[1]):(m[1]+'-'+m[2]+'-'+m[3]);
  const jahre=Math.max(1,Math.min(50,Number(CO.retYears)||10));
  const d=new Date(iso+'T09:00:00');
  if(isNaN(d.getTime()))return null;
  d.setFullYear(d.getFullYear()+jahre);
  const zwei=(n)=>String(n).padStart(2,'0');
  const ziel=d.getFullYear()+'-'+zwei(d.getMonth()+1)+'-'+zwei(d.getDate());
  /* Ganztagstermine der App enden am FOLGETAG 00:00 (exklusives Ende, RFC-konform) - sonst
     erzeugt der ICS-/CalDAV-Weg DTEND==DTSTART und die Spiegelung scheitert still. */
  const n2=new Date(ziel+'T00:00:00'); n2.setDate(n2.getDate()+1);
  const naechster=n2.getFullYear()+'-'+zwei(n2.getMonth()+1)+'-'+zwei(n2.getDate());
  return {iso:ziel,next:naechster,de:zwei(d.getDate())+'.'+zwei(d.getMonth()+1)+'.'+d.getFullYear(),jahre};
}
/* Wurde der Termin schon angelegt und aendert der Nutzer danach Jahre oder Haekchen, muss der alte
   Eintrag WEG - sonst laufen Anzeige und Kalender auseinander. */
async function coRetTerminWeg(){
  const id=CO.retEventId; CO.retEventId='';
  if(!id||id==='ok')return;
  try{if(typeof window.__calRemoveItem==='function')await window.__calRemoveItem(id);}catch(_e){}
}
window.__coRetToggle=async function(an){
  CO.retCal=!!an;
  const info=document.getElementById('coRetInfo'); if(info)info.style.display=an?'inline':'none';
  if(!an)await coRetTerminWeg();
  coSaveDraft(false);
};
window.__coRetYears=async function(wert){
  const neu=Math.max(1,Math.min(50,Number(wert)||10));
  if(neu!==CO.retYears)await coRetTerminWeg();   /* neue Frist -> neuer Termin beim naechsten Uebernehmen */
  CO.retYears=neu;
  coSaveDraft(false);
  window.__coBack(CO.step);
};
/* Legt den Termin an - einmalig je Lauf (CO.retEventId verhindert Dubletten beim zweiten Klick). */
async function coRetTerminAnlegen(){
  if(CO.retCal===false)return '';
  if(CO.retEventId)return 'Der Aufbewahrungs-Termin war bereits vorgemerkt.';
  const ziel=coRetZiel();
  if(!ziel)return 'Ohne Betreuungsende konnte kein Aufbewahrungs-Termin vorgemerkt werden.';
  if(typeof window.__calCreateItem!=='function')return 'Kalender nicht verfügbar - kein Termin vorgemerkt.';
  const name=fullNm()||'Fall';
  /* Fallbezug ist PFLICHT: ein Termin ohne caseId gilt serverseitig als Bueroorganisation und waere
     damit fuer JEDEN Nutzer mit Fall-Sichtrecht lesbar - mitsamt Klarnamen der betreuten Person
     (case-visibility.js: ohne caseId passiert die Zeile jeden Sichtfilter). Deshalb hier dieselbe
     autoritative Kennung wie bei den uebrigen Schnellaktionen. */
  let fallId='';
  try{fallId=(window.__appMode==='online'?String(window.__activeServerCaseId||''):'');}catch(_e){}
  let fallLabel=name;
  try{if(typeof window.caseLabelOf==='function')fallLabel=window.caseLabelOf(state)||name;}catch(_e){}
  if(window.__appMode==='online'&&!fallId)
    return 'Kein Aufbewahrungs-Termin vorgemerkt: der Fall hat keine eindeutige Kennung.';
  try{
    const ev=await window.__calCreateItem({
      title:'Aufbewahrungsfrist endet: '+name,
      description:'Die empfohlene Aufbewahrungsfrist von '+ziel.jahre+' Jahren nach Betreuungsende ('
        +coDeDate(CO.endDate)+') läuft ab. Vor einer Vernichtung prüfen, ob noch Ansprüche offen sind '
        +'(§§ 195, 199 BGB) und ob Unterlagen herauszugeben sind.',
      startAt:ziel.iso+'T00:00:00', endAt:ziel.next+'T00:00:00', allDay:true,
      caseId:fallId, caseLabel:fallLabel,
      /* 'local' verhindert die automatische Spiegelung in ein externes Konto - ein Termin mit dem
         Klarnamen der betreuten Person darf nicht ungefragt zu Google/Microsoft/CalDAV wandern. */
      connectionId:'local'
    });
    CO.retEventId=(ev&&(ev.id||ev.uid))||'ok';
    coSaveDraft(false);
    return 'Aufbewahrungs-Termin für den '+ziel.de+' vorgemerkt.';
  }catch(_e){return 'Der Aufbewahrungs-Termin konnte nicht angelegt werden.';}
}
function renderArchive(){
  const online=window.__appMode==='online';const hasArchive=online&&window.__onlineCaseSync&&typeof window.__onlineCaseSync.archive==='function'&&window.__activeServerCaseId;
  frame(`<div class="ci-card"><h2>7 · Abschluss &amp; Archivierung</h2><p class="desc">Das Betreuungsende wird in die Stammdaten übernommen. Anschließend kann der Fall direkt in das Fallarchiv verschoben werden.</p>
    <p class="desc co-archive-note co-archive-note-retention" style="border:1px solid #e3d9b8;background:#fdf8e7;border-radius:8px;padding:8px 10px"><strong>Aufbewahrung:</strong> Betreuungsunterlagen nach Abschluss mindestens <strong>10 Jahre</strong> aufbewahren (Empfehlung; wegen möglicher Herausgabe-/Schadensersatzansprüche im Einzelfall bis zu 30 Jahre – §§ 195, 199 BGB). Schlussrechnung, Vermögensverzeichnisse und Herausgabe-Quittungen gehören vollständig in das Übergabepaket bzw. Archiv.
      <br><label style="display:inline-flex;align-items:center;gap:7px;margin-top:8px;font-weight:600"><input type="checkbox" id="coRetCal" ${CO.retCal!==false?'checked':''} onchange="window.__coRetToggle(this.checked)"> Ende der Aufbewahrung als Termin vormerken</label>
      <span id="coRetInfo" style="display:${CO.retCal!==false?'inline':'none'};margin-left:6px">— <input type="number" min="1" max="50" value="${Number(CO.retYears)||10}" onchange="window.__coRetYears(this.value)" style="width:56px;padding:2px 4px"> Jahre ab Betreuungsende${coRetZiel()?(' → <strong>'+esc(coRetZiel().de)+'</strong>'):' (Betreuungsende in Schritt 1 fehlt)'}</span></p>
    <p class="desc co-archive-note co-archive-note-handover" style="border:1px solid #cfe0d4;background:#f2f9f4;border-radius:8px;padding:8px 10px"><strong>Dokumentenspeicher übergeben:</strong> Ein vollständiges Fallübergabe-ZIP mit allen Dokumenten, Falldaten, Inhaltsverzeichnis-PDF, Übergabeprotokoll und Prüfsummenliste - <button type="button" class="ci-btn" onclick="window.__dokUebergabeDialog?window.__dokUebergabeDialog():alert('Bitte zuerst das Dokumente-Modul einmal öffnen (Online-Modus).')">Übergabepaket erstellen …</button></p>
    <div class="ci-warn">Mit „Enddaten übernehmen" werden Betreuungsende (${esc(CO.endDate||'—')}) und Abschlussgrund (${esc(CO.reason||'—')}) im Fall gespeichert. „Fall jetzt archivieren" verschiebt den Fall anschließend in das Fallarchiv${hasArchive?'':(window.__demoModus?' (in der Vorführung nicht möglich – die Fallarchivierung gehört zur Server-Fallverwaltung)':' (im Lokal-Modus bzw. ohne geöffneten Server-Fall bitte über die Datenadministration)')}.</div>
    <div style="display:flex;gap:10px;flex-wrap:wrap">
      <button class="ci-btn ghost" onclick="window.__coApplyEnd()">Enddaten übernehmen</button>
      <button class="ci-btn" onclick="window.__coArchiveNow()">Fall jetzt archivieren</button>
      <button class="ci-btn ghost" onclick="window.__coOpenAdmin()">Zur Datenadministration →</button>
    </div>
    <div class="ci-status" id="coArchStat" style="margin-top:10px"></div>
    <div class="ci-foot"><button class="ci-btn ghost" onclick="window.__coBack(5)">← Zurück</button><div class="spacer"></div><button class="ci-btn" onclick="window.__coBack(7)">Weiter: Abschluss →</button></div></div>`);
}
window.__coApplyEnd=async function(){
  try{const c=cd();c.care=c.care||{};if(CO.endDate)c.care.endDate=coDeDate(CO.endDate);c.care.endReason=CO.reason;if(typeof deriveCaseData==='function')deriveCaseData();if(typeof saveState==='function')saveState();
    /* Aufbewahrungs-Termin erst HIER anlegen (nicht beim Anzeigen des Schritts). Ein Fehlschlag
       darf das Speichern der Enddaten nicht entwerten - deshalb nur als Zusatzmeldung. */
    let zusatz='';
    try{zusatz=await coRetTerminAnlegen();}catch(_e){}
    status('coArchStat','Enddaten übernommen und gespeichert.'+(zusatz?' '+zusatz:''),'ok');toast('Betreuungsende gespeichert.');}
  catch(e){console.error(e);status('coArchStat','Speichern fehlgeschlagen.','err');}
};
window.__coArchiveNow=async function(){
  await window.__coApplyEnd();
  const online=window.__appMode==='online';
  if(online&&window.__onlineCaseSync&&typeof window.__onlineCaseSync.archive==='function'&&window.__activeServerCaseId){
    if(!confirm('Diesen Fall jetzt in das Fallarchiv verschieben? Die Enddaten wurden gespeichert.'))return;
    status('coArchStat','Fall wird archiviert …');
    try{const label=(window.caseLabelOf?window.caseLabelOf(state):fullNm());await window.__onlineCaseSync.archive(window.__activeServerCaseId,label);status('coArchStat','Fall wurde in das Fallarchiv verschoben.','ok');toast('Fall archiviert.');setTimeout(()=>window.__coClose(),600);}
    catch(e){console.error(e);status('coArchStat','Archivierung fehlgeschlagen: '+(e&&e.message||e)+' – bitte über die Datenadministration.','err');}
  }else{
    status('coArchStat','Enddaten gespeichert. Endgültiges Archivieren bitte über die Datenadministration/Fallarchiv.','ok');
    window.__coOpenAdmin();
  }
};
window.__coOpenAdmin=function(){try{window.__coClose();if(window.__onlineCaseSync&&typeof window.__onlineCaseSync.openAdmin==='function')window.__onlineCaseSync.openAdmin();else toast('Fallarchiv/Datenadministration im Menü „Fallorganisation".');}catch(_e){}};
// ===== Outtake Schritt 6: Dokumente erstellen & versenden (Nutzerwunsch 2026-07-17) =====
function coSeedDocPlan(){
  CO.docPlan=CO.docPlan||[];
  if(CO.docSeeded||CO.docPlan.length)return;
  CO.docSeeded=true;
  const grund=CO.reason||'';
  const mk=(t,r,rec,dt,grp,extra)=>Object.assign({id:'co-doc-'+Date.now().toString(36)+'-'+CO.docPlan.length,docType:dt||'Freidokument',title:t,reason:r,recipient:rec||'',grp:grp||'general',phase:'offen',done:{editor:false,export:false,send:false,created:false}},extra||{});
  // Schritt 3 – zwei Schlussberichte (grp:'report'); das zweite je nach Wahl in Schritt 1
  CO.docPlan.push(mk('Schlussbericht an das Betreuungsgericht','Abschlussgrund: '+grund+(CO.endDate?('; Betreuungsende '+CO.endDate):''),'Betreuungsgericht','Schlussbericht','report'));
  if(CO.settlementMode==='entlastung')
    CO.docPlan.push(mk('Entlastungserklärung','Von Erben/Berechtigten erteilte Entlastung – ersetzt die förmliche Schlussrechnungslegung (§ 1872 BGB).','Betreuungsgericht','Entlastungserklärung','report'));
  else
    CO.docPlan.push(mk('Schlussrechnung / Rechnungslegung','Zeitraum bis '+(CO.endDate||'Betreuungsende')+'; Vermögensstand beilegen.','Betreuungsgericht','Rechnungslegung','report'));
  // Schritt 6 – übrige Schlussdokumente (mit vorformuliertem Betreff + Text, sofort versandfertig)
  const nm=(typeof fullName==='function'?fullName():'')||'';
  const az=(state.caseData&&state.caseData.care&&state.caseData.care.fileNumber)||'';
  const ende=((window.__isoToGermanDate&&window.__isoToGermanDate(CO.endDate))||CO.endDate||'Betreuungsende');
  const subj=(b,wn)=>b+(wn&&nm?' – '+nm:'')+(az?' – Az. '+az:'');
  CO.docPlan.push(mk('Abschlussmitteilung an Beteiligte','Betreuungsende mitteilen (Banken, Versicherungen, Behörden, Einrichtung); Abschlussgrund: '+grund,'Beteiligte',null,'general',{
    aiSubject:subj('Beendigung der rechtlichen Betreuung',true),
    aiBody:'<p>Sehr geehrte Damen und Herren,</p><p>hiermit zeige ich an, dass die von mir geführte rechtliche Betreuung'+(nm?' für '+esc(nm):'')+' mit Ablauf des '+esc(ende)+' beendet worden ist'+(grund?' – '+esc(grund):'')+'.</p><p>Mit der Beendigung entfällt meine Vertretungsbefugnis. Ich bitte Sie, dies in Ihren Unterlagen zu vermerken und laufende Vorgänge entsprechend zu berücksichtigen. Weitere Korrespondenz richten Sie bitte unmittelbar an die betreute Person bzw. deren Rechtsnachfolger.</p><p>Für die vertrauensvolle Zusammenarbeit danke ich Ihnen.</p><p>Mit freundlichen Grüßen</p>'
  }));
  CO.docPlan.push(mk('Betreuervergütung (Schlussabrechnung)','Letzter Abrechnungszeitraum bis '+(CO.endDate||'Betreuungsende')+'; Betreuervergütung nach §§ 4, 5 VBVG festsetzen lassen.','Betreuungsgericht / Landeskasse','Betreuervergütung','general'));
  CO.docPlan.push(mk('Empfangsbestätigung / Herausgabe-Quittung','Auflistung der herausgegebenen Unterlagen und Vermögenswerte; Ort/Datum, Unterschrift des Empfängers (Erben, Nachbetreuer bzw. betreute Person).',CO.recipient||'Empfänger der Herausgabe',null,'general',{
    aiSubject:subj('Empfangsbestätigung / Herausgabe-Quittung',true),
    aiBody:coHerausgabeBody()
  }));
  coSaveDraft();
}
// Passt das zweite Bericht-Dokument an eine geänderte Wahl (Schritt 1) an – auch nach dem Seeden.
function coSyncSettlementDoc(){
  const d=(CO.docPlan||[]).find(x=>x&&x.grp==='report'&&x.docType!=='Schlussbericht');
  if(!d)return;
  if(CO.settlementMode==='entlastung'){if(d.docType!=='Entlastungserklärung'){d.docType='Entlastungserklärung';d.title='Entlastungserklärung';d.reason='Von Erben/Berechtigten erteilte Entlastung – ersetzt die förmliche Schlussrechnungslegung (§ 1872 BGB).';coSaveDraft();}}
  else{if(d.docType!=='Rechnungslegung'){d.docType='Rechnungslegung';d.title='Schlussrechnung / Rechnungslegung';d.reason='Zeitraum bis '+(CO.endDate||'Betreuungsende')+'; Vermögensstand beilegen.';coSaveDraft();}}
}

function coHerausgabeBody(){
  const A=CO.recAddr||{};
  const strasse=[A.street,A.house].filter(Boolean).join(' ');
  const ort=[A.postal,A.city].filter(Boolean).join(' ');
  const empf=[CO.recipient,CO.recipientType?('('+CO.recipientType+')'):''].filter(Boolean).join(' ');
  const nm=(typeof fullName==='function'?fullName():'')||'';
  let adr='';
  if(empf||strasse||ort){adr='<p><strong>Herausgabe an:</strong><br>'+[empf,strasse,ort].filter(Boolean).map(x=>esc(x)).join('<br>')+'</p>';}
  return adr
    +'<p><strong>Empfangsbestätigung / Herausgabe-Quittung</strong></p>'
    +'<p>Hiermit bestätige ich den Empfang der nachstehend aufgeführten Unterlagen und Vermögenswerte aus der beendeten rechtlichen Betreuung'+(nm?' für '+esc(nm):'')+'.</p>'
    +'<p>Übergeben wurden insbesondere:</p>'
    +'<p>– Betreuungsakte und Schriftverkehr<br>– Ausweis- und Personaldokumente<br>– Sparbücher und Bankunterlagen<br>– Bargeld / Handkasse<br>– Schlüssel und sonstige Gegenstände</p>'
    +'<p>Ergänzungen / Bemerkungen: _______________________________________</p>'
    +'<p>&nbsp;</p>'
    +'<p>Ort, Datum: ____________________&nbsp;&nbsp;&nbsp;Unterschrift des Empfängers: ____________________</p>';
}
function coSyncHandoverDoc(){
  const d=(CO.docPlan||[]).find(x=>x&&x.grp!=='report'&&/empfangsbest|herausgabe-?quitt/i.test(String(x.title||'')));
  if(!d)return;
  d.aiBody=coHerausgabeBody();
  if(CO.recipient)d.recipient=CO.recipient;
  coSaveDraft();
}
function coDocPhaseState(d){return d.done.send?'versendet':d.done.export?'exportiert':d.done.editor?'entworfen':'offen';}
window.__coReturnToWizard=function(){
  try{window.__docCycleKit&&window.__docCycleKit.hideReturn();}catch(_e){}
  const ov=document.getElementById('coOverlay');if(ov)ov.classList.add('ci-open');
  window.__coBack(CO.step);
};
window.__coDocPhase=function(id,phase){
  const d=(CO.docPlan||[]).find(x=>x&&x.id===id);if(!d)return;
  const same=CO._docOpen&&CO._docOpen.id===id&&CO._docOpen.phase===phase;
  if(phase==='editor')d.done.editor=true;
  CO._docOpen=same?null:{id:id,phase:phase};
  if(!same&&phase==='send')toast('Versand direkt im aufgeklappten Exportmenü: Empfänger wählen und senden.');
  coSaveDraft();window.__coBack(CO.step);
};
window.__coDocCollapse=function(){CO._docOpen=null;window.__coBack(CO.step);};
window.__coDocTool=function(id,tool){
  const d=(CO.docPlan||[]).find(x=>x&&x.id===id);if(!d)return;
  const same=CO._docOpen&&CO._docOpen.id===id&&CO._docOpen.phase===tool;
  CO._docOpen=same?null:{id:id,phase:tool};
  window.__coBack(CO.step);
};
// Doku-Plan-Eintrag → Report-Modul-id (wie ciDocPrep); null = Freidokument.
function coDocReportId(d){
  if(!d||!d.docType||d.docType==='Freidokument')return null;
  try{const m=REPORTS.find(r=>String(r.title||'').toLowerCase().includes(String(d.docType).toLowerCase()));return m?m.id:null;}catch(_e){return null;}
}
// Report-Modul aus den Falldaten neu befüllen (force masterAutoValue; leere Auto-Werte lassen Nutzertext stehen).
function coReseedModule(reportId){
  try{
    const schema=SCHEMAS[reportId];if(!schema)return false;
    if(typeof ensureState==='function')ensureState();
    state.reports=state.reports||{};const rep=state.reports[reportId]=state.reports[reportId]||{fields:{},meta:{}};rep.fields=rep.fields||{};
    let n=0;
    for(const section of schema.sections)for(const field of section.fields){
      const val=masterAutoValue(reportId,field);
      if(!isEmpty(val)){rep.fields[field.id]=Object.assign({},(rep.fields[field.id]&&typeof rep.fields[field.id]==='object')?rep.fields[field.id]:{},{value:clone(val),source:'master',reviewed:true});n++;}
    }
    saveState();return n>0;
  }catch(_e){return false;}
}
// „Vorschlag": Standardtext+Betreff (Freidokument) bzw. Falldaten-Standard (Modul) ERZWINGEN – auch nach Überschreiben.
window.__coDocVorschlag=function(id){
  const d=(CO.docPlan||[]).find(x=>x&&x.id===id);if(!d)return;
  const rid=coDocReportId(d);
  try{
    if(!rid){
      // Empfangsbestätigung: anschriftsaktuellen Standard frisch erzeugen
      if(/empfangsbest|herausgabe-?quitt/i.test(String(d.title||''))&&typeof coHerausgabeBody==='function')d.aiBody=coHerausgabeBody();
      if(typeof ensureState==='function')ensureState();
      state.reports=state.reports||{};state.reports.free_document=state.reports.free_document||{fields:{},meta:{}};
      const f=state.reports.free_document.fields=state.reports.free_document.fields||{};
      const setV=(k,val)=>{f[k]=Object.assign({},(f[k]&&typeof f[k]==='object')?f[k]:{},{value:val,source:'master',reviewed:true});};
      setV('free_reference',d.aiReference||d.aiSubject||[d.title,d.recipient?('an '+d.recipient):''].filter(Boolean).join(' – '));
      if(d.aiSubject)setV('free_subject',d.aiSubject);
      setV('free_text',String(d.aiBody||'').trim()||('<p>'+String(d.reason||'').split('\n').map(x=>x.trim()).filter(Boolean).join('</p><p>')+'</p>'));
      d.filled=true;saveState();
      toast('Standardvorschlag (Betreff + Text) eingefügt.');
    }else{
      const done=coReseedModule(rid);
      toast(done?(d.title+' – aus den Falldaten neu befüllt.'):'Für dieses Modul liegt kein Standardvorschlag vor.');
    }
  }catch(_e){toast('Vorschlag konnte nicht eingefügt werden.');return;}
  CO._docOpen={id:d.id,phase:'editor'};coSaveDraft();window.__coBack(CO.step);
};
window.__coDocMark=function(id,phase,v){const d=(CO.docPlan||[]).find(x=>x&&x.id===id);if(!d)return;if(phase==='export'){d.done.export=!!v;d.done.send=!!v;}else d.done[phase]=!!v;coSaveDraft();window.__coBack(CO.step);};
window.__coDocRemove=function(id){CO.docPlan=(CO.docPlan||[]).filter(x=>x&&x.id!==id);coSaveDraft();window.__coBack(CO.step);};
window.__coDocAdd=function(){
  const t=(document.getElementById('coNewDocTitle')||{}).value||'';
  if(!String(t).trim()){toast('Bitte einen Dokument-Titel angeben.');return;}
  CO.docPlan=CO.docPlan||[];
  CO.docPlan.push({id:'co-doc-'+Date.now().toString(36),docType:'Freidokument',title:String(t).trim(),reason:(document.getElementById('coNewDocReason')||{}).value||'',recipient:(document.getElementById('coNewDocRecipient')||{}).value||'',phase:'offen',done:{editor:false,export:false,send:false}});
  coSaveDraft();window.__coBack(CO.step);
};
function coDocCardsHTML(list){
  return (list||[]).map(d=>{
    const openPh=(CO._docOpen&&CO._docOpen.id===d.id)?CO._docOpen.phase:null;
    const ph=(key,label)=>`<label class="ci-doc-phase${(key==='export'?(d.done.export&&d.done.send):d.done[key])?' done':''}${openPh===key?' act':''}"><input type="checkbox" title="${key==='export'?'Export und Versand als erledigt bestätigen':'Dokumententwurf als erledigt bestätigen'}" aria-label="${key==='export'?'Export und Versand bestätigt':'Dokumententwurf bestätigt'}: ${att(d.title)}" ${(key==='export'?(d.done.export&&d.done.send):d.done[key])?'checked':''} onclick="window.__coDocMark('${att(d.id)}','${key}',this.checked)"><button type="button" class="ci-btn ghost" onclick="window.__coDocPhase('${att(d.id)}','${key}')">${openPh===key?'▴ ':''}${label}</button></label>`;
    return `<div class="ci-card ci-doc-card" id="coDoc-${att(d.id)}">
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><h2 style="margin:0;flex:1;min-width:0">${esc(d.title)}</h2><span class="ci-sub" style="font-size:12px">${esc(d.docType)}${d.recipient?(' · an '+esc(d.recipient)):''} · ${esc(coDocPhaseState(d))}</span><button type="button" class="ci-btn ghost" onclick="window.__coDocRemove('${att(d.id)}')" title="aus dem Plan entfernen">✕</button></div>
      ${d.reason?`<p class="desc" style="margin:6px 0 8px">${esc(d.reason)}</p>`:''}
      <div class="ci-doc-phasen">${ph('editor','1 · Dokumenteneditor öffnen')}${ph('export','2 · Exportieren &amp; Versenden')}<span class="ci-doc-tools"><button type="button" class="ci-hbtn" title="Standardvorschlag (Betreff + Text) für dieses Dokument einfügen – ersetzt den aktuellen Dokumentinhalt" onclick="window.__coDocVorschlag('${att(d.id)}')">Vorschlag</button><button type="button" class="ci-hbtn${openPh==='ki'?' act':''}" title="KI-Ausfüllhilfe für dieses Dokument (füllt offene Formularfelder)" onclick="window.__coDocTool('${att(d.id)}','ki')">${openPh==='ki'?'▴ ':''}KI ausfüllen</button><button type="button" class="ci-hbtn${openPh==='chat'?' act':''}" title="Dokumentbezogene KI-Fallbesprechung" onclick="window.__coDocTool('${att(d.id)}','chat')">${openPh==='chat'?'▴ ':''}KI-Chat</button></span></div>
      ${openPh?`<div class="ci-doc-exp"><div class="ci-doc-exp-head"><span>${openPh==='editor'?'Dokumenteneditor':(openPh==='export'?'Export &amp; Versand':(openPh==='send'?'Versand':(openPh==='ki'?'KI-Ausfüllhilfe':'KI-Chat')))} – ${esc(d.title)}</span><button type="button" class="ci-mini" onclick="window.__coDocCollapse()">▴ Einklappen</button></div><div class="ci-doc-exp-host" id="coDocInlineHost"></div></div>`:''}
    </div>`;
  }).join('');
}
// Abschlussvergütung (NUR im Fallabschluss): letzter Abrechnungstag = Aufhebungstag (CO.endDate).
// Gilt NICHT für die reguläre Betreuervergütung (die läuft nie über coBindInlineHost).
function coApplyClosingPeriod(){
  try{
    if(!CO.endDate)return;
    const de=(window.__isoToGermanDate&&window.__isoToGermanDate(CO.endDate))||CO.endDate||'';
    if(!de)return;
    state.reports=state.reports||{};
    const rep=state.reports.remuneration=state.reports.remuneration||{fields:{},meta:{}};
    rep.meta=rep.meta||{};
    if(!rep.meta.periodFrom){
      const c=(typeof cd==='function')?cd():null;
      const rp=c&&c.care&&c.care.reportPeriod;
      if(rp){const y=(new Date()).getFullYear();const m=String(rp).match(/(\d{2}\.\d{2})\.?\s*-\s*(\d{2}\.\d{2})/);if(m)rep.meta.periodFrom=m[1]+'.'+(y-1);}
      if(!rep.meta.periodFrom)rep.meta.periodFrom=(c&&c.care&&c.care.startDate)||'';
    }
    rep.meta.periodTo=de;
    rep.fields=rep.fields||{};
    const rs=rep.fields.rem_sections&&rep.fields.rem_sections.value;
    if(Array.isArray(rs)&&rs[0]&&typeof rs[0]==='object')rs[0].to=de;
    if(typeof saveState==='function')saveState();
  }catch(_e){}
}
function coBindInlineHost(){
  if(!CO._docOpen)return;
  setTimeout(()=>{try{
    const o=CO._docOpen;if(!o)return;
    const d=(CO.docPlan||[]).find(x=>x&&x.id===o.id);
    if(d&&o.phase==='editor'&&d.docType==='Betreuervergütung')coApplyClosingPeriod();
    const host=document.getElementById('coDocInlineHost');
    const ok=d&&host&&window.__docInlineExpand&&window.__docInlineExpand(d,host,o.phase,()=>{CO._docOpen=null;try{window.__coBack(CO.step);}catch(_e){}});
    if(!ok){CO._docOpen=null;try{window.__coBack(CO.step);}catch(_e2){}}
  }catch(_e){CO._docOpen=null;}},0);
}
function renderCoDocCycle(){
  coSeedDocPlan();coSyncHandoverDoc();
  const plan=(CO.docPlan||[]).filter(d=>d&&d.grp!=='report');
  frame(`<div class="ci-card"><h2>6 · Dokumente erstellen &amp; versenden</h2><p class="desc">Die übrigen Schlussdokumente des Falls (Schlussbericht &amp; Rechnungslegung/Entlastung erledigen Sie in Schritt 3): je Dokument Editor → Exportieren &amp; Versenden (ein Menü: Ausgabeart oben, Empfängerauswahl darunter; Häkchen = erledigt). Jeder Schritt klappt direkt unter dem Dokument auf; Einklappen über ▴ oder erneuten Klick auf den Schritt.</p></div>
    ${coDocCardsHTML(plan)}
    <div class="ci-card"><h2 style="margin-top:0">Dokument ergänzen</h2>
      <div class="ci-grid">
        <div class="ci-fld"><label>Titel</label><input id="coNewDocTitle" placeholder="z. B. Herausgabe-Quittung an Erben"></div>
        <div class="ci-fld"><label>Empfänger</label><input id="coNewDocRecipient" placeholder="z. B. Erbengemeinschaft"></div>
        <div class="ci-fld wide" style="grid-column:1/-1"><label>Stichpunkte / Inhalt</label><textarea id="coNewDocReason" rows="2"></textarea></div>
      </div>
      <div class="button-row" style="margin-top:8px"><button type="button" class="ci-btn ghost" onclick="window.__coDocAdd()">+ In den Plan aufnehmen</button></div>
    </div>
    <div class="ci-foot"><button class="ci-btn ghost" onclick="window.__coBack(4)">← Zurück</button><div class="spacer"></div><button class="ci-btn" onclick="window.__coBack(6)">Weiter: Archivierung →</button></div>`);
  coBindInlineHost();
}

function coNavHTML(){
  CO.maxStep=Math.max(CO.maxStep||0,CO.step);
  const unlocked=CO.maxStep>=5; // Nutzerwahl: ab dem Dokumente-Schritt sind Archivierung + Abschluss frei
  return STEPS.map((t,i)=>{
    const reachable=i<=CO.maxStep||unlocked;
    const subs=(i===2)?(CO.docPlan||[]).filter(d=>d&&d.grp==='report'):(i===5)?(CO.docPlan||[]).filter(d=>d&&d.grp!=='report'):[];
    return `<button type="button" class="n-step${i===CO.step?' active':''}" ${reachable?'':'disabled'} onclick="window.__coNavGo(${i})"><span class="nr">${i+1}</span><span>${esc(t)}</span></button>`
      +(subs.length?subs.map(d=>`<div class="n-sub" onclick="window.__coNavGo(${i},'${att(d.id)}')">${esc(String(d.title||'').slice(0,34))}<br><span class="ph">${d.done.editor?'✓':'○'} Editor · ${(d.done.export&&d.done.send)?'✓':'○'} Export/Versand</span></div>`).join(''):'');
  }).join('');
}
window.__coNavGo=function(i,docId){
  if(i<=Math.max(CO.maxStep||0,CO.step)||Math.max(CO.maxStep||0,CO.step)>=5){window.__coBack(i);}
  if(docId)setTimeout(()=>{const el=document.getElementById('coDoc-'+docId);if(el)el.scrollIntoView({behavior:'smooth',block:'start'});},60);
};
// Abschluss-Aufräumen (Nutzerwunsch 2026-07-18): offene Fristen erledigen, Fall-Aufgaben abhaken,
// KÜNFTIGE Fall-Termine nach Rückfrage entfernen (Vergangenes bleibt als Historie unangetastet).
async function coCloseHousekeeping(){
  await coRefreshCaseRecords();
  const ref=coActiveCaseRef();const st={fristen:0,todos:0,events:0};
  if(CO.caseId&&CO.caseId!==ref.caseId)throw new Error('Der geöffnete Fall stimmt nicht mit diesem Abschluss überein.');
  if(!ref.caseId)throw new Error('Fallabschluss ohne eindeutige Fall-ID ist nicht zulässig.');
  try{
    const c=cd();
    for(const f of (c.fristen||[])){
      if(!f||f.status==='erledigt')continue;
      f.status='erledigt';f.note=[f.note,'Fallabschluss '+(CO.endDate||'')].filter(Boolean).join(' · ');st.fristen++;
      if(typeof window.__frAutoDokuCompleteV168==='function')await window.__frAutoDokuCompleteV168(f);
    }
    if(st.fristen&&typeof saveState==='function')saveState();
  }catch(error){throw error;}
  const online=coOnline();
  try{
    if(online){
      const r=await fetch('/api/todos',{credentials:'same-origin'});
      if(!r.ok)throw new Error('Offene Vorgänge konnten nicht geladen werden (HTTP '+r.status+').');if(r.ok){const todos=(await r.json()).todos||[];
        for(const t of todos){if(t&&!t.done&&coCaseMatch(t,ref)){try{const u=await fetch('/api/todos/'+encodeURIComponent(t.id),{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({...t,done:true})});if(!u.ok)throw new Error('Aufgabe konnte nicht erledigt werden (HTTP '+u.status+').');if(u.ok){st.todos++;if(typeof window.createAutoDokuEntry==='function')await window.createAutoDokuEntry({sourceModule:'task',sourceId:String(t.id||''),action:'completed',payload:{caseId:t.caseId||ref.caseId,caseLabel:t.caseLabel||ref.caseLabel,title:t.title||'',description:t.description||'',dueDate:t.dueAt||''}});}}catch(error){throw error;}}}}
    }else{
      const k=window.TODO_STORAGE_KEY||'betreuungsbuero.todos.v1';
      const l=JSON.parse(localStorage.getItem(k)||'[]');
      for(const t of l){if(t&&!t.done&&coCaseMatch(t,ref)){t.done=true;st.todos++;if(typeof window.createAutoDokuEntry==='function')await window.createAutoDokuEntry({sourceModule:'task',sourceId:String(t.id||''),action:'completed',payload:{caseId:t.caseId||ref.caseId,caseLabel:t.caseLabel||ref.caseLabel,title:t.title||'',description:t.description||'',dueDate:t.dueAt||''}});}}
      if(st.todos)localStorage.setItem(k,JSON.stringify(l));
    }
  }catch(error){throw error;}
  try{
    const jetzt=new Date().toISOString();
    if(online){
      const r=await fetch('/api/calendar/events',{credentials:'same-origin'});
      if(!r.ok)throw new Error('Offene Vorgänge konnten nicht geladen werden (HTTP '+r.status+').');if(r.ok){const evs=(await r.json()).events||[];
        const fut=evs.filter(ev=>ev&&coCaseMatch(ev,ref)&&String(ev.startAt||'')>jetzt);
        if(fut.length&&confirm(fut.length+' künftige(r) Termin(e) des Falls im Kalender löschen?')){
          for(const ev of fut){try{const d=await fetch('/api/calendar/events/'+encodeURIComponent(ev.id),{method:'DELETE',credentials:'same-origin'});if(!d.ok)throw new Error('Termin konnte nicht gelöscht werden (HTTP '+d.status+').');st.events++;}catch(error){throw error;}}
        }
      }
    }else{
      const k=window.CAL_STORAGE_KEY||'betreuungsbuero.calendarEvents.v1';
      const l=JSON.parse(localStorage.getItem(k)||'[]');
      const fut=l.filter(ev=>ev&&coCaseMatch(ev,ref)&&String(ev.startAt||ev.date||'')>jetzt);
      if(fut.length&&confirm(fut.length+' künftige(r) Termin(e) des Falls im Kalender löschen?')){
        const ids=new Set(fut.map(ev=>ev.id));
        localStorage.setItem(k,JSON.stringify(l.filter(ev=>!(ev&&ids.has(ev.id)))));st.events=fut.length;
      }
    }
  }catch(error){throw error;}
  try{if(typeof window.__refreshCalendarTodoIndicators==='function')window.__refreshCalendarTodoIndicators();}catch(_e){}
  return st;
}
window.__coFinish=async function(){
  try{coMobileCapture();window.__mobileCaseWizard?.captureDocument();await coSaveDraft(false,true);}catch(error){return coActionError(error);}
  let st;try{st=await coCloseHousekeeping();await coSaveDraft(true,true);}catch(error){return coActionError(new Error('Fallabschluss noch nicht vollständig abgeschlossen. Bereits ausgeführte Änderungen bleiben erhalten. '+error.message));}
  try{window.__docCycleKit&&window.__docCycleKit.hideReturn();}catch(_e){}
  window.__coClose();
  const zusatz=st?(' Aufgeräumt: '+st.fristen+' Frist(en) erledigt, '+st.todos+' Aufgabe(n) abgehakt'+(st.events?(', '+st.events+' künftige(r) Termin(e) entfernt'):'')+'.'):'';
  try{if(typeof goStart==='function')goStart();}catch(_e){}
  toast('Fallabschluss abgeschlossen. Der Lauf ist gespeichert.'+zusatz);
};
{const finish=window.__coFinish;let busy=false;window.__coFinish=async function(){if(busy)return false;busy=true;try{return await finish.apply(this,arguments);}finally{busy=false;}};}


// ---------- Schritt 8: Abschluss – Zusammenfassung (2026-07-18) ----------
function renderCoFinish(){
  const docs=(CO.docPlan||[]);
  const stTxt=d=>d.done.send?'versendet':(d.done.export?'exportiert':(d.done.editor?'entworfen':'offen'));
  const docZeilen=docs.map(d=>`<div class="ci-sum-row"><span class="ic">${d.done.send?'✅':(d.done.export?'📤':(d.done.editor?'📝':'○'))}</span><span class="t">${esc(d.title)}</span><span class="s">${stTxt(d)}</span></div>`).join('');
  const ende=(typeof window.__isoToGermanDate==='function'&&window.__isoToGermanDate(CO.endDate))||CO.endDate||'—';
  frame(`<div class="ci-card"><h2>8 · Zusammenfassung und Abschluss</h2>
    <div class="ci-sum-grid">
      <div class="ci-sum-box"><b>Abschlussgrund</b>${esc(CO.reason||'—')}</div>
      <div class="ci-sum-box"><b>Betreuungsende</b>${esc(ende)}</div>
      <div class="ci-sum-box"><b>Übergabe an</b>${esc(CO.recipient||'—')}</div>
      <div class="ci-sum-box"><b>Schlussdokumente</b>${docs.filter(d=>d.done.send).length} von ${docs.length} versendet</div>
    </div>
    <h3 class="ci-sum-h">Dokumente (${docs.length})</h3>
    ${docZeilen||'<p class="desc">Keine Dokumente im Plan.</p>'}
    <p class="desc" style="margin-top:12px">„Abschließen" erledigt das Aufräumen (offene Fristen/Aufgaben/Termine des Falls) und führt zurück zur Hauptseite. Die Archivierung erfolgt – falls gewünscht – in Schritt 7.</p>
    <div class="ci-foot"><button class="ci-btn ghost" onclick="window.__coBack(6)">← Zurück</button><div class="spacer"></div><button class="ci-btn" onclick="return window.__coFinish()">Fallabschluss abschließen &amp; zur Hauptseite ✓</button></div>
  </div>`);
}
// Navigation
window.__coBack=function(step){coOpenGeneration++;CO.step=step;const R=[renderReason,renderOpen,renderReports,renderHand,renderPkg,renderCoDocCycle,renderArchive,renderCoFinish];R[step]&&R[step]();};
window.__coSaveAndClose=async function(){if(await window.__coSaveNow()===false)return false;window.__coClose();return true;};
window.__coClose=function(){coOpenGeneration++;try{window.__docInline&&window.__docInline.restore();}catch(_e){}CO._docOpen=null;const ov=document.getElementById('coOverlay');if(ov)ov.classList.remove('ci-open');try{if(typeof goStart==='function')goStart();}catch(_e){}};
window.openCaseOuttake=function(){coOpenGeneration++;try{window.__docInline?.restore();}catch(_e){}CO._docOpen=null;CO.caseId=coActiveCaseRef().caseId;CO.caseLabel=fullNm();CO._collapsed={};CO._openTasks=undefined;CO._openEvents=undefined;CO._openInbox=undefined;CO._openInvoices=undefined;CO._openReload=true;CO.ack={};CO.step=0;CO.reason='';CO.endDate='';CO.recipient='';CO.recipientType='';CO.settlementMode='rechnung';CO.recAddr={};CO.checks={};CO.draftId='';CO.docPlan=[];CO.maxStep=0;CO.docSeeded=false;CO._editRow=null;CO.retCal=true;CO.retYears=10;CO.retEventId='';renderReason();};

function triggerHTML(){return `<button type="button" class="service-accounts-btn no-print" data-caseouttake-menu onclick="window.openCaseOuttake()"><span style="display:flex;align-items:center;gap:9px"><span class="nav-icon-svg"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg></span><span>Fallabschluss (Outtake)</span></span><span class="ai-status-indicator" data-caseouttake-count title="Offene Fallabschluss-Läufe" style="margin-left:auto">•</span></button>`}
function install(){document.querySelectorAll('.sidebar-bottom').forEach(box=>{if(box.querySelector('[data-caseouttake-menu]'))return;box.insertAdjacentHTML('beforeend',triggerHTML())})}
/* Indikator (Nutzerwunsch): Anzahl OFFENER Fallabschluss-Läufe (status≠abgeschlossen); 0 = neutral. */
async function refreshOuttakeIndicator(){
  let open=0;
  try{const list=await window.__coStoreLoad();open=(Array.isArray(list)?list:[]).filter(e=>e&&e.status!=='abgeschlossen').length;}catch(_e){open=0;}
  document.querySelectorAll('[data-caseouttake-count]').forEach(el=>{
    el.className='ai-status-indicator';
    el.textContent=open?String(open):'•';
    el.title=open?(open+(open===1?' offener Fallabschluss-Lauf':' offene Fallabschluss-Läufe')):'Keine offenen Fallabschluss-Läufe';
  });
}
window.__refreshOuttakeIndicator=refreshOuttakeIndicator;
window.addEventListener('appLoginReady',install);
window.addEventListener('appLoginReady',()=>setTimeout(refreshOuttakeIndicator,900));
setTimeout(install,820);
setTimeout(refreshOuttakeIndicator,1300);
setInterval(refreshOuttakeIndicator,20000);
})();
