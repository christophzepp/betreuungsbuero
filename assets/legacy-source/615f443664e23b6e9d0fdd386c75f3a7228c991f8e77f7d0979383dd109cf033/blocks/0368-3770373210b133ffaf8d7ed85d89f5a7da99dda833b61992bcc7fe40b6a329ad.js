
(function(){
'use strict';
/* Block 2 (Nutzerwunsch): großer, geführter Fallbeginn (Intake). Vollbild-Assistent (Design an das
   Admin-Panel angelehnt), erreichbar aus dem Submenü „Fallorganisation". Ablauf: Basisdaten →
   Massen-/Ordner-Upload → lokale OCR → KI-Analyse (JSON-Export/-Import für große Mengen ODER
   KI-Direktverbindung mit Datenmengen-Warnung) → automatische Befüllung ALLER datentragenden Module
   → Prüfen & Übernehmen → wichtigste Dokumente umbenannt als ZIP → Übergang zur Arbeitsfläche. */
function esc(s){return window.esc?window.esc(s==null?'':String(s)):String(s==null?'':s)}
function att(s){return window.escAttr?window.escAttr(s==null?'':String(s)):String(s==null?'':s)}
function humanSize(b){b=+b||0;return b<1024?b+' B':b<1048576?(b/1024).toFixed(1)+' KB':(b/1048576).toFixed(1)+' MB'}
function yymmdd(iso){const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(iso||'');if(m)return m[1].slice(2)+m[2]+m[3];const d=new Date();return String(d.getFullYear()).slice(2)+String(d.getMonth()+1).padStart(2,'0')+String(d.getDate()).padStart(2,'0')}
function sanitize(s){return String(s||'').replace(/[\\/:*?"<>|]+/g,' ').replace(/\s+/g,' ').trim()}

const S={step:0,base:{firstName:'',lastName:'',birthDate:'',fileNumber:'',courtName:'',startDate:''},files:[],ocr:[],ocrDone:false,extract:null,applyFlags:{},targetMode:'new',targetCaseId:'',legalDeadlineMode:'suggest',draftId:'',fileNames:[],docPlan:[]};
/* ===== Zwischenstand-Persistenz + Zielfall-Wahl (Nutzerwunsch 2026-07-17) =====
   Jeder Bildschirmwechsel sichert den Stand automatisch: online im geteilten Server-JSON-Speicher
   (/api/office-json/case_intakes), lokal in der Büroorga-JSON (bueroLocal.caseIntakes). NICHT
   gesichert werden die Datei-BYTES (gleicher Entscheid wie beim Posteingang lokal) – wohl aber
   Dateinamen, OCR-Texte, KI-Ergebnis und Häkchen, also alles Teure. Abgeschlossene Läufe bleiben
   mit status='abgeschlossen' zum Nachschlagen; Liste im Startbildschirm (__ciRenderStartList). */
/* OCR-Auslagerung Fallbeginn: Nur der große Volltext wandert aus dem normalen Zustand.
   Online liegt er in SQLite, lokal/außen in einer versionierten IndexedDB-Zweitschrift.
   Scheitert IndexedDB, bleibt der Volltext verlustfrei im bisherigen Feld. */
function ciOnline(){return !!(window.__runtimeCapabilities?window.__runtimeCapabilities().hasServer:window.__appMode==='online');}
function ciClone(v){return JSON.parse(JSON.stringify(v==null?null:v));}
function ciOcrMeta(payload){
  const list=Array.isArray(payload)?payload:[];
  return {available:list.length>0,itemCount:list.length,textLength:list.reduce((n,x)=>n+String(x&&x.text||'').length,0)};
}
async function ciOcrHash(payload){
  const bytes=new TextEncoder().encode(JSON.stringify(Array.isArray(payload)?payload:[]));
  const digest=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(digest)).map(x=>x.toString(16).padStart(2,'0')).join('');
}
async function ciOcrVerify(payload,ref){
  const meta=ciOcrMeta(payload);const hash=await ciOcrHash(payload);ref=ref||{};
  if(ref.sha256&&ref.sha256!==hash)throw new Error('OCR-Prüfsumme stimmt nicht.');
  if(ref.itemCount!=null&&Number(ref.itemCount)!==meta.itemCount)throw new Error('OCR-Anzahl stimmt nicht.');
  if(ref.textLength!=null&&Number(ref.textLength)!==meta.textLength)throw new Error('OCR-Textlänge stimmt nicht.');
  return Object.assign(meta,{sha256:hash,updatedAt:ref.updatedAt||new Date().toISOString()});
}
function ciOcrDb(){
  return new Promise((resolve,reject)=>{
    if(!window.indexedDB)return reject(new Error('IndexedDB ist nicht verfügbar.'));
    const req=indexedDB.open('betreuungsbuero-intake-ocr',1);
    req.onupgradeneeded=()=>{const db=req.result;if(!db.objectStoreNames.contains('ocr'))db.createObjectStore('ocr',{keyPath:'draftId'});};
    req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error||new Error('IndexedDB konnte nicht geöffnet werden.'));
  });
}
async function ciOcrPut(draftId,payload){
  const list=ciClone(Array.isArray(payload)?payload:[]);
  const meta=await ciOcrVerify(list);
  const db=await ciOcrDb();
  await new Promise((resolve,reject)=>{const tx=db.transaction('ocr','readwrite');tx.objectStore('ocr').put({draftId:String(draftId),version:1,payload:list,meta:meta});tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});
  db.close();return Object.assign({draftId:String(draftId),version:1},meta);
}
async function ciOcrGet(draftId,ref){
  const db=await ciOcrDb();
  const row=await new Promise((resolve,reject)=>{const req=db.transaction('ocr','readonly').objectStore('ocr').get(String(draftId));req.onsuccess=()=>resolve(req.result||null);req.onerror=()=>reject(req.error);});
  db.close();if(!row)throw new Error('Der lokale OCR-Volltext fehlt.');
  await ciOcrVerify(row.payload,ref||row.meta);return ciClone(row.payload);
}
async function ciOcrDelete(draftId){
  try{const db=await ciOcrDb();await new Promise((resolve,reject)=>{const tx=db.transaction('ocr','readwrite');tx.objectStore('ocr').delete(String(draftId));tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});db.close();}catch(_e){}
}
async function ciHydrateEntry(entry){
  const copy=ciClone(entry||{});copy.state=copy.state||{};
  if(Array.isArray(copy.state.ocr)){await ciOcrVerify(copy.state.ocr,copy.state.ocrRef);return copy;}
  const ref=copy.state.ocrRef;
  if(!ref||!ref.available){copy.state.ocr=[];return copy;}
  if(ciOnline()){
    const r=await fetch('/api/office-json/case_intakes/ocr/'+encodeURIComponent(copy.id),{credentials:'same-origin'});
    if(!r.ok)throw new Error('OCR-Volltext konnte nicht nachgeladen werden (HTTP '+r.status+').');
    const j=await r.json();await ciOcrVerify(j.ocr,j.meta||ref);copy.state.ocr=j.ocr;
  }else copy.state.ocr=await ciOcrGet(copy.id,ref);
  return copy;
}
window.__ciHydrateAll=async function(entries){
  const out=[];for(const entry of (Array.isArray(entries)?entries:[]))out.push(await ciHydrateEntry(entry));return out;
};
window.__ciVerifyEntries=async function(entries){
  let count=0;for(const entry of (Array.isArray(entries)?entries:[])){const state=entry&&entry.state||{};if(Array.isArray(state.ocr)){await ciOcrVerify(state.ocr,state.ocrRef);count++;}}return count;
};
async function ciStoreLoad(strict){
  if(ciOnline()){try{const r=await fetch('/api/office-json/case_intakes',{credentials:'same-origin'});if(r.ok){const d=await r.json();return Array.isArray(d.data&&d.data.entries)?d.data.entries:[];}throw new Error('Gespeicherte Läufe konnten nicht geladen werden (HTTP '+r.status+').');}catch(error){if(strict)throw error;}return [];}
  window.bueroLocal=window.bueroLocal||{};return Array.isArray(window.bueroLocal.caseIntakes)?window.bueroLocal.caseIntakes:[];
}
window.__ciStoreLoad=ciStoreLoad; /* Dashboard-Detailliste Fallbeginn */
async function ciStoreSave(list){
  if(ciOnline()){const r=await fetch('/api/office-json/case_intakes',{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({data:{entries:list}})});if(!r.ok)throw new Error('Fallbeginn konnte nicht gespeichert werden.');return;}
  const light=ciClone(Array.isArray(list)?list:[]);
  for(const entry of light){
    const state=entry&&entry.state;if(!entry||!entry.id||!state||!Array.isArray(state.ocr))continue;
    try{
      const ref=await ciOcrPut(entry.id,state.ocr);
      /* In der Außendienstdatei bleibt die eingebettete OCR-Liste unverändert im Zustand:
         IndexedDB ist dort nur Zweitschrift. So erscheint unveränderter OCR-Text nicht als
         Löschung/Neuanlage in der kleinen Drei-Wege-Rückgabedatei. */
      const fieldMode=window.__runtimeMode&&window.__runtimeMode()==='fieldService';
      if(!fieldMode){state.ocrRef=ref;delete state.ocr;}
    }catch(_e){/* verlustfreier Rückfall: Volltext bleibt inline */}
  }
  window.bueroLocal=window.bueroLocal||{};window.bueroLocal.caseIntakes=light;try{window.saveBueroLocal()}catch(_e){}
}
window.__ciStoreSave=ciStoreSave;
let ciSaveTimer=null,ciPendingSave=null,ciSaveQueue=Promise.resolve();
// Snapshot before any await; serialize read/modify/write so overlapping saves cannot lose a run.
function ciSaveDraft(fertig,force){
  if(!S.draftId){if(!force&&!(S.base.firstName||S.base.lastName||S.files.length||S.extract))return;S.draftId='ci-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,7);}
  clearTimeout(ciSaveTimer);
  const entry=JSON.parse(JSON.stringify({id:S.draftId,label:ciCaseLabel()||'(unbenannt)',status:fertig?'abgeschlossen':'offen',updatedAt:new Date().toISOString(),
        state:{step:S.step,base:S.base,targetMode:S.targetMode,targetCaseId:S.targetCaseId,legalDeadlineMode:S.legalDeadlineMode||'suggest',fileNames:S.files.length?S.files.map(f=>f&&f.name||'').filter(Boolean):S.fileNames,ocr:S.ocr,ocrDone:S.ocrDone,extract:S.extract,applyFlags:S.applyFlags,docPlan:S.docPlan||[],bankCheck:S.bankCheck||{},folderPlan:S.folderPlan||null,urkFiled:!!S.urkFiled,nsaRemoved:!!S.nsaRemoved,maxStep:Math.max(S.maxStep||0,S.step)}}));
  const enqueue=job=>{const task=ciSaveQueue.catch(()=>{}).then(async()=>{
    const list=(await ciStoreLoad(true)).slice(),i=list.findIndex(x=>x&&x.id===job.id);
    if(i>=0&&list[i].status==='abgeschlossen'&&job.status!=='abgeschlossen')job.status='abgeschlossen';
    if(i>=0)list[i]=job;else list.unshift(job);
    await ciStoreSave(list);
    try{window.__ciRenderStartList&&window.__ciRenderStartList();}catch(_e){}
    return true;
  });ciSaveQueue=task;return task;};
  const background=job=>enqueue(job).catch(error=>{window.__desktopCaseWizard?.saveStatus('ci',job.id,'error');toast('Zwischenstand konnte nicht gespeichert werden: '+error.message);}).then(ok=>{if(ok)window.__desktopCaseWizard?.saveStatus('ci',job.id,'saved');});
  if(ciPendingSave&&ciPendingSave.id!==entry.id)background(ciPendingSave);
  ciPendingSave=null;
  window.__desktopCaseWizard?.saveStatus('ci',entry.id,'saving');
  if(force)return enqueue(entry).then(ok=>{window.__desktopCaseWizard?.saveStatus('ci',entry.id,'saved');return ok;},error=>{window.__desktopCaseWizard?.saveStatus('ci',entry.id,'error');throw error;});
  ciPendingSave=entry;
  ciSaveTimer=setTimeout(()=>{const job=ciPendingSave;ciPendingSave=null;if(job)background(job);},400);
}
function ciMobileCapture(){
  if(!document.getElementById('ciOverlay')?.classList.contains('ci-open'))return;
  const fields={ciFn:'firstName',ciLn:'lastName',ciBd:'birthDate',ciAz:'fileNumber',ciCourt:'courtName',ciStart:'startDate'};
  for(const [id,key] of Object.entries(fields)){const el=document.getElementById(id);if(el)S.base[key]=el.value;}
  for(const [id,key] of [['ciLegalDeadlines','legalDeadlineMode'],['ciTarget','targetMode'],['ciTargetCase','targetCaseId']]){const el=document.getElementById(id);if(el)S[key]=el.value;}
}
window.__ciSaveNow=async function(){try{ciMobileCapture();window.__mobileCaseWizard?.captureDocument();await ciSaveDraft(false,true);toast('Zwischenstand des Fallbeginns gespeichert.');return true;}catch(error){toast('Speichern fehlgeschlagen: '+error.message);return false;}};
// Auswahl gespeicherter Läufe DIREKT auf der Modul-Startseite (Schritt 1) - zusätzlich zur
// Liste im App-Startbildschirm. Async nachgeladen, weil der Store online liegt.
window.__ciRenderSavedInline=async function(){
  const box=document.getElementById('ciSavedInline');if(!box)return;
  try{
    const list=await ciStoreLoad();
    if(!Array.isArray(list)||!list.length){box.innerHTML='';return;}
    const zeile=e=>`<div style="display:flex;align-items:center;gap:10px;justify-content:space-between;border:1px solid var(--line);border-radius:8px;padding:6px 10px;margin-top:6px;flex-wrap:wrap"><div style="min-width:0"><strong>${esc(e.label||'—')}</strong> <span style="font-size:11px;font-weight:700;border-radius:20px;padding:2px 8px;background:${e.status==='abgeschlossen'?'#e6f2e8;color:#237a3b':'#fdf3e2;color:#a36400'}">${e.status==='abgeschlossen'?'abgeschlossen':'offen'}</span> <span style="font-size:11.5px;color:var(--muted)">${esc(String(e.updatedAt||'').slice(0,10))}</span></div><div class="button-row" style="margin:0"><button type="button" class="btn light" onclick="window.__ciResume('${att(e.id)}')">${e.status==='abgeschlossen'?'Ansehen':'Fortsetzen'}</button><button type="button" class="btn light" onclick="window.__ciDeleteSaved('${att(e.id)}').then(()=>window.__ciRenderSavedInline())">Löschen</button></div></div>`;
    box.innerHTML=`<div class="ci-card" style="margin-bottom:14px"><h2 style="margin-top:0">Gespeicherte Läufe</h2><p class="desc">Zwischenstände und abgeschlossene Fallbeginn-Läufe – zum Fortsetzen oder Nachschlagen.</p>${list.map(zeile).join('')}</div>`;
  }catch(_e){box.innerHTML='';}
};
window.__ciResume=async function(id){
  if(S.draftId&&document.getElementById('ciOverlay')?.classList.contains('ci-open')&&await window.__ciSaveNow()===false)return false;
  try{window.__docInline?.restore();}catch(_e){}
  const list=await ciStoreLoad();const e=list.find(x=>x&&x.id===id);
  if(!e){toast('Gespeicherter Fallbeginn nicht gefunden.');return;}
  const st=e.state||{};
  S._docOpen=null;S.step=Math.min(Math.max(Number(st.step)||0,0),8);
  S.base={firstName:'',lastName:'',birthDate:'',fileNumber:'',courtName:'',startDate:'',...(st.base||{})};
  S.targetMode=st.targetMode||'new';S.targetCaseId=st.targetCaseId||'';
  S.legalDeadlineMode=st.legalDeadlineMode||'suggest';
  S.files=[];S.fileNames=Array.isArray(st.fileNames)?st.fileNames:[];
  // normalizeExtract: gespeicherte Drafts können TEIL-Extracte tragen (ältere Läufe vor der
  // Schema-Erweiterung 2026-07-17 oder abgebrochene KI-Antworten) - ohne Normalisierung crasht
  // renderReview an fehlenden Arrays (e.contacts.length).
  let ocrState=e;try{ocrState=await ciHydrateEntry(e);}catch(err){toast('OCR-Volltext konnte nicht geladen werden: '+String(err&&err.message||err));}
  S.ocr = Array.isArray(ocrState.state&&ocrState.state.ocr)?ocrState.state.ocr:[];S.ocrDone=!!st.ocrDone;S.extract=st.extract?normalizeExtract(st.extract):null;S.applyFlags=st.applyFlags||{};
  S.docPlan=Array.isArray(st.docPlan)?st.docPlan:[];S.bankCheck=st.bankCheck||{};S.folderPlan=st.folderPlan||null;S.urkFiled=!!st.urkFiled;S.nsaRemoved=!!st.nsaRemoved;S.maxStep=Math.max(Number(st.maxStep)||0,S.step);
  S.draftId=e.id;
  renderStep();
  if(S.fileNames.length&&!S.files.length){
    const n=await ciRestoreIntakeFiles();
    if(n){toast(n+' Datei(en) aus dem Server-Zwischenspeicher wiederhergestellt – der Lauf ist vollständig fortsetzbar.');renderStep();}
    else toast('Hinweis: Zu diesem Lauf liegen keine Dateien im Server-Zwischenspeicher – OCR-Texte und KI-Ergebnis sind erhalten. Für ZIP oder Neu-Analyse die Dateien erneut hochladen.');
  }
};
window.__ciDeleteSaved=async function(id){
  if(!confirm('Diesen gespeicherten Fallbeginn-Lauf löschen?'))return false;
  try{
    if(ciPendingSave?.id===id){clearTimeout(ciSaveTimer);ciPendingSave=null;}
    await ciSaveQueue.catch(()=>{});
    await ciStoreSave((await ciStoreLoad(true)).filter(x=>x&&x.id!==id));
    ciDeleteIntakeStore(id);await ciOcrDelete(id);
    try{window.__ciRenderStartList&&window.__ciRenderStartList();}catch(_e){}
    return true;
  }catch(error){toast('Löschen fehlgeschlagen: '+error.message);return false;}
};
const STEPS=['Basisdaten','Dokumente','Texterkennung','KI-Analyse','Prüfen & Übernehmen','Ordnerstruktur','Dokumente sichern','Dokumente erstellen & versenden','Abschluss'];

// ---------- Extraktions-Schema (für JSON-Export + Direkt-API) ----------
function extractSchema(){
  const s={type:'string'};
  return {type:'object',additionalProperties:false,required:['person','care','contacts','fristen','health','approvals','assets','benefits','identifiers','insurances','banks','socialNetwork','accommodation','provisions','expenses','schulden','dokuEntries','personalContacts','documentsToCreate','handkasse','assetManagement','appointments','tasks','followUps','goalDecisionChanges','folderStructure','documentsToKeep'],properties:{
    person:{type:'object',additionalProperties:false,required:['salutation','title','firstName','lastName','birthName','birthDate','gender','birthPlace','birthCountry','nationality','nationality2','maritalStatus','maritalSince','religion','street','houseNumber','houseLetter','postalCode','city','postbox','country','foreignCity','institution','phone','mobile','email'],properties:{salutation:s,title:s,firstName:s,lastName:s,birthName:s,birthDate:s,gender:s,birthPlace:s,birthCountry:s,nationality:s,nationality2:s,maritalStatus:s,maritalSince:s,religion:s,street:s,houseNumber:s,houseLetter:s,postalCode:s,city:s,postbox:s,country:s,foreignCity:s,institution:s,phone:s,mobile:s,email:s}},
    care:{type:'object',additionalProperties:false,required:['fileNumber','courtName','courtStreet','courtPostal','courtCity','courtPostbox','authorityName','authorityStreet','authorityPostal','authorityCity','authorityFileNumber','startDate','taskAreas'],properties:{fileNumber:s,courtName:s,courtStreet:s,courtPostal:s,courtCity:s,courtPostbox:s,authorityName:s,authorityStreet:s,authorityPostal:s,authorityCity:s,authorityFileNumber:s,startDate:s,taskAreas:{type:'array',items:s}}},
    contacts:{type:'array',items:{type:'object',additionalProperties:false,required:['role','institution','salutation','title','firstName','lastName','street','house','postal','city','phone','email','fax','status'],properties:{role:s,institution:s,salutation:s,title:s,firstName:s,lastName:s,street:s,house:s,postal:s,city:s,phone:s,email:s,fax:s,status:s}}},
    fristen:{type:'array',items:{type:'object',additionalProperties:false,required:['title','category','institution','baseDate','dueDate','note'],properties:{title:s,category:s,institution:s,baseDate:s,dueDate:s,note:s}}},
    health:{type:'object',additionalProperties:false,required:['bloodType','allergies','disabilityDegree','marks','careLevel','valueStamp','diagnoses','medications','notes','appointments','hospital','procedures'],properties:{bloodType:s,allergies:{type:'array',items:s},disabilityDegree:s,marks:{type:'array',items:s},careLevel:s,valueStamp:s,notes:s,diagnoses:{type:'array',items:{type:'object',additionalProperties:false,required:['icd','text','since'],properties:{icd:s,text:s,since:s}}},medications:{type:'array',items:{type:'object',additionalProperties:false,required:['name','dose','schedule'],properties:{name:s,dose:s,schedule:s}}},appointments:{type:'array',items:{type:'object',additionalProperties:false,required:['doctor','reason','from','to','note','recommendation'],properties:{doctor:s,reason:s,from:s,to:s,note:s,recommendation:s}}},hospital:{type:'array',items:{type:'object',additionalProperties:false,required:['clinic','reason','from','to','note','recommendation'],properties:{clinic:s,reason:s,from:s,to:s,note:s,recommendation:s}}},procedures:{type:'array',items:{type:'object',additionalProperties:false,required:['procedure','doctor','from','to','note','recommendation'],properties:{procedure:s,doctor:s,from:s,to:s,note:s,recommendation:s}}}}},
    approvals:{type:'array',items:{type:'object',additionalProperties:false,required:['art','vorgang','wille','status','note'],properties:{art:s,vorgang:s,wille:s,status:s,note:s}}},
    assets:{type:'array',items:{type:'object',additionalProperties:false,required:['type','description','value'],properties:{type:s,description:s,value:s}}},
    benefits:{type:'array',items:{type:'object',additionalProperties:false,required:['type','provider','amount','note'],properties:{type:s,provider:s,amount:s,note:s}}},
    identifiers:{type:'array',items:{type:'object',additionalProperties:false,required:['type','number','validUntil','status'],properties:{type:s,number:s,validUntil:s,status:s}}},
    insurances:{type:'array',items:{type:'object',additionalProperties:false,required:['type','institution','number','details'],properties:{type:s,institution:s,number:s,details:s}}},
    banks:{type:'array',items:{type:'object',additionalProperties:false,required:['type','institution','iban','bic','accountHolder'],properties:{type:s,institution:s,iban:s,bic:s,accountHolder:s}}},
    socialNetwork:{type:'array',items:{type:'object',additionalProperties:false,required:['role','firstName','lastName','detail','phone','email'],properties:{role:s,firstName:s,lastName:s,detail:s,phone:s,email:s}}},
    accommodation:{type:'object',additionalProperties:false,required:['type','institution','monthlyCost','basicRent','heatingCosts','heating','hotWaterPreparation'],properties:{type:s,institution:s,monthlyCost:s,basicRent:s,heatingCosts:s,heating:s,hotWaterPreparation:s}},
    provisions:{type:'object',additionalProperties:false,required:['vorsorgevollmacht','patientenverfuegung','betreuungsverfuegung','testament','vorsorgeregister'],properties:{vorsorgevollmacht:s,patientenverfuegung:s,betreuungsverfuegung:s,testament:s,vorsorgeregister:s}},
    expenses:{type:'array',items:{type:'object',additionalProperties:false,required:['category','description','creditor','frequency','amount'],properties:{category:s,description:s,creditor:s,frequency:s,amount:s}}},
    schulden:{type:'array',items:{type:'object',additionalProperties:false,required:['glaeubiger','kategorie','aktenzeichen','betrag','mahnkosten','bearbeitungskosten','prozesskosten','ratenhoehe','ratenintervall','dauerauftrag','forderungsbeginn','verwendungszweck','iban','bic','kontoinhaber','bankname','status'],properties:{glaeubiger:s,kategorie:s,aktenzeichen:s,betrag:s,mahnkosten:s,bearbeitungskosten:s,prozesskosten:s,ratenhoehe:s,ratenintervall:s,dauerauftrag:{type:'boolean'},forderungsbeginn:s,verwendungszweck:s,iban:s,bic:s,kontoinhaber:s,bankname:s,status:s}}},
    dokuEntries:{type:'array',items:{type:'object',additionalProperties:false,required:['date','actorGroup','actor','type','detail','freeDetail'],properties:{date:s,actorGroup:s,actor:s,type:s,detail:s,freeDetail:s}}},
    personalContacts:{type:'array',items:{type:'object',additionalProperties:false,required:['date','art','note'],properties:{date:s,art:s,note:s}}},
    documentsToCreate:{type:'array',items:{type:'object',additionalProperties:false,required:['docType','title','reason','recipient'],properties:{docType:s,title:s,reason:s,recipient:s}}},
    handkasse:{type:'array',items:{type:'object',additionalProperties:false,required:['date','type','recipient','purpose','amount'],properties:{date:s,type:s,recipient:s,purpose:s,amount:s}}},
    assetManagement:{type:'array',items:{type:'object',additionalProperties:false,required:['type','amount','method'],properties:{type:s,amount:s,method:s}}},
    appointments:{type:'array',items:{type:'object',additionalProperties:false,required:['title','date','time','endTime','allDay','location','recurrence','note'],properties:{title:s,date:s,time:s,endTime:s,allDay:{type:'boolean'},location:s,recurrence:s,note:s}}},
    tasks:{type:'array',items:{type:'object',additionalProperties:false,required:['title','dueDate','priority','recurrence','note'],properties:{title:s,dueDate:s,priority:s,recurrence:s,note:s}}},
    followUps:{type:'array',items:{type:'object',additionalProperties:false,required:['title','dueDate','priority','note','reason'],properties:{title:s,dueDate:s,priority:s,note:s,reason:s}}},
    goalDecisionChanges:ciGdpChangeSchema(),
    folderStructure:{type:'array',items:s},
    documentsToKeep:{type:'array',items:{type:'object',additionalProperties:false,required:['fileName','sender','shortDesc','date','reason','keep','folder'],properties:{fileName:s,sender:s,shortDesc:s,date:s,reason:s,keep:{type:'boolean'},folder:s}}}
  }};
}
function extractInstruction(){return window.__aiTpl('ci.extract');}

// ---------- Overlay / Stepper ----------
function ensureOverlay(){
  let ov=document.getElementById('ciOverlay');
  if(!ov){ov=document.createElement('div');ov.id='ciOverlay';document.body.appendChild(ov);}
  return ov;
}
function stepsHTML(){return `<div class="ci-steps">${STEPS.map((t,i)=>`<div class="ci-step ${i===S.step?'active':''} ${i<S.step?'done':''}"><span class="n">${i<S.step?'✓':(i+1)}</span>${esc(t)}</div>`).join('')}</div>`;}
// DD.MM.YYYY fuer die Kopfzeile (ISO und deutsches Format werden durchgereicht bzw. gewandelt).
function ciDeDate(v){const t=String(v||'').trim();const m=t.match(/^(\d{4})-(\d{2})-(\d{2})/);return m?(m[3]+'.'+m[2]+'.'+m[1]):t;}
// Kopfzeile im Muster "Vorname Nachname (*01.01.1990) · Amtsgericht (Az.: XXXX) · Beginn 01.02.2024"
function ciHeaderSub(){
  const b=S.base||{};
  const name=((b.firstName||'')+' '+(b.lastName||'')).trim();
  if(!name)return 'Neuer Fall';
  const teile=[name+(b.birthDate?(' (*'+ciDeDate(b.birthDate)+')'):'')];
  if(b.courtName)teile.push(b.courtName+(b.fileNumber?(' (Az.: '+b.fileNumber+')'):''));
  else if(b.fileNumber)teile.push('Az.: '+b.fileNumber);
  if(b.startDate)teile.push('Beginn '+ciDeDate(b.startDate));
  return teile.join(' · ');
}
function frame(bodyHTML){
  try{window.__docInline&&window.__docInline.restore();}catch(_e){} // adoptierte Editor-/Modal-Knoten retten
  ciSaveDraft(); // jeder Bildschirm sichert den Zwischenstand (debounced; s. Persistenz-Kommentar oben)
  const ov=ensureOverlay();
  ov.innerHTML=`<div class="ci-head"><h1>Fallbeginn – geführter Intake</h1><span class="ci-sub">${esc(ciHeaderSub())}</span><button class="ci-close" title="Aktuellen Stand speichern – Fortsetzen jederzeit über die Modul-Startseite oder den Startbildschirm" onclick="return window.__ciSaveNow()">Zwischenstand speichern</button><button class="ci-close" style="margin-left:0" onclick="return window.__ciSaveAndClose()">Speichern und schließen</button></div>${stepsHTML()}<div class="ci-body"><nav class="ci-nav">${ciNavHTML()}</nav><div class="ci-panel">${bodyHTML}</div></div>`;
  ciNavCss();
  ciHideReturnBtn(); // Overlay ist offen - ein noch sichtbarer „Zurück zum …"-Knopf wäre irreführend
  ov.classList.add('ci-open');
  window.__mobileCaseWizard?.prepare(ov,{kind:'ci',step:S.step,steps:STEPS,subtitle:ciHeaderSub(),draft:S.draftId,getDraft:()=>S.draftId,docs:S.docPlan||[],open:S._docOpen,capture:ciMobileCapture,queueSave:ciSaveDraft,save:window.__ciSaveNow,close:window.__ciClose,go:window.__ciNavGo,redraw:renderStep,collapse:window.__ciDocCollapse});
  // Modul-Startseite (Schritt 1) zeigt die gespeicherten Läufe direkt an (Container in renderBase).
  if(S.step===0){try{window.__ciRenderSavedInline&&window.__ciRenderSavedInline();}catch(_e){}}
}
function status(id,msg,kind){const el=document.getElementById(id);if(el){el.textContent=msg||'';el.className='ci-status'+(kind?(' '+kind):'');}}

// ---------- Schritt 1: Basisdaten ----------
function ciCaseDisplay(c,id){
  const label=String(c&&c.label||id||'');
  let raw=String(c&&c.birthDate||'');
  try{if(!raw){const d=c&&c.data||{},cd=(d.stammdaten&&(d.stammdaten.person||d.stammdaten.care))?d.stammdaten:(d.caseData||d.stammdaten||d);raw=String(cd&&cd.person&&cd.person.birthDate||'');}}catch(_e){}
  const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  return label+(m?' (geb. '+m[3]+'.'+m[2]+'.'+m[1]+')':'');
}
function renderBase(){
  const zielKarte=ciOnline()?`<div class="ci-card" style="margin-bottom:14px"><h2 style="margin-top:0">Ziel der Übernahme</h2><p class="desc">Wohin sollen die erkannten Daten am Ende fließen? „Bestehenden Fall ergänzen" schaltet die Fall-Auswahl frei.</p>
    <div class="ci-grid">
      <div class="ci-fld"><label>Ziel der Übernahme</label><select id="ciTarget" onchange="window.__ciTargetChanged(this.value)"><option value="new" ${S.targetMode!=='existing'?'selected':''}>Neuen Fall anlegen</option><option value="existing" ${S.targetMode==='existing'?'selected':''}>Bestehenden Fall ergänzen</option></select></div>
      <div class="ci-fld"><label>Bestehender Fall</label><select id="ciTargetCase" onchange="window.__ciTargetCaseChanged(this.value)" ${S.targetMode==='existing'?'':'disabled'} title="${S.targetMode==='existing'?'':'Erst „Bestehenden Fall ergänzen" wählen'}">${[...((window.__onlineCaseCache&&window.__onlineCaseCache.entries)?window.__onlineCaseCache.entries():[])].map(([id,c])=>`<option value="${att(id)}" ${String(S.targetCaseId)===String(id)?'selected':''}>${esc(ciCaseDisplay(c,id))}</option>`).join('')||'<option value="">– keine Fälle geladen –</option>'}</select></div>
    </div></div>`:'';
  frame(`<div id="ciSavedInline"></div>${zielKarte}<div class="ci-card"><h2>1 · Basisdaten des Falls</h2><p class="desc">Die Grunddaten der betreuten Person. Diese bilden die Basis; alle weiteren Daten erkennt anschließend die KI aus den Unterlagen.</p>
    <div class="ci-grid">
      <div class="ci-fld"><label>Vorname</label><input id="ciFn" value="${att(S.base.firstName)}"></div>
      <div class="ci-fld"><label>Nachname</label><input id="ciLn" value="${att(S.base.lastName)}"></div>
      <div class="ci-fld"><label>Geburtsdatum</label><input id="ciBd" type="date" value="${att(S.base.birthDate)}"></div>
      <div class="ci-fld"><label>Aktenzeichen</label><input id="ciAz" value="${att(S.base.fileNumber)}"></div>
      <div class="ci-fld"><label>Amtsgericht / Betreuungsgericht</label><input id="ciCourt" value="${att(S.base.courtName)}"></div>
      <div class="ci-fld"><label>Betreuungsbeginn</label><input id="ciStart" type="date" value="${att(S.base.startDate)}"></div>
      <div class="ci-fld"><label>Gesetzliche Fristen</label><select id="ciLegalDeadlines"><option value="suggest" ${(S.legalDeadlineMode||'suggest')!=='create'?'selected':''}>nur vorschlagen</option><option value="create" ${S.legalDeadlineMode==='create'?'selected':''}>direkt übernehmen</option></select></div>
    </div>
    <div class="ci-foot"><div class="spacer"></div><button class="ci-btn" onclick="window.__ciNextFromBase()">Weiter zu den Dokumenten →</button></div>
  </div>`);
}
window.__ciTargetChanged=function(v){
  S.targetMode=(v==='existing')?'existing':'new';S._exist=null;
  // Ausgegraut statt ausgeblendet (Nutzerwunsch 2026-07-18): das Feld bleibt sichtbar, ist aber
  // nur bei „Bestehenden Fall ergänzen" bedienbar.
  const sel=document.getElementById('ciTargetCase');
  if(sel){sel.disabled=S.targetMode!=='existing';sel.title=sel.disabled?'Erst „Bestehenden Fall ergänzen" wählen':'';}
  if(S.targetMode==='existing'&&sel&&sel.value)window.__ciTargetCaseChanged(sel.value);
};
// Bestandsfall gewaehlt -> Basisfelder direkt aus dem Fall-Cache befuellen (Nutzerwunsch 2026-07-18).
// Datumswerte kommen im Fall teils deutsch (dd.mm.yyyy) - die date-Inputs brauchen ISO.
window.__ciTargetCaseChanged=function(id){
  S.targetCaseId=id||'';S._exist=null;
  if(!id||!window.__onlineCaseCache)return;
  const cached=window.__onlineCaseCache.get?window.__onlineCaseCache.get(id):null;
  if(!cached||!cached.data){toast('Der Fall ist noch nicht in den Arbeitsspeicher geladen – bitte einen Moment warten oder den Fall einmal öffnen.');return;}
  // Cache-Form: {stammdaten:{person,care,...},reports,contacts,...} (siehe applyServerCaseToState);
  // aeltere/alternative Formen (caseData direkt) werden mit abgefangen.
  const d=cached.data;
  const cd2=(d.stammdaten&&typeof d.stammdaten==='object'&&(d.stammdaten.person||d.stammdaten.care))?d.stammdaten:(d.caseData||d);
  if(!cd2||typeof cd2!=='object'||(!cd2.person&&!cd2.care)){toast('Für diesen Fall liegen keine Stammdaten im Cache – bitte den Fall einmal öffnen.');return;}
  const person=cd2.person||{},care=cd2.care||{};
  const toIso=v=>{const d=ciParseDate(v);return d?ciIso(d):'';};
  const setF=(fid,val)=>{const el=document.getElementById(fid);if(el&&val!=null&&String(val).trim())el.value=val;};
  setF('ciFn',person.firstName);setF('ciLn',person.lastName);
  setF('ciBd',toIso(person.birthDate));
  setF('ciAz',care.fileNumber);setF('ciCourt',care.courtName);
  setF('ciStart',toIso(care.startDate));
  S.base={firstName:person.firstName||S.base.firstName,lastName:person.lastName||S.base.lastName,birthDate:toIso(person.birthDate)||S.base.birthDate,fileNumber:care.fileNumber||S.base.fileNumber,courtName:care.courtName||S.base.courtName,startDate:toIso(care.startDate)||S.base.startDate};
  ciSaveDraft();
  toast('Basisdaten aus dem gewählten Fall übernommen.');
};
window.__ciNextFromBase=function(){
  const g=id=>(document.getElementById(id)||{}).value||'';
  S.base={firstName:g('ciFn').trim(),lastName:g('ciLn').trim(),birthDate:g('ciBd'),fileNumber:g('ciAz').trim(),courtName:g('ciCourt').trim(),startDate:g('ciStart')};
  S.legalDeadlineMode=g('ciLegalDeadlines')||'suggest';
  if(ciOnline()){S.targetMode=(g('ciTarget')==='existing')?'existing':'new';S.targetCaseId=g('ciTargetCase')||'';}
  if(S.targetMode==='existing'&&!S.targetCaseId){toast('Bitte den bestehenden Ziel-Fall auswählen.');return;}
  if(!S.base.firstName&&!S.base.lastName){toast('Bitte mindestens den Namen angeben.');return;}
  S.step=1;renderUpload();
};

// ---------- Schritt 2: Dokumente ----------
function renderUpload(){
  frame(`<div class="ci-card"><h2>2 · Unterlagen laden</h2><p class="desc">Laden Sie beliebig viele Dokumente oder einen ganzen Ordner (z. B. die Übergabe vom Vorbetreuer). PDF, Bilder und Textdateien werden lokal per Texterkennung ausgewertet – es werden zunächst KEINE Daten versendet.</p>
    <div class="ci-drop" id="ciDrop" onclick="document.getElementById('ciFiles').click()" ondragover="event.preventDefault();this.classList.add('drag')" ondragleave="this.classList.remove('drag')" ondrop="window.__ciDrop(event)">
      <div class="ci-drop-title" style="font-size:15px;font-weight:700;color:#33455a">Dateien hierher ziehen oder klicken</div>
      <div class="ci-drop-sub" style="font-size:12px;margin-top:5px">Einzeldateien oder ganzer Ordner</div>
      <div style="margin-top:12px;display:flex;gap:8px;justify-content:center">
        <button class="ci-btn ghost" onclick="event.stopPropagation();document.getElementById('ciFiles').click()">Dateien wählen</button>
        <button class="ci-btn ghost" onclick="event.stopPropagation();document.getElementById('ciFolder').click()">Ordner wählen</button>
      </div>
    </div>
    <input id="ciFiles" type="file" multiple style="display:none" onchange="window.__ciAddFiles(this.files);this.value=''">
    <input id="ciFolder" type="file" webkitdirectory directory multiple style="display:none" onchange="window.__ciAddFiles(this.files);this.value=''">
    <div id="ciFileList"></div>
    <div class="ci-foot"><button class="ci-btn ghost" onclick="window.__ciBack(0)">← Zurück</button><div class="spacer"></div><span class="ci-status" id="ciFileStat"></span><button class="ci-btn" id="ciToOcr" onclick="window.__ciGoOcr()" ${S.files.length?'':'disabled'}>Weiter zur Texterkennung →</button></div>
  </div>`);
  renderFileList();
}
function renderFileList(){
  const el=document.getElementById('ciFileList');if(!el)return;
  el.innerHTML=S.files.length?`<div class="ci-filelist">${S.files.map((f,i)=>`<div class="ci-filerow"><span class="fn">${esc(f.name)}</span><span class="fs">${humanSize(f.size)}</span><button class="ci-btn ghost" style="padding:2px 8px;font-size:11px" onclick="window.__ciRmFile(${i})">×</button></div>`).join('')}</div>`:'';
  const total=S.files.reduce((s,f)=>s+(f.size||0),0);
  status('ciFileStat',S.files.length?`${S.files.length} Datei(en) · ${humanSize(total)}`:'');
  const b=document.getElementById('ciToOcr');if(b)b.disabled=!S.files.length;
}
window.__ciDrop=function(e){e.preventDefault();e.currentTarget.classList.remove('drag');const items=e.dataTransfer&&e.dataTransfer.files;if(items)window.__ciAddFiles(items);};
// ===== Server-Zwischenspeicher der Intake-Dateien (Nutzerwunsch 2026-07-18) =====
// Online werden die hochgeladenen Original-Dateien je Lauf (draftId) auf dem Server abgelegt,
// damit ein Zwischenstand JEDERZEIT exakt fortgesetzt werden kann - inklusive der Dateien.
// Beim Abschluss des Laufs wird die Ablage geleert (der Lauf selbst bleibt als "abgeschlossen").
function ciEnsureDraftId(){if(!S.draftId)S.draftId='ci-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,7);return S.draftId;}
function ciFileB64(f){return new Promise((res,rej)=>{const fr=new FileReader();fr.onload=()=>res(String(fr.result).split(',')[1]||'');fr.onerror=rej;fr.readAsDataURL(f);});}
async function ciUploadIntakeFiles(files){
  if(!ciOnline()||!files.length)return;
  const draftId=ciEnsureDraftId();S.srvFiles=S.srvFiles||{};
  let ok=0,fehler=0;
  for(const f of files){
    try{
      if(f.size>25*1024*1024){fehler++;continue;}
      const r=await fetch('/api/intake-files/'+encodeURIComponent(draftId),{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({fileName:f.name,mimeType:f.type||'application/octet-stream',dataBase64:await ciFileB64(f)})});
      if(r.ok){const d=await r.json();S.srvFiles[f.name+'|'+f.size]=d.id;ok++;}else fehler++;
    }catch(_e){fehler++;}
  }
  if(ok||fehler)toast(ok+' Datei(en) in den Server-Zwischenspeicher gelegt'+(fehler?(' – '+fehler+' fehlgeschlagen (zu groß/Verbindung)'):'')+'.');
  ciSaveDraft();
}
async function ciRestoreIntakeFiles(){
  if(!ciOnline()||!S.draftId||S.files.length)return 0;
  try{
    const r=await fetch('/api/intake-files/'+encodeURIComponent(S.draftId),{credentials:'same-origin'});
    if(!r.ok)return 0;
    const liste=(await r.json()).files||[];
    if(!liste.length)return 0;
    toast('Lade '+liste.length+' Datei(en) aus dem Server-Zwischenspeicher …');
    S.srvFiles=S.srvFiles||{};
    for(const meta of liste){
      try{
        const fr=await fetch('/api/intake-files/'+encodeURIComponent(S.draftId)+'/'+encodeURIComponent(meta.id),{credentials:'same-origin'});
        if(!fr.ok)continue;
        const blob=await fr.blob();
        S.files.push(new File([blob],meta.fileName,{type:meta.mimeType||blob.type}));
        S.srvFiles[meta.fileName+'|'+meta.size]=meta.id;
      }catch(_e){}
    }
    return S.files.length;
  }catch(_e){return 0;}
}
function ciDeleteIntakeStore(draftId){
  if(window.__appMode!=='online'||!draftId)return;
  try{fetch('/api/intake-files/'+encodeURIComponent(draftId),{method:'DELETE',credentials:'same-origin'}).catch(()=>{});}catch(_e){}
}
window.__ciAddFiles=function(list){const neu=[...list].filter(f=>f&&f.size>=0);neu.forEach(f=>S.files.push(f));renderFileList();ciUploadIntakeFiles(neu);};
window.__ciRmFile=function(i){
  const f=S.files[i];
  S.files.splice(i,1);renderFileList();
  if(f&&ciOnline()&&S.srvFiles&&S.draftId){
    const key=f.name+'|'+f.size,id=S.srvFiles[key];
    if(id){delete S.srvFiles[key];try{fetch('/api/intake-files/'+encodeURIComponent(S.draftId)+'/'+encodeURIComponent(id),{method:'DELETE',credentials:'same-origin'}).catch(()=>{});}catch(_e){}}
  }
};
window.__ciGoOcr=function(){S.step=2;S.ocr=[];S.ocrDone=false;renderOcr();};

// ---------- Schritt 3: OCR ----------
function renderOcr(){
  frame(`<div class="ci-card"><h2>3 · Lokale Texterkennung (OCR)</h2><p class="desc">Alle ${S.files.length} Datei(en) werden lokal in Text umgewandelt – dabei laufen mehrere Dokumente PARALLEL (mehrere Prozesse gleichzeitig), das ist deutlich schneller. Der Text wird für die anschließende KI-Analyse gebündelt.</p>
    <div class="ci-status" id="ciOcrStat">${S.ocrDone?('Fertig – '+S.ocr.length+' Dokument(e) erkannt.'):'Bereit.'}</div>
    <div class="ci-foot"><button class="ci-btn ghost" onclick="window.__ciBack(1)">← Zurück</button><div class="spacer"></div>
      <button class="ci-btn" id="ciOcrRun" onclick="window.__ciRunOcr()" ${S.ocrDone?'disabled':''}>Texterkennung starten</button>
      <button class="ci-btn" id="ciOcrNext" onclick="window.__ciGoAi()" ${S.ocrDone?'':'disabled'}>Weiter zur KI-Analyse →</button>
    </div>
  </div>`);
}
// PARALLELE OCR (Nutzerwunsch): statt eines einzelnen, geteilten Tesseract-Workers ein POOL aus
// mehreren Workern (Tesseract-Scheduler). So laufen mehrere Dateien/Seiten gleichzeitig auf mehreren
// CPU-Kernen – deutlich schneller bei vielen Dokumenten.
let _ciSched=null,_ciSchedN=0;
async function ciEnsureSched(){
  // Eigenständige, robuste Ladekette (Nutzerfund 2026-07-18: der Umweg über das Beleg-Modul
  // schluckte den echten Fehlergrund - hier wird selbst geladen und JEDER Fehler durchgereicht).
  if(!window.Tesseract){
    let ladeFehler=null;
    if(typeof accEnsureLocalOcrV1575==='function'){try{await accEnsureLocalOcrV1575();}catch(e){ladeFehler=e;console.error('OCR-Laden über Beleg-Modul:',e);}}
    if(!window.Tesseract){
      try{
        const oa=(typeof window.__ocrAssets==='function')?window.__ocrAssets():{primary:{tesseract:'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js'},fallback:null};
        const load=src=>new Promise((res,rej)=>{const sc=document.createElement('script');sc.src=src;sc.onload=res;sc.onerror=()=>rej(new Error('Skript nicht ladbar: '+src));document.head.appendChild(sc);});
        try{await load(oa.primary.tesseract);}
        catch(e){if(!oa.fallback)throw e;await load(oa.fallback.tesseract);}
      }catch(e){ladeFehler=ladeFehler||e;console.error('OCR-Direktladen:',e);}
    }
    if(!window.Tesseract)throw new Error('OCR-Komponente nicht ladbar'+(ladeFehler?(' – '+(ladeFehler.message||ladeFehler)):'')+'. Bitte Browser-Konsole prüfen (F12).');
  }
  if(typeof Tesseract.createScheduler!=='function')throw new Error('OCR-Komponente unvollständig (createScheduler fehlt) – Tesseract-Version prüfen.');
  const want=Math.max(2,Math.min((navigator.hardwareConcurrency||4)-1,4));
  const sched=Tesseract.createScheduler();
  const mkW=(typeof window.__ocrCreateWorker==='function')?((l)=>window.__ocrCreateWorker(l,1,{})):((l)=>Tesseract.createWorker(l,1));
  for(let i=0;i<want;i++){let w;try{w=await mkW('deu+eng');}catch(_e){try{w=await mkW('eng');}catch(_e2){continue;}}sched.addWorker(w);}
  _ciSched=sched;_ciSchedN=want;return sched;
}
// getSched: Async-Getter für den Worker-Pool – wird NUR aufgerufen, wenn eine Datei echte Bild-OCR
// braucht (Bild oder gescanntes PDF ohne Textebene). Text-/digitale PDF-Dateien laufen ganz ohne OCR.
// pdf.js VOR dem Lauf sicherstellen (Nutzerfund 2026-07-18: ciOcrFile nutzte pdfjsLib, ohne es je
// zu laden - war die Bibliothek noch nie durch ein anderes Modul geladen, warf JEDE PDF sofort still
// einen ReferenceError und blieb leer -> "7 von 60 in 1 Sekunde"). Gleiches Lade-Muster wie die
// Beleg-Erkennung: __ocrAssets (eigener Server, sonst CDN) + Fallback.
async function ciEnsurePdfJs(){
  if(window.pdfjsLib)return;
  const oa=(typeof window.__ocrAssets==='function')?window.__ocrAssets():{primary:{pdf:'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',pdfWorker:'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js'},fallback:null};
  const load=src=>new Promise((res,rej)=>{const sc=document.createElement('script');sc.src=src;sc.onload=res;sc.onerror=()=>rej(new Error('Skript nicht ladbar: '+src));document.head.appendChild(sc);});
  let workerSrc=oa.primary.pdfWorker;
  try{await load(oa.primary.pdf);}
  catch(e){if(!oa.fallback)throw e;await load(oa.fallback.pdf);workerSrc=oa.fallback.pdfWorker;}
  if(!window.pdfjsLib)throw new Error('PDF-Bibliothek nach dem Laden nicht verfügbar.');
  try{window.pdfjsLib.GlobalWorkerOptions.workerSrc=workerSrc;}catch(_e){}
}
window.__ensureDocumentPdfJs=ciEnsurePdfJs; // Shared loader for the mobile document preview.

async function ciOcrFile(file,getSched){
  const nm=file.name||'';
  if(/\.(txt|csv|md|json|log)$/i.test(nm)||/^text\//i.test(file.type||'')){try{return await file.text();}catch(_e){return '';}}
  if(/pdf/i.test(file.type||'')||/\.pdf$/i.test(nm)){
    let text='';
    try{
      const pdf=await pdfjsLib.getDocument({data:new Uint8Array(await file.arrayBuffer())}).promise;
      const max=Math.min(pdf.numPages,25);let sched=null;
      for(let p=1;p<=max;p++){
        const page=await pdf.getPage(p);
        // Beschleunigung: hat die Seite bereits eine Textebene (digitales PDF), diese direkt nutzen –
        // keine (langsame) Bild-OCR nötig.
        let native='';try{const tc=await page.getTextContent();native=(tc.items||[]).map(it=>it.str).join(' ').replace(/\s+/g,' ').trim();}catch(_e){}
        if(native.length>=100){text+='\n'+native;continue;}
        if(!sched){try{sched=await getSched();}catch(_e){text+='\n[Seite '+p+': Bild-OCR nicht verfügbar]';continue;}}
        const base=page.getViewport({scale:1}),scale=Math.min(3,Math.max(2,2600/Math.max(base.width,base.height))),vp=page.getViewport({scale});
        const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true});canvas.width=Math.round(vp.width);canvas.height=Math.round(vp.height);
        await page.render({canvasContext:ctx,viewport:vp}).promise;
        try{const {data}=await sched.addJob('recognize',canvas);text+='\n'+((data&&data.text)||'');}catch(e){console.error(e);}
        canvas.width=canvas.height=0;
      }
      if(pdf.numPages>max)text+='\n[Hinweis: '+max+' von '+pdf.numPages+' Seiten verarbeitet.]';
    }catch(e){console.error(e);}
    return text;
  }
  if(/^image\//i.test(file.type||'')||/\.(png|jpe?g|tiff?|bmp|gif|webp)$/i.test(nm)){
    try{const sched=await getSched();const {data}=await sched.addJob('recognize',file);return (data&&data.text)||'';}catch(e){console.error(e);return '';}
  }
  // Word/Excel (Zip-Container) mit dem APP-EIGENEN Zip-/XLSX-Leser auslesen (Nutzerfund 2026-07-18:
  // docx/xlsx blieben sonst komplett ohne Text). Alt-Formate .doc/.xls (OLE, kein Zip) bleiben aussen vor.
  if(/\.(docx|docm)$/i.test(nm)){
    try{
      const archive=XLSX.open(await file.arrayBuffer());
      const b=await archive.read('word/document.xml');
      if(b){
        const xml=new TextDecoder('utf-8').decode(b);
        const text=xml.replace(/<w:p[ >]/g,'\n<w:p ').replace(/<[^>]+>/g,'').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/[\t ]+/g,' ').replace(/\n{2,}/g,'\n').trim();
        if(text)return text;
      }
    }catch(e){console.error(e);}
    return '';
  }
  if(/\.(xlsx|xlsm)$/i.test(nm)){
    try{
      const book=await XLSX.workbook(file);
      let out='';
      for(const sh of (book.sheets||[]).slice(0,12)){
        try{const rows=await XLSX.sheet(book,sh);const t=rows.map(r=>(r||[]).map(x=>String(x??'').trim()).filter(Boolean).join(' | ')).filter(Boolean).join('\n');if(t)out+='\n['+sh.name+']\n'+t;}catch(_e){}
      }
      return out.trim();
    }catch(e){console.error(e);return '';}
  }
  // Bekannte Binaerformate NICHT als Text einlesen - der Roh-"Text" waere Zeichenmuell, der in der
  // Statistik faelschlich als Erfolg zaehlte und die KI-Analyse verschmutzte.
  if(/\.(docx?|xlsx?|pptx?|od[tsp]|zip|rar|7z|heic|mp[34]|mov|avi|eml|msg)$/i.test(nm))return '';
  try{return await file.text();}catch(_e){return '';}
}
// Beweiskraeftige Abschlussmeldung: wie viele Dokumente haben tatsaechlich TEXT geliefert und
// wie viel insgesamt - "digitale PDFs ohne OCR" liest die eingebettete Textebene direkt (darum
// dauert der Schritt bei rein digitalen PDFs nur Sekunden; Bild-Scans laufen durch die Bild-OCR).
function ciOcrSummary(okCount,total){
  const chars=S.ocr.reduce((a,d)=>a+((d&&d.text)?d.text.length:0),0);
  if(!okCount)return `Fertig, aber KEIN Text erkannt (0 von ${total}). Vermutlich Bild-Scans ohne verfügbare Bild-OCR oder ein Ladefehler – Details in der Browser-Konsole. Ohne Text kann die KI-Analyse nichts erkennen.`;
  return `Fertig – ${okCount} von ${total} Dokument(en) mit Text, insgesamt ca. ${Math.round(chars/1000)}k Zeichen (digitale PDFs direkt gelesen, Scans per Bild-OCR).`;
}
window.__ciRunOcr=async function(){
  const run=document.getElementById('ciOcrRun');
  if(run)run.disabled=true;
  if(!S.files.length){status('ciOcrStat','Keine Dateien.','err');if(run)run.disabled=false;return;}
  try{window.__workToast&&window.__workToast.start('ci-ocr',{title:'Fallintake: OCR',message:`${S.files.length} Dokument(e) werden vorbereitet …`,progress:.02});}catch(_e){}
  let pdfErr=null;
  try{await ciEnsurePdfJs();}catch(e){pdfErr=e;console.error(e);status('ciOcrStat','PDF-Bibliothek konnte nicht geladen werden ('+(e.message||e)+') – PDF-Dateien bleiben ohne Text; Text-Dateien werden gelesen.','err');}
  S.ocr=new Array(S.files.length);
  // Worker-Pool erst bei Bedarf (Bild-/Scan-OCR) aufbauen – ein Fehler dabei (z. B. Offline) stoppt
  // NICHT die Verarbeitung reiner Text-/digitaler PDF-Dateien.
  let sched=null,schedErr=null;
  async function getSched(){if(sched)return sched;if(schedErr)throw schedErr;try{sched=await ciEnsureSched();return sched;}catch(e){schedErr=e;throw e;}}
  const N=Math.max(2,Math.min((navigator.hardwareConcurrency||4)-1,4)),total=S.files.length;let done=0,idx=0;
  const simd=(window.__ocrSimdActive?window.__ocrSimdActive():false);
  status('ciOcrStat',`Texterkennung läuft – bis zu ${N} Dokumente parallel (digitale PDFs ohne OCR${simd?', SIMD-Turbo aktiv':''}) …`);
  async function runner(){
    while(idx<S.files.length){const i=idx++;const f=S.files[i];let text='';
      try{text=await ciOcrFile(f,getSched);}catch(e){console.error(e);}
      S.ocr[i]={name:f.name,size:f.size,text};done++;
      try{window.__workToast&&window.__workToast.update('ci-ocr',{title:'Fallintake: OCR',message:`${done} von ${total} Dokument(en) verarbeitet …`,current:done,total:total});}catch(_e){}
      status('ciOcrStat',`${done} von ${total} Dokument(en) verarbeitet …`);
    }
  }
  await Promise.all(Array.from({length:Math.min(N,S.files.length)},runner));
  S.ocr=S.ocr.filter(Boolean);
  if(sched){try{await sched.terminate();}catch(_e){}}_ciSched=null;_ciSchedN=0;
  const okCount=S.ocr.filter(d=>d.text&&d.text.trim()).length;
  S.ocrDone=true;
  status('ciOcrStat',schedErr?`Fertig – ${okCount} von ${total} mit Text. Hinweis: Bild-OCR nicht verfügbar (${schedErr.message||schedErr}); Text- und digitale PDF-Dateien wurden gelesen.`:pdfErr?('PDF-Bibliothek nicht ladbar – nur Text-Dateien gelesen ('+okCount+' von '+total+' mit Text). Bitte Verbindung/Server prüfen und erneut starten.'):ciOcrSummary(okCount,total),(okCount&&!pdfErr)?'ok':'err');
  try{(okCount&&!pdfErr)?window.__workToast.success('ci-ocr',`OCR abgeschlossen: ${okCount} von ${total} mit Text.`,{title:'Fallintake: OCR'}):window.__workToast.error('ci-ocr',`OCR abgeschlossen mit Hinweis: ${okCount} von ${total} mit Text.`,{title:'Fallintake: OCR'});}catch(_e){}
  // Leere Dokumente transparent auflisten - sonst ist "Fertig in 1 Sekunde" nicht von einem
  // stillen Fehlschlag zu unterscheiden (Fehler je Datei werden bewusst geschluckt, s. runner()).
  try{
    const leere=S.ocr.filter(d=>!(d.text&&d.text.trim())).map(d=>d.name);
    const st2=document.getElementById('ciOcrStat');
    if(st2&&leere.length&&leere.length<total){
      st2.insertAdjacentHTML('afterend',`<p class="desc" style="color:#a36400;margin-top:6px">Ohne Text (${leere.length}): ${leere.slice(0,6).map(n=>String(n)).join(', ')}${leere.length>6?' …':''} – Bild-Scans brauchen die Bild-OCR (bei „nicht verfügbar“ Verbindung/Server prüfen und erneut starten); Alt-Formate wie .doc/.xls und Container (.zip/.pptx) werden nicht gelesen.</p>`);
    }
  }catch(_e){}
  const nx=document.getElementById('ciOcrNext');if(nx)nx.disabled=false;
};
window.__ciGoAi=function(){S.step=3;renderAi();};

// ---------- Schritt 4: KI-Analyse ----------
function totalTextChars(){return S.ocr.reduce((s,d)=>s+(d.text?d.text.length:0),0);}
function renderAi(){
  try{ciEnsureExistSnapshot();}catch(_e){}
  const chars=totalTextChars();const big=chars>120000;
  frame(`<div class="ci-card"><h2>4 · KI-Analyse der Unterlagen</h2><p class="desc">Aus dem erkannten Text (${S.ocr.length} Dokument(e), ca. ${Math.round(chars/1000)}k Zeichen) werden strukturierte Daten für alle Module gewonnen. Bei großen Mengen empfiehlt sich der JSON-Weg.</p>
    <div class="ci-two">
      <div class="ci-ai-route ci-ai-route-a" style="border:1px solid #cfe0ef;border-radius:10px;padding:14px;background:#f7fbff">
        <h3 class="ci-ai-title" style="margin:0 0 6px;font-size:14px;color:#1f4e78">Weg A · JSON exportieren &amp; importieren <span class="ci-ai-recommend" style="font-size:11px;color:#2f7a4f">(empfohlen für große Mengen)</span></h3>
        <p class="ci-ai-copy" style="font-size:12px;color:#5f7688;margin:0 0 10px">Lädt den vollständigen Analyse-Auftrag inkl. aller erkannten Texte als JSON herunter. Diesen bei einer KI Ihrer Wahl (ohne Größenlimit) verarbeiten und das Ergebnis-JSON hier wieder importieren.</p>
        <div style="display:flex;flex-direction:column;gap:8px;align-items:stretch">
          <button class="ci-btn" style="width:100%" onclick="window.__ciExportJson()">Analyse-JSON herunterladen</button>
          <button class="ci-btn ghost" style="width:100%" onclick="document.getElementById('ciResultJson').click()">Ergebnis-JSON importieren</button>
          <button class="ci-btn ghost" style="width:100%" onclick="window.__ciDocsZip()" title="Alle hochgeladenen Original-Dokumente als ZIP – zum Hochladen in einen fremden KI-Chat">Alle Dokumente herunterladen (ZIP)</button>
          <button class="ci-btn ghost" style="width:100%" onclick="window.__ciShowPrompt()" title="Den vollständigen Analyse-Auftrag (Anweisung + Antwort-Schema) anzeigen und kopieren">KI-Prompt anzeigen &amp; kopieren</button>
        </div>
        <input id="ciResultJson" type="file" accept="application/json,.json" style="display:none" onchange="window.__ciImportJson(this)">
      </div>
      <div class="ci-ai-route ci-ai-route-b" style="border:1px solid #cfe0ef;border-radius:10px;padding:14px;background:#fff">
        <h3 class="ci-ai-title" style="margin:0 0 6px;font-size:14px;color:#1f4e78">Weg B · KI-Direktverbindung</h3>
        ${big?'<div class="ci-warn">⚠ Große Datenmenge (~'+Math.round(chars/1000)+'k Zeichen). Die Direktanalyse wird in Blöcken gesendet und kann je nach Anbieter Kosten verursachen und Limits überschreiten. Für sehr viele Dateien ist Weg A sicherer.</div>':'<p class="ci-ai-copy" style="font-size:12px;color:#5f7688;margin:0 0 10px">Sendet die erkannten Texte direkt an die konfigurierte KI-Direktverbindung.</p>'}
        <button class="ci-btn" style="width:100%;display:block" onclick="window.__ciRunDirect()">Direkt analysieren</button>
      </div>
    </div>
    <div class="ci-status" id="ciAiStat">${S.extract?'Ergebnis geladen – weiter zu „Prüfen & Übernehmen".':'Noch kein Ergebnis.'}</div>
    <div class="ci-foot"><button class="ci-btn ghost" onclick="window.__ciBack(2)">← Zurück</button><div class="spacer"></div><button class="ci-btn" id="ciAiNext" onclick="window.__ciGoReview()" ${S.extract?'':'disabled'}>Weiter zu „Prüfen &amp; Übernehmen" →</button></div>
  </div>`);
}
function downloadBlob(obj,name,mime){const payload=(typeof obj==='string'||obj instanceof Blob||obj instanceof Uint8Array||obj instanceof ArrayBuffer)?obj:JSON.stringify(obj,null,2);const blob=new Blob([payload],{type:mime||'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(url);a.remove();},150);}
// Nutzerwunsch 2026-07-18: Ausgabedateien nach Buero-Namensschema "YYMMDD Nachname Vorname KI <Art>".
function ciExportName(kind){const d=new Date();const ymd=String(d.getFullYear()).slice(-2)+String(d.getMonth()+1).padStart(2,'0')+String(d.getDate()).padStart(2,'0');const nm=sanitize((S.base.lastName||'')+' '+(S.base.firstName||''))||'Fall';return ymd+' '+nm+' '+kind;}
window.__ciExportJson=async function(){
  try{await ciEnsureExistSnapshot();}catch(_e){}
  const payload={_typ:'Fallintake-Analyseauftrag',_version:1,erstelltAm:new Date().toISOString(),basisdaten:S.base,anweisung:extractInstruction(),bestand:ciExistPromptBlock()||undefined,schema:extractSchema(),hinweis:'Bitte AUSSCHLIESSLICH ein JSON-Objekt gemäß schema als Antwort erzeugen (Feld "ergebnis" oder direkt das Objekt). Es folgen die erkannten Dokumenttexte.',dokumente:S.ocr.map(d=>({name:d.name,text:d.text}))};
  downloadBlob(payload,ciExportName('KI Fallintake')+'.json');
  toast('Analyse-JSON heruntergeladen. Ergebnis anschließend importieren.');
};
// Alle Original-Dokumente als ZIP (Nutzerwunsch 2026-07-18): fuer die Analyse in fremden KI-Chats.
window.__ciDocsZip=async function(){
  if(!S.files.length){toast('Keine Dateien geladen – bei einem fortgesetzten Lauf lädt „Fortsetzen" sie aus dem Server-Zwischenspeicher; sonst bitte in Schritt 2 erneut hochladen.');return;}
  try{
    const entries=[];const used={};
    for(const f of S.files){
      let name=f.name||'datei';
      if(used[name]){used[name]++;name=name.replace(/(\.[a-z0-9]+)?$/i,' ('+used[name]+')$1');}else used[name]=1;
      entries.push({name,data:new Uint8Array(await f.arrayBuffer())});
    }
    const bytes=(window.phase4ZipStore||phase4ZipStore)(entries);
    downloadBlob(bytes,ciExportName('KI Analysedokumente')+'.zip','application/zip');
    toast(S.files.length+' Dokument(e) als ZIP heruntergeladen.');
  }catch(e){console.error(e);toast('ZIP-Erstellung fehlgeschlagen.');}
};
// Vollstaendigen Analyse-Prompt anzeigen + kopieren (fuer fremde KI-Chats: Prompt einfuegen,
// Dokumente-ZIP anhaengen, Ergebnis-JSON zurueck importieren).
function ciBuildPromptText(){
  try{ciEnsureExistSnapshot();}catch(_e){} // fire-and-forget – die Overlay-/Export-Wege awaiten selbst
  return extractInstruction()+ciExistPromptBlock()
    +'\n\n=== ANTWORT-SCHEMA (JSON Schema) ===\n'+JSON.stringify(extractSchema(),null,2)
    +'\n\n=== HINWEIS ===\nBitte AUSSCHLIESSLICH ein einzelnes JSON-Objekt gemäß dem Schema als Antwort erzeugen (keine Erklärtexte). Die zu analysierenden Dokumente sind beigefügt (ZIP bzw. Analyse-JSON).'
    +'\n\n=== BASISDATEN DES FALLS ===\n'+JSON.stringify(S.base,null,2);
}
window.__ciShowPrompt=async function(){
  try{await ciEnsureExistSnapshot();}catch(_e){}
  let ov=document.getElementById('ciPromptOverlay');
  if(ov)ov.remove();
  ov=document.createElement('div');ov.id='ciPromptOverlay';
  ov.style.cssText='position:fixed;inset:0;z-index:100000;background:rgba(15,30,45,.55);display:flex;align-items:center;justify-content:center;padding:30px';
  const txt=ciBuildPromptText();
  ov.innerHTML='<div style="background:#fff;border-radius:12px;max-width:860px;width:100%;max-height:86vh;display:flex;flex-direction:column;padding:16px 18px;box-shadow:0 18px 50px rgba(0,0,0,.35)">'
    +'<div style="display:flex;align-items:center;gap:10px;margin-bottom:8px"><h2 style="margin:0;color:#1f4e78;font-size:16px;flex:1">KI-Prompt für die Analyse</h2>'
    +'<button class="ci-btn" id="ciPromptCopy">In Zwischenablage kopieren</button>'
    +'<button class="ci-btn ghost" id="ciPromptClose">Schließen</button></div>'
    +'<p style="margin:0 0 8px;font-size:12px;color:#5f7688">Diesen Prompt in den fremden KI-Chat einfügen und das Dokumente-ZIP (oder das Analyse-JSON) anhängen. Die Antwort anschließend über „Ergebnis-JSON importieren" einlesen.</p>'
    +'<textarea readonly id="ciPromptText" style="flex:1;min-height:320px;font:12px/1.5 ui-monospace,Menlo,monospace;border:1px solid #c4d0da;border-radius:8px;padding:10px;resize:none;white-space:pre;overflow:auto"></textarea></div>';
  document.body.appendChild(ov);
  const ta=ov.querySelector('#ciPromptText');ta.value=txt;
  ov.querySelector('#ciPromptClose').onclick=()=>ov.remove();
  ov.addEventListener('click',e=>{if(e.target===ov)ov.remove();});
  ov.querySelector('#ciPromptCopy').onclick=async()=>{
    try{await navigator.clipboard.writeText(txt);toast('Prompt in die Zwischenablage kopiert ('+Math.round(txt.length/1000)+'k Zeichen).');}
    catch(_e){ta.focus();ta.select();try{document.execCommand('copy');toast('Prompt kopiert (Fallback).');}catch(_e2){toast('Kopieren nicht möglich – bitte Text manuell markieren.');}}
  };
};
window.__ciImportJson=function(inp){
  const f=inp&&inp.files&&inp.files[0];if(inp)inp.value='';if(!f)return;
  const rd=new FileReader();
  rd.onload=function(){
    try{let obj=JSON.parse(String(rd.result||'{}'));if(obj&&obj.ergebnis)obj=obj.ergebnis;if(obj&&obj.result)obj=obj.result;
      S.extract=normalizeExtract(obj);status('ciAiStat','Ergebnis-JSON übernommen – weiter zu „Prüfen & Übernehmen".','ok');const nx=document.getElementById('ciAiNext');if(nx)nx.disabled=false;toast('Ergebnis-JSON eingelesen.');
    }catch(e){console.error(e);status('ciAiStat','JSON konnte nicht gelesen werden: '+(e&&e.message||e),'err');toast('Ungültiges JSON.');}
  };rd.readAsText(f);
};
function chunkDocs(maxChars){const chunks=[];let cur=[],len=0;for(const d of S.ocr){const t=(d.name+'\n'+(d.text||'')).slice(0,maxChars);if(len+t.length>maxChars&&cur.length){chunks.push(cur);cur=[];len=0;}cur.push({name:d.name,text:t});len+=t.length;}if(cur.length)chunks.push(cur);return chunks;}
window.__ciRunDirect=async function(){
  const c=(typeof ensureAIConfig==='function')?ensureAIConfig():null;
  if(!c||typeof aiProviderKeyConfigured!=='function'||!aiProviderKeyConfigured(c.provider)){status('ciAiStat','Bitte zuerst die KI-Direktverbindung einrichten (Einstellungen).','err');toast('KI-Direktverbindung nicht eingerichtet.');return;}
  const chunks=chunkDocs(60000);
  let merged=null;
  // Laufzeitwahl: Originaldateien mitsenden? Bei mehreren Blöcken (großer Sammel-Upload) Warn-Popup;
  // Originale gehen dann einmalig mit dem ersten Block mit, die Folgeblöcke nur als Text (Größe/Kosten).
  const ciSendOrig=await aiRunOriginalsChoice('intake',{bigBlock:true,forcedText:(chunks.length>1),moduleLabel:'Fallbeginn: Unterlagen des Vorbetreuers'});
  try{await ciEnsureExistSnapshot();}catch(_e){}
  try{
    try{window.__workToast&&window.__workToast.start('ci-ai',{title:'Fallintake: KI',message:`${chunks.length} Analyseblock(e) werden verarbeitet …`,progress:.04});}catch(_e){}
    for(let i=0;i<chunks.length;i++){
      status('ciAiStat',`KI analysiert Block ${i+1} von ${chunks.length} …`);
      try{window.__workToast&&window.__workToast.update('ci-ai',{title:'Fallintake: KI',message:`KI analysiert Block ${i+1} von ${chunks.length} …`,current:i,total:chunks.length});}catch(_e){}
      const text=chunks[i].map(d=>'### '+d.name+'\n'+d.text).join('\n\n');
      const prompt=extractInstruction()+'\n\nBASISDATEN:\n'+JSON.stringify(S.base)+ciExistPromptBlock()+'\n\nDOKUMENTE (Block '+(i+1)+'/'+chunks.length+'):\n"""\n'+text+'\n"""';
      window.__aiModuleKey='intake';window.__aiOriginalsOnce=ciSendOrig?true:false;const ciSupp=(ciSendOrig&&i===0)?await aiModuleOriginalsV45('intake',S.files):[];let out=await providerCall(prompt,extractSchema(),c,[],'extract',ciSupp);
      if(typeof out==='string'){try{out=JSON.parse(out)}catch(_e){out=null}}
      if(out)merged=mergeExtract(merged,normalizeExtract(out));
      try{window.__workToast&&window.__workToast.update('ci-ai',{title:'Fallintake: KI',message:`Block ${i+1} von ${chunks.length} abgeschlossen …`,current:i+1,total:chunks.length});}catch(_e){}
    }
    if(!merged){status('ciAiStat','Die KI-Antwort konnte nicht gelesen werden.','err');try{window.__workToast&&window.__workToast.error('ci-ai','Die KI-Antwort konnte nicht gelesen werden.',{title:'Fallintake: KI'});}catch(_e){}return;}
    S.extract=merged;status('ciAiStat','Analyse abgeschlossen – weiter zu „Prüfen & Übernehmen".','ok');
    try{window.__workToast&&window.__workToast.success('ci-ai','KI-Analyse abgeschlossen.',{title:'Fallintake: KI'});}catch(_e){}
    const nx=document.getElementById('ciAiNext');if(nx)nx.disabled=false;
  }catch(e){console.error(e);status('ciAiStat','Direktanalyse fehlgeschlagen: '+(e&&e.message||e),'err');try{window.__workToast&&window.__workToast.error('ci-ai','Direktanalyse fehlgeschlagen: '+(e&&e.message||e),{title:'Fallintake: KI'});}catch(_e){}toast('Direktanalyse fehlgeschlagen.',{type:'error'});}
};
function normalizeExtract(o){
  o=o||{};const A=x=>Array.isArray(x)?x:[];
  const H=(o.health&&typeof o.health==='object')?Object.assign({},o.health):{};
  // Allergien immer als Liste von Strings (alte Fassung: Freitext).
  if(typeof H.allergies==='string')H.allergies=H.allergies.trim()?H.allergies.split(/[\n;,]+/).map(x=>x.trim()).filter(Boolean):[];
  else H.allergies=A(H.allergies).map(x=>String(x==null?'':(typeof x==='object'?(x.name||x.text||''):x)).trim()).filter(Boolean);
  // Merkzeichen als Liste einzelner Werte (Chip-Felder).
  if(!Array.isArray(H.marks))H.marks=(typeof H.marks==='string'&&H.marks.trim())?H.marks.split(/[\n;,]+/).map(x=>x.trim()).filter(Boolean):[];
  else H.marks=H.marks.map(x=>String(x||'').trim()).filter(Boolean);
  const FR=A(o.fristen).map(f=>{f=f&&typeof f==='object'?f:{};if(f.toCal===undefined)f.toCal=true;if(f.toTask===undefined)f.toTask=true;return f;});
  return {person:o.person||{},care:o.care||{},contacts:A(o.contacts),fristen:FR,health:H,approvals:A(o.approvals),assets:A(o.assets),benefits:A(o.benefits),identifiers:A(o.identifiers),insurances:A(o.insurances),banks:A(o.banks),socialNetwork:A(o.socialNetwork),accommodation:o.accommodation||{},provisions:o.provisions||{},expenses:A(o.expenses),schulden:A(o.schulden),dokuEntries:A(o.dokuEntries),personalContacts:A(o.personalContacts),documentsToCreate:A(o.documentsToCreate).map(d=>{d=(d&&typeof d==='object')?d:{};if(!Array.isArray(d.recipients))d.recipients=d.recipient?[String(d.recipient)]:[];return d;}),handkasse:A(o.handkasse),assetManagement:A(o.assetManagement),appointments:A(o.appointments),tasks:A(o.tasks),followUps:A(o.followUps),goalDecisionChanges:A(o.goalDecisionChanges),documentsToKeep:A(o.documentsToKeep),folderStructure:(Array.isArray(o.folderStructure)?o.folderStructure.map(x=>String(x||'').trim()).filter(Boolean):[]),_flags:(o&&typeof o._flags==='object'&&o._flags)||{}};
}
function mergeExtract(a,b){if(!a)return b;if(!b)return a;const A=(x,y)=>[...(x||[]),...(y||[])];return {person:Object.assign({},a.person,pruneEmpty(b.person)),care:Object.assign({},a.care,pruneEmpty(b.care)),contacts:A(a.contacts,b.contacts),fristen:A(a.fristen,b.fristen),health:Object.assign({},a.health,pruneEmpty(b.health)),approvals:A(a.approvals,b.approvals),assets:A(a.assets,b.assets),benefits:A(a.benefits,b.benefits),identifiers:A(a.identifiers,b.identifiers),insurances:A(a.insurances,b.insurances),banks:A(a.banks,b.banks),socialNetwork:A(a.socialNetwork,b.socialNetwork),accommodation:Object.assign({},a.accommodation,pruneEmpty(b.accommodation)),provisions:Object.assign({},a.provisions,pruneEmpty(b.provisions)),expenses:A(a.expenses,b.expenses),schulden:A(a.schulden,b.schulden),dokuEntries:A(a.dokuEntries,b.dokuEntries),personalContacts:A(a.personalContacts,b.personalContacts),documentsToCreate:A(a.documentsToCreate,b.documentsToCreate),handkasse:A(a.handkasse,b.handkasse),assetManagement:A(a.assetManagement,b.assetManagement),appointments:A(a.appointments,b.appointments),tasks:A(a.tasks,b.tasks),followUps:A(a.followUps,b.followUps),goalDecisionChanges:A(a.goalDecisionChanges,b.goalDecisionChanges),documentsToKeep:A(a.documentsToKeep,b.documentsToKeep),folderStructure:A(a.folderStructure,b.folderStructure)};}
function pruneEmpty(o){const r={};for(const k in (o||{})){const v=o[k];if(v!=null&&String(v).trim()!=='')r[k]=v;}return r;}

// ---------- Schritt 5: Prüfen & Übernehmen (editierbar, Posteingang-Muster 2026-07-18) ----------
// Jeder erkannte Eintrag ist eine bearbeitbare Zeile mit eigenem Übernahme-Häkchen (+ Löschen);
// „+"-Buttons sitzen in der Kartenkopfzeile. Bearbeitungen schreiben direkt in S.extract
// (debounced gesichert); applyExtract übernimmt nur Zeilen ohne _use===false.
function ciUsed(a){return (Array.isArray(a)?a:[]).filter(r=>r&&r._use!==false);}
// Vorschlagslisten: nutzt das App-Combobox-Panel (input[data-combo], fin-combo-v1). Bestehende
// Kataloge (Vermoegen/Lebensunterhalt) direkt, eigene Listen unter ci_* registrieren.
// D45: Der Schema-Baustein fuer „Bedarfe & Wille" wird vom Posteingang gepflegt und liegt in
// dessen IIFE - hier ueber window. Fehlt er, bricht die Analyse mit klarer Meldung ab.
function ciGdpChangeSchema(){
  const f=window.__gdpChangeSchema;
  if(typeof f!=='function')throw new Error('Der Schema-Baustein für „Bedarfe & Wille“ ist nicht geladen – bitte die Seite neu laden.');
  return f();
}
function ciRegisterCombos(){
  // Erst die Stammdaten-Wertelisten in den fincombo-Speicher spiegeln (sd_*): das sind die aus
  // dem Stammdaten-Menue GEWOHNTEN Vorschlaege (statisch + aus der importierten Excel-Mappe).
  try{if(typeof window.__stammdatenSyncFinCombo==='function')window.__stammdatenSyncFinCombo();}catch(_e){}
  const D=window.__finComboData;if(!D)return;
  /* v162: ci_*-Rückfall nur noch anlegen, wenn WIRKLICH keine Liste existiert. Vorher entstand für
     jeden semantischen Schlüssel eine zweite Kopie (ci_titel neben sd_titel usw.) - im Admin-Panel
     als zweiter, wirkungsloser Eintrag sichtbar, obwohl ciComboKey ohnehin sd_* bevorzugt. */
  const hatListe=x=>Array.isArray(D[x])&&D[x].some(g=>g&&Array.isArray(g[1])&&g[1].length);
  const one=(k,vals)=>{if(D['ci_'+k]||hatListe('sd_'+k)||hatListe(k))return;D['ci_'+k]=[['',vals]];};
  // Fallback-Listen NUR fuer Schluessel, die die App nicht ohnehin pflegt (sd_* gewinnt im Aufloeser).
  const defs=(window.__suggestionDefaultsV1&&window.__suggestionDefaultsV1.ci)||{};
  Object.keys(defs).forEach(k=>one(k,defs[k]));
  // D43 „Bedarfe & Wille": Lebensbereich/Status/Prioritaet kommen aus den systemweit gepflegten
  // Listen gdp_* (ciComboKey findet sie vor den ci_*-Fallbacks). Ist dort nichts hinterlegt,
  // liefert das Modul selbst seine Vorgaben - dieselbe Quelle wie im Posteingang.
  try{
    const b=window.__goalDecisionPlanningBridge;
    const o=(b&&typeof b.options==='function')?b.options():null;
    if(o&&o.areas&&o.areas.length)one('gdp_area',o.areas);
    if(o&&o.statuses&&o.statuses.length)one('gdp_status',o.statuses);
    if(o&&o.priorities&&o.priorities.length)one('gdp_priority',o.priorities);
  }catch(_e){}
  // (Aktion und Art sind seit D47 echte Auswahlfelder – dafür braucht es keine Vorschlagsliste.)
  // Speicherkonten (Lokal + Online-Verbindungen) und je Konto die Kalender-/Aufgabenlisten.
  const conns=(typeof window.__calConnList==='function')?(window.__calConnList()||[]):[];
  const evAcc=[CI_LOCAL_ACC],tkAcc=[CI_LOCAL_ACC];
  Object.keys(D).forEach(k=>{if(k.indexOf('ci_evlist__')===0||k.indexOf('ci_tklist__')===0)delete D[k];});
  conns.forEach((conn,i)=>{
    const nm=conn.displayName||('Konto '+(i+1));
    const ev=(conn.calendars||[]).filter(c=>c&&c.kind==='event'),tk=(conn.calendars||[]).filter(c=>c&&c.kind==='task');
    if(ev.length){evAcc.push(nm);D['ci_evlist__'+i]=[['',ev.map(c=>c.name||nm)]];}
    if(tk.length){tkAcc.push(nm);D['ci_tklist__'+i]=[['',tk.map(c=>c.name||nm)]];}
  });
  D['ci_calAccount']=[['',evAcc]];D['ci_taskAccount']=[['',tkAcc]];
}
/* v163: nach window exportieren - siehe baComboReg. */
window.ciRegisterCombos=ciRegisterCombos;
const CI_LOCAL_ACC='Lokal (Betreuungssoftware)';
// Combo-Schlüssel der Listen zu einem Konto (leer bei Lokal/unbekannt) – für die dynamische Zeile.
function ciAccountListCombo(kind,accountLabel){
  if(!accountLabel||accountLabel===CI_LOCAL_ACC)return '';
  const conns=(typeof window.__calConnList==='function')?(window.__calConnList()||[]):[];
  const i=conns.findIndex(c=>(c.displayName||'')===accountLabel);
  if(i<0)return '';
  const has=(conns[i].calendars||[]).some(c=>c&&c.kind===kind);
  return has?((kind==='event'?'ci_evlist__':'ci_tklist__')+i):'';
}
// Konto + Liste -> {connectionId,calendarRef}. Lokal/leer = interner Kalender (kein externes Konto).
function ciResolveCalTarget(kind,accountLabel,listLabel){
  if(!accountLabel||accountLabel===CI_LOCAL_ACC)return {};
  const conns=(typeof window.__calConnList==='function')?(window.__calConnList()||[]):[];
  const conn=conns.find(c=>(c.displayName||'')===accountLabel);
  if(!conn)return {};
  const cals=(conn.calendars||[]).filter(c=>c&&c.kind===kind);
  const cal=cals.find(c=>(c.name||conn.displayName)===listLabel)||cals[0];
  return {connectionId:conn.id||'',calendarRef:cal?(cal.remoteId||''):''};
}
function ciRecurRule(label){const l=String(label||'').trim().toLowerCase();if(!l||l==='keine')return '';if(/14|zwei/.test(l))return JSON.stringify({freq:'weekly',interval:2,until:''});const m={'täglich':'daily','wöchentlich':'weekly','monatlich':'monthly','jährlich':'yearly'};const f=m[l];return f?JSON.stringify({freq:f,interval:1,until:''}):'';}
function ciPrio(label){const l=String(label||'').trim().toLowerCase();if(l==='hoch'||l==='high')return 'high';if(l==='niedrig'||l==='low')return 'low';return 'normal';}
function ciAddMin(hhmm,min){const pr=String(hhmm||'09:00').split(':').map(Number);const tot=(pr[0]*60+(pr[1]||0)+min);const H=Math.floor((tot%1440)/60),M=tot%60;return String(H).padStart(2,'0')+':'+String(M).padStart(2,'0');}
// Aufloeser: semantischer Schluessel -> tatsaechliche fincombo-Liste. Vorrang haben die aus dem
// Stammdaten-Menue gewohnten sd_*-Listen (inkl. Excel-Wertelisten), dann direkte Fach-Kataloge
// (vaAssetCats etc.), dann die ci_*-Fallbacks. Ohne verfuegbare Liste KEIN data-combo (kein leeres Panel).
function ciComboKey(sem){
  if(!sem)return '';
  const D=window.__finComboData||{};
  const has=k=>Array.isArray(D[k])&&D[k].some(g=>g&&Array.isArray(g[1])&&g[1].length);
  if(has('sd_'+sem))return 'sd_'+sem;
  if(has(sem))return sem;
  if(has('ci_'+sem))return 'ci_'+sem;
  /* v162: auch einen BEKANNTEN, aber (noch) leeren Schlüssel zurückgeben. Sonst bekamen Felder wie
     PLZ/Ort im Fallbeginn nie ein data-combo - selbst dann nicht, wenn das Büro die Liste später im
     Admin-Panel füllt. Ein leeres Panel entsteht dadurch nicht: fincombo öffnet ohne Einträge nicht. */
  if(D['sd_'+sem]!==undefined)return 'sd_'+sem;
  if(D['ci_'+sem]!==undefined)return 'ci_'+sem;
  return '';
}
// D47: Auswahlfelder – Anzeige deutsch, gespeichert wird der technische Wert (den die Module
// und das KI-Schema erwarten). Angesprochen über den Typ 'select:<name>'.
const CI_SELECTS={
  gdpMode:[['neu','Neu anlegen'],['aenderung','Ändern'],['loeschen','Löschen']],
  gdpType:[['wish','Wunsch'],['goal','Ziel'],['need','Bedarf'],['measure','Maßnahme'],['decision','Entscheidung'],['review','Überprüfung']]
};
// Felddefinitionen je Listen-Modul: [key, Label, Typ(''|'date'|'check'|'select:<name>'), 'wide'?, Combo-Schluessel?]
const CI_ROWS={
  contacts:[['role','Rolle','','','kontaktrolle'],['institution','Institution','','','institution'],['salutation','Anrede','','','anrede'],['title','Titel','','','titel'],['firstName','Vorname'],['lastName','Nachname'],['street','Straße'],['house','Hausnr.','','','hausnummer'],['postal','PLZ','','','plz'],['city','Ort','','','ort'],['phone','Telefon'],['email','E-Mail'],['fax','Fax'],['status','Status','','','kontaktstatus']],
  fristen:[['title','Titel'],['category','Kategorie','','','fristkategorie'],['institution','Institution','','','institution'],['baseDate','Ausgangsdatum','date'],['dueDate','Fällig am','date'],['_routing','Eintragen in','routing'],['note','Notiz','','wide']],
  approvals:[['art','Art','','','apCats'],['vorgang','Vorgang'],['wille','Wille der betreuten Person'],['status','Status','','','genehmigungsstatus'],['note','Notiz','','wide']],
  assets:[['type','Art','','','vaAssetCats'],['description','Beschreibung'],['value','Wert']],
  benefits:[['type','Art','','','luIncomeCats'],['provider','Träger','','','institution'],['amount','Betrag'],['note','Notiz','','wide']],
  identifiers:[['type','Art','','','idart'],['number','Nummer'],['validUntil','Gültig bis','date'],['status','Status','','','idstatus']],
  insurances:[['type','Art','','','versicherungsart'],['institution','Institut','','','institution'],['number','Versicherungsnr.'],['details','Details','','wide']],
  banks:[['type','Kontoart','','','kontoart'],['institution','Institut','','','institution'],['iban','IBAN'],['bic','BIC'],['accountHolder','Kontoinhaber']],
  socialNetwork:[['role','Rolle','','','rolle'],['firstName','Vorname'],['lastName','Nachname'],['detail','Anschrift/Details','','wide','rollendetail'],['phone','Telefon'],['email','E-Mail']],
  expenses:[['category','Kategorie','','','luExpenseCats'],['description','Beschreibung'],['creditor','Gläubiger'],['frequency','Turnus','','','luFreq'],['amount','Betrag']],
  schulden:[['glaeubiger','Gläubiger'],['kategorie','Kategorie','','','vaDebtCats'],['aktenzeichen','Aktenzeichen'],['betrag','Hauptforderung'],['mahnkosten','Mahnkosten'],['bearbeitungskosten','Bearbeitungskosten'],['prozesskosten','Prozesskosten'],['ratenhoehe','Ratenhöhe'],['ratenintervall','Frequenz','','','ratenintervall'],['dauerauftrag','Dauerauftrag eingerichtet','check'],['forderungsbeginn','Forderung seit','date'],['verwendungszweck','Verwendungszweck','','wide'],['iban','IBAN des Gläubigers'],['bic','BIC'],['kontoinhaber','Kontoinhaber'],['bankname','Bank'],['status','Status','','','srstatus']],
  dokuEntries:[['date','Datum','date'],['actorGroup','Akteursgruppe','','','doku_actorGroup'],['actor','Akteur','','','doku_actor'],['type','Vorgangsart','','','doku_type'],['detail','Vorgangsdetails','','','doku_detail'],['freeDetail','Weitere Vorgangsdetails','','wide']],
  personalContacts:[['date','Datum','date'],['art','Art','','','km_art'],['note','Notiz','','wide','km_notiz']],
  remunerationDeadlines:[['title','Vergütungszeitraum','','wide'],['dueDate','Fällig am','date']],
  startDeadlines:[['title','Berichtspflicht','','wide'],['dueDate','Fällig am','date']],
  documentsToCreate:[['docType','Dokumenttyp','','','dokumenttyp'],['title','Titel'],['_recipients','Empfänger','recipients','wide'],['reason','Begründung/Fakten','','wide']],
  handkasse:[['date','Datum','date'],['type','Einnahme/Ausgabe','','','hkart'],['recipient','Empfänger'],['purpose','Zweck'],['amount','Betrag']],
  assetManagement:[['type','Regelung','','','verfuegungsart'],['amount','Betrag'],['method','Weg','','wide','verfuegungsweg']],
  appointments:[['title','Titel','','wide'],['date','Datum','date'],['time','Uhrzeit'],['endTime','Endzeit'],['allDay','Ganztägig','check','wide'],['account','Speicherkonto','','','calAccount'],['calList','Kalender / Liste'],['recurrence','Wiederholung','','','recur'],['location','Ort'],['note','Notiz','','wide']],
  tasks:[['title','Titel'],['dueDate','Fällig am','date'],['priority','Priorität','','','priority'],['account','Speicherkonto','','','taskAccount'],['taskList','Aufgabenliste'],['recurrence','Wiederholung','','','recur'],['note','Notiz','','wide']],
  followUps:[['title','Wiedervorlage'],['dueDate','Vorlage am','date'],['priority','Priorität','','','priority'],['account','Speicherkonto','','','taskAccount'],['taskList','Aufgabenliste'],['note','Notiz','','wide'],['reason','Grund / Fundstelle','','wide']],
  goalDecisionChanges:[['mode','Aktion','select:gdpMode'],['entryType','Art','select:gdpType'],['targetTitle','Bestehender Eintrag / Titel'],['title','Bezeichnung'],['description','Beschreibung','','wide'],['area','Lebensbereich','','','gdp_area'],['status','Status','','','gdp_status'],['priority','Priorität','','','gdp_priority'],['responsible','Verantwortlich'],['targetDate','Ziel-/Bezugsdatum','date'],['reviewDate','Prüftermin','date'],['source','Quelle'],['progress','Fortschritt (%)','number'],['reason','Begründung / Fundstelle','','wide']],
  'health.diagnoses':[['icd','ICD'],['text','Diagnose'],['since','Seit']],
  'health.medications':[['name','Medikament'],['dose','Dosis'],['schedule','Einnahme']],
  'health.appointments':[['doctor','Arzt'],['reason','Anlass'],['from','Datum','date'],['to','bis','date'],['note','Notiz','','wide'],['recommendation','Ärztl. Empfehlung','','wide']],
  'health.hospital':[['clinic','Klinik','','','institution'],['reason','Grund'],['from','Aufnahme','date'],['to','Entlassung','date'],['note','Notiz','','wide'],['recommendation','Ärztl. Empfehlung','','wide']],
  'health.procedures':[['procedure','Eingriff'],['doctor','Arzt'],['from','Datum','date'],['to','bis','date'],['note','Notiz','','wide'],['recommendation','Ärztl. Empfehlung','','wide']],
  'care.taskAreaDetails':[['name','Aufgabenkreis','','wide','aufgabenkreis'],['consentReservation','Einwilligungsvorbehalt','check']]
};
function ciArr(path){
  const e=S.extract||(S.extract=normalizeExtract({}));
  if(path==='health.diagnoses'){e.health=e.health||{};return e.health.diagnoses=Array.isArray(e.health.diagnoses)?e.health.diagnoses:[];}
  if(path==='health.medications'){e.health=e.health||{};return e.health.medications=Array.isArray(e.health.medications)?e.health.medications:[];}
  if(path==='health.appointments'){e.health=e.health||{};return e.health.appointments=Array.isArray(e.health.appointments)?e.health.appointments:[];}
  if(path==='health.hospital'){e.health=e.health||{};return e.health.hospital=Array.isArray(e.health.hospital)?e.health.hospital:[];}
  if(path==='health.procedures'){e.health=e.health||{};return e.health.procedures=Array.isArray(e.health.procedures)?e.health.procedures:[];}
  if(path==='health.allergies'){e.health=e.health||{};return e.health.allergies=Array.isArray(e.health.allergies)?e.health.allergies:[];}
  if(path==='health.marks'){e.health=e.health||{};return e.health.marks=Array.isArray(e.health.marks)?e.health.marks:[];}
  if(path==='care.taskAreaDetails'){e.care=e.care||{};if(!Array.isArray(e.care.taskAreaDetails)||(!e.care.taskAreaDetails.length&&Array.isArray(e.care.taskAreas)&&e.care.taskAreas.length)){e.care.taskAreaDetails=(Array.isArray(e.care.taskAreas)?e.care.taskAreas:[]).map(n=>({name:String(n||''),consentReservation:false}));}return e.care.taskAreaDetails=Array.isArray(e.care.taskAreaDetails)?e.care.taskAreaDetails:[];}
  return e[path]=Array.isArray(e[path])?e[path]:[];
}
function ciModKeyOf(path){if(path==='care.taskAreaDetails')return 'care';if(path.indexOf('health.')===0)return 'health';return path;}
let _ciEditT=null;
function ciSaveDraftSoon(){clearTimeout(_ciEditT);_ciEditT=setTimeout(()=>{try{ciSaveDraft()}catch(_e){}},800);}
function ciReviewRefresh(){const sc=document.querySelector('.ci-body');const y=sc?sc.scrollTop:0;renderReview();const sc2=document.querySelector('.ci-body');if(sc2)sc2.scrollTop=y;}
// Kalender-/Aufgaben-Icons wie im Fristenmenü (FR_ICON_CAL/FR_ICON_TODO).
const CI_ICON_CAL='<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4.5" width="18" height="17" rx="2"/><line x1="16" y1="2.5" x2="16" y2="6.5"/><line x1="8" y1="2.5" x2="8" y2="6.5"/><line x1="3" y1="9.5" x2="21" y2="9.5"/></svg>';
const CI_ICON_TODO='<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>';
function ciFldIn(path,idx,d,val,deco,row){
  const key=d[0],label=d[1],type=d[2]||'',wide=d[3]==='wide',combo=ciComboKey(d[4]||'');
  if(type==='recipients'){
    const recs=(row&&Array.isArray(row.recipients))?row.recipients:((row&&row.recipient)?[String(row.recipient)]:[]);
    const chips=recs.map((r,ri)=>`<span class="ci-rec-chip">${esc(r)}<button type="button" title="Empfänger entfernen" onclick="window.__ciRecDel('${path}',${idx},${ri})">×</button></span>`).join('');
    return `<div class="ci-fld${wide?' wide':''}"><label>${esc(label)}</label><div class="ci-recs">${chips}<button type="button" class="ci-mini ci-rec-add" onclick="window.__ciRecPick('${path}',${idx})">+ Empfänger wählen</button></div></div>`;
  }
  if(type==='routing'){
    const on1=!row||row.toCal!==false,on2=!row||row.toTask!==false;
    return `<div class="ci-fld${wide?' wide':''}"><label>${esc(label)}</label><div class="ci-route"><button type="button" class="ci-route-btn${on1?' on':''}" title="In Kalender eintragen" onclick="window.__ciRouteToggle('${path}',${idx},'toCal')">${CI_ICON_CAL}<span>Kalender</span></button><button type="button" class="ci-route-btn${on2?' on':''}" title="Als Aufgabe eintragen" onclick="window.__ciRouteToggle('${path}',${idx},'toTask')">${CI_ICON_TODO}<span>Aufgabe</span></button></div></div>`;
  }
  if(type&&type.indexOf('select:')===0){
    const liste=CI_SELECTS[type.slice(7)]||[];
    const cur=String(val==null?'':val);
    // Ohne Auswahl eine leere Option voranstellen, damit nicht der erste Wert vorgetäuscht wird.
    const opts=(liste.some(o=>o[0]===cur)?liste:[['','— bitte wählen —']].concat(liste));
    return `<div class="ci-fld${wide?' wide':''}"><label>${esc(label)}</label><select onchange="window.__ciEdit('${path}',${idx},'${key}',this.value)">`
      +opts.map(o=>`<option value="${att(o[0])}"${o[0]===cur?' selected':''}>${esc(o[1])}</option>`).join('')
      +`</select></div>`;
  }
  if(type==='check')return `<label class="ci-fld ci-check${wide?' wide':''}"><input type="checkbox" ${val?'checked':''} onclick="window.__ciEdit('${path}',${idx},'${key}',this.checked)"><span>${esc(label)}</span></label>`;
  const dec=(deco&&deco(key,val))||{cls:'',title:''};
  return `<div class="ci-fld${wide?' wide':''}"><label>${esc(label)}</label><input type="${type==='date'?'date':'text'}"${combo?` data-combo="${combo}"`:''}${dec.cls?` class="${dec.cls}"`:''}${dec.title?` title="${att(dec.title)}"`:''} value="${att(val||'')}" oninput="window.__ciEdit('${path}',${idx},'${key}',this.value)"></div>`;
}
// Spaltenbreiten je Modul (Nutzerwunsch 2026-07-18: „Gültig bis" schmal, damit Status in dieselbe Zeile passt).
const CI_GRID={identifiers:'1.5fr 1.5fr 0.8fr 1.1fr',documentsToCreate:'minmax(200px,1fr) 2fr'};
// Felddefinitionen je Zeile – erlaubt type-abhängige Vorschlagslisten (Ausweis-Status).
function ciRowDefs(path,row){
  const defs=CI_ROWS[path]||[];
  if(path==='identifiers'){
    const t=String((row&&row.type)||'').toLowerCase();
    const sc=t.includes('aufenthalt')||t.includes('duldung')?'aufenthaltsstatus':((t.includes('beitragsservice')||t.includes('sozialverwaltung'))?'beitragsstatus':'idstatus');
    return defs.map(d=>d[0]==='status'?[d[0],d[1],d[2]||'',d[3]||'',sc]:d);
  }
  if(path==='appointments'){const lc=ciAccountListCombo('event',String((row&&row.account)||''));return defs.map(d=>d[0]==='calList'?[d[0],d[1],d[2]||'',d[3]||'',lc]:d);}
  if(path==='tasks'){const lc=ciAccountListCombo('task',String((row&&row.account)||''));return defs.map(d=>d[0]==='taskList'?[d[0],d[1],d[2]||'',d[3]||'',lc]:d);}
  return defs;
}
function ciRowHtml(path,idx,row){
  const defs=ciRowDefs(path,row);
  const off=row&&row._use===false;
  let badge='',deco=null;
  if(path==='contacts'){
    const ex=ciContactMatch(ciContactBase(),row||{});
    if(ex){
      badge='<span class="ci-badge ex" title="Wird beim Übernehmen mit dem vorhandenen Kontakt zusammengeführt (keine Dublette)">Bestehender Kontakt – wird ergänzt</span>';
      deco=(k,v)=>{const cur=String(ex[k]||'').trim();const nv=String(v||'').trim();if(nv&&cur!==nv)return{cls:'chg',title:'Wird geändert/ergänzt – bisher: '+(cur||'leer')};return null;};
    }else badge='<span class="ci-badge new" title="Wird beim Übernehmen als neuer Kontakt angelegt">Neuer Kontakt</span>';
  }
  else if(S.targetMode==='existing'&&S._exist&&CI_MATCHERS[path]){
    const exm=ciExistMatch(path,row);
    if(!exm){badge='<span class="ci-badge new" title="Im Zielfall noch nicht vorhanden – wird neu angelegt">Neu</span>';}
    else{
      const diffs=ciExistDiff(path,row,exm);
      if(!diffs.length)badge='<span class="ci-badge ex" title="Inhaltlich bereits im Zielfall vorhanden – der Haken wurde daher entfernt; beim Übernehmen entsteht keine Dublette">Bereits vorhanden</span>';
      else{
        badge='<span class="ci-badge chg" title="Wird mit dem bestehenden Eintrag zusammengeführt – geänderte Felder sind gelb markiert (Tooltip zeigt den bisherigen Wert)">Ändert Bestand</span>';
        const dm={};diffs.forEach(x=>{dm[x.k]='Ändert bestehenden Wert – bisher: '+(x.old||'leer');});
        deco=(k,v)=>dm[k]?{cls:'chg',title:dm[k]}:null;
      }
    }
  }
  const icdBtn=(path==='health.diagnoses')?`<button type="button" class="ci-hbtn" style="padding:2px 9px" title="ICD-Code und exakte Diagnosebezeichnung recherchieren" onclick="window.__ciIcdOne(${idx})">ICD ⌕</button>`:'';
  const bankBtns=(path==='banks')?`<button type="button" class="ci-hbtn" style="padding:2px 9px" title="IBAN aus Bankleitzahl + Kontonummer berechnen" onclick="window.__ciIbanGen(${idx})">IBAN</button><button type="button" class="ci-hbtn" style="padding:2px 9px" title="BIC online aus der IBAN ermitteln" onclick="window.__ciBicGen(${idx})">BIC</button>`:'';
  const docBtns=(path==='documentsToCreate')?`<button type="button" class="ci-hbtn" style="padding:2px 9px" title="Titel aus Regel vorschlagen (Dokumenttyp + erster Empfänger)" onclick="window.__ciDocTitleRule('documentsToCreate',${idx})">Titel: Regel</button><button type="button" class="ci-hbtn" style="padding:2px 9px" title="Titel per KI vorschlagen (aus Dokumenttyp, Empfänger und Begründung)" onclick="window.__ciDocTitleAi('documentsToCreate',${idx})">Titel: KI</button>`:'';
  return `<div class="ci-row${off?' off':''}"><div class="ci-row-bar"><label title="Diesen Eintrag beim Übernehmen berücksichtigen"><input type="checkbox" ${off?'':'checked'} onclick="window.__ciRowUse('${path}',${idx},this.checked)"></label><span class="n">#${idx+1}</span>${badge}${icdBtn}${bankBtns}${docBtns}<button type="button" class="ci-row-x" title="Eintrag löschen" onclick="window.__ciRowDel('${path}',${idx})">×</button></div><div class="ci-rgrid"${CI_GRID[path]?` style="grid-template-columns:${CI_GRID[path]}"`:''}>${defs.map(d=>ciFldIn(path,idx,d,row?row[d[0]]:'',deco,row)).join('')}</div></div>`;
}
function ciListBody(path){
  const arr=ciArr(path);
  return arr.map((r,i)=>ciRowHtml(path,i,r)).join('')||'<div class="ci-empty">Keine Einträge erkannt – über „+" in der Kopfzeile ergänzen.</div>';
}
// Einfache String-Liste (z. B. Allergien): eine Zeile je Wert, mit Vorschlagsliste optional.
function ciStrListBody(path,combo){
  const arr=ciArr(path);const ck=ciComboKey(combo||'');
  return arr.map((v,i)=>`<div class="ci-strrow"><input type="text"${ck?` data-combo="${ck}"`:''} value="${att(v||'')}" oninput="window.__ciStrEdit('${path}',${i},this.value)"><button type="button" class="ci-row-x" title="Entfernen" onclick="window.__ciStrDel('${path}',${i})">×</button></div>`).join('')||'<div class="ci-empty">Keine Einträge – über „+" in der Kopfzeile ergänzen.</div>';
}
window.__ciStrEdit=function(path,i,v){const a=ciArr(path);a[i]=v;ciSaveDraftSoon();};
window.__ciStrDel=function(path,i){const a=ciArr(path);a.splice(i,1);ciReviewRefresh();ciSaveDraftSoon();};
window.__ciStrAdd=function(path){ciArr(path).push('');S._modOpen=S._modOpen||{};S._modOpen[ciModKeyOf(path)]=true;ciReviewRefresh();ciSaveDraftSoon();};
// Chip-Liste: je Eintrag ein eigenes kleines Feld (z. B. Merkzeichen G, aG, B …).
function ciChipListBody(path,combo){
  const arr=ciArr(path);const ck=ciComboKey(combo||'');
  return `<div class="ci-chips">${arr.map((v,i)=>`<span class="ci-chip"><input type="text"${ck?` data-combo="${ck}"`:''} value="${att(v||'')}" oninput="window.__ciStrEdit('${path}',${i},this.value)"><button type="button" class="ci-chip-x" title="Entfernen" onclick="window.__ciStrDel('${path}',${i})">×</button></span>`).join('')||'<span class="ci-empty" style="padding:2px 0">Keine – über „+ Merkzeichen" ergänzen.</span>'}</div>`;
}
function ciObjFld(objPath,d,val){
  const key=d[0],label=d[1],type=d[2]||'',wide=d[3]==='wide',combo=ciComboKey(d[4]||'');
  // Bestandsmodus: abweichender, nicht-leerer Wert gegenüber dem Zielfall wird gelb markiert.
  let chg='';
  if(S.targetMode==='existing'&&S._exist){
    const ov=ciExistScalar(objPath,key);
    const nv=String(val==null?'':val).trim();
    if(ov!==null&&nv&&String(ov).trim()&&ciCmpNorm(nv)!==ciCmpNorm(ov))chg=` class="chg" title="${att('Ändert bestehenden Wert – bisher: '+ov)}"`;
  }
  if(type==='textarea')return `<div class="ci-fld${wide?' wide':''}"><label>${esc(label)}</label><textarea rows="2"${chg} oninput="window.__ciEditObj('${objPath}','${key}',this.value)">${esc(val||'')}</textarea></div>`;
  return `<div class="ci-fld${wide?' wide':''}"><label>${esc(label)}</label><input type="${type==='date'?'date':'text'}"${combo?` data-combo="${combo}"`:''}${chg} value="${att(val||'')}" oninput="window.__ciEditObj('${objPath}','${key}',this.value)"></div>`;
}
function ciObjGrid(objPath,defs){
  const e=S.extract||{};const o=e[objPath]||{};
  return `<div class="ci-grid" style="grid-template-columns:repeat(3,1fr)">${defs.map(d=>ciObjFld(objPath,d,o[d[0]])).join('')}</div>`;
}
function ciCountFilled(o){let n=0;for(const k in (o||{})){const v=o[k];if(Array.isArray(v))n+=v.length;else if(String(v??'').trim())n++;}return n;}
// Kontakt-Abgleich: Basis sind die Kontakte des ZIELS (bestehender Fall bzw. lokaler Arbeitsbereich).
// ===== Bestandsabgleich (2026-07-18): Zielfall-Snapshot, Fach-Matcher, Dubletten-Schutz =====
// A: Snapshot des Zielfalls geht als Bestandsblock in den KI-Prompt (nur "Bestehenden Fall ergänzen").
// B: Prüfen-Schritt zeigt je Zeile NEU / BEREITS VORHANDEN / ÄNDERT BESTAND (gelbe Feld-Markierung).
// C: applyExtract nutzt dieselben Fach-Matcher als generelles Dubletten-Sicherheitsnetz (immer aktiv).
function ciNormV(v){return String(v==null?'':v).toLowerCase().replace(/\s+/g,' ').trim();}
function ciNormIban(v){return String(v==null?'':v).replace(/\s+/g,'').toUpperCase();}
// Datumsvergleich: ISO (2026-01-01) und deutsch (01.01.2026) sind DERSELBE Wert.
function ciCmpNorm(v){const t=String(v==null?'':v).trim();return ciNormV(/^\d{4}-\d{2}-\d{2}$/.test(t)?ciDeDate(t):t);}
// Fach-Schlüssel je Liste: (Extrakt-Zeile a, Bestands-Zeile b) -> true, wenn "derselbe Eintrag".
const CI_MATCHERS={
  banks:(a,b)=>{const x=ciNormIban(a.iban),y=ciNormIban(b.iban);if(x&&y)return x===y;const ia=ciNormV(a.institution),ib=ciNormV(b.institution||b.bankName);return !!ia&&ia===ib&&ciNormV(a.type)===ciNormV(b.type);},
  identifiers:(a,b)=>{if(ciNormV(a.type)!==ciNormV(b.type)||!ciNormV(a.type))return false;const na=ciNormV(a.number),nb=ciNormV(b.number);return (na&&nb)?na===nb:(!na&&!nb);},
  insurances:(a,b)=>{if(ciNormV(a.type)!==ciNormV(b.type)||!ciNormV(a.type))return false;const na=ciNormV(a.number),nb=ciNormV(b.number);if(na&&nb)return na===nb;return !!ciNormV(a.institution)&&ciNormV(a.institution)===ciNormV(b.institution);},
  schulden:(a,b)=>{if(!ciNormV(a.glaeubiger)||ciNormV(a.glaeubiger)!==ciNormV(b.glaeubiger))return false;const aa=ciNormV(a.aktenzeichen),ab=ciNormV(b.aktenzeichen);return (aa&&ab)?aa===ab:true;},
  assets:(a,b)=>ciNormV(a.type)===ciNormV(b.category)&&ciNormV(a.description)===ciNormV(b.details)&&!!(ciNormV(a.type)||ciNormV(a.description)),
  benefits:(a,b)=>!!ciNormV(a.type)&&ciNormV(a.type)===ciNormV(b.category)&&ciNormV(a.provider)===ciNormV(b.provider),
  expenses:(a,b)=>ciNormV(a.category)===ciNormV(b.category)&&ciNormV(a.creditor)===ciNormV(b.creditor)&&ciNormV(a.description)===ciNormV(b.description)&&!!(ciNormV(a.category)||ciNormV(a.description)),
  socialNetwork:(a,b)=>(!!ciNormV(a.lastName)||!!ciNormV(a.firstName))&&ciNormV(a.firstName)===ciNormV(b.firstName)&&ciNormV(a.lastName)===ciNormV(b.lastName)&&ciNormV(a.role)===ciNormV(b.role),
  dokuEntries:(a,b)=>{if(!ciNormV(a.detail)||ciNormV(a.detail)!==ciNormV(b.detail))return false;const y=String(a.date||'').slice(0,4);return !b.year||!y||String(b.year)===y;},
  handkasse:(a,b)=>String(a.date||'')===String(b.date||'')&&ciNormV(a.purpose)===ciNormV(b.purpose)&&ciNormV(String(a.amount??''))===ciNormV(String(b.amount??'')),
  assetManagement:(a,b)=>!!ciNormV(a.type)&&ciNormV(a.type)===ciNormV(b.type)&&ciNormV(String(a.amount??''))===ciNormV(String(b.amount??'')),
  approvals:(a,b)=>!!(ciNormV(a.art)||ciNormV(a.vorgang))&&ciNormV(a.art)===ciNormV(b.category)&&ciNormV(a.vorgang)===ciNormV(b.matter),
  fristen:(a,b)=>!!ciNormV(a.title)&&ciNormV(a.title)===ciNormV(b.title)&&String(a.dueDate||'')===String(b.dueDate||''),
  appointments:(a,b)=>!!ciNormV(a.title)&&ciNormV(a.title)===ciNormV(b.title)&&String(a.date||'')===String(b.date||''),
  tasks:(a,b)=>!!ciNormV(a.title)&&ciNormV(a.title)===ciNormV(b.title)&&String(a.dueDate||'')===String(b.dueDate||''),
  'health.diagnoses':(a,b)=>{const ia=ciNormV(a.icd),ib=ciNormV(b.icd);if(ia&&ib)return ia===ib;return !!ciNormV(a.text)&&ciNormV(a.text)===ciNormV(b.text);},
  'health.medications':(a,b)=>!!ciNormV(a.name)&&ciNormV(a.name)===ciNormV(b.name),
  'health.appointments':(a,b)=>{const t=(x)=>ciNormV(x.doctor)+'|'+ciNormV(x.reason);return !!t(a)&&t(a)===t(b)&&String(a.from||'')===String(b.from||'');},
  'health.hospital':(a,b)=>{const t=(x)=>ciNormV(x.clinic)+'|'+ciNormV(x.reason);return !!t(a)&&t(a)===t(b)&&String(a.from||'')===String(b.from||'');},
  'health.procedures':(a,b)=>{const t=(x)=>ciNormV(x.procedure)+'|'+ciNormV(x.doctor);return !!t(a)&&t(a)===t(b)&&String(a.from||'')===String(b.from||'');}
};
// Bestandsliste je Pfad auf einem caseData-artigen Objekt (App-seitige Feldnamen).
function ciExistListOf(cdx,path){
  if(!cdx)return [];
  const map={banks:cdx.banks,identifiers:cdx.identifiers,insurances:cdx.insurances,schulden:cdx.schuldenregulierung,
    assets:cdx.assets&&cdx.assets.begin,benefits:cdx.livelihood&&cdx.livelihood.income,expenses:cdx.livelihood&&cdx.livelihood.expenses,
    socialNetwork:cdx.socialNetwork,dokuEntries:cdx.documentationEntries,handkasse:cdx.handkasse,assetManagement:cdx.assetManagement,
    approvals:cdx.approvals,fristen:cdx.fristen,
    'health.diagnoses':cdx.healthInfo&&cdx.healthInfo.diagnoses,'health.medications':cdx.healthInfo&&cdx.healthInfo.medications,
    'health.appointments':cdx.healthInfo&&cdx.healthInfo.appointments,'health.hospital':cdx.healthInfo&&cdx.healthInfo.hospital,'health.procedures':cdx.healthInfo&&cdx.healthInfo.procedures};
  const l=map[path];return Array.isArray(l)?l:[];
}
// Vergleichsfelder je Liste (Extrakt-Sicht) für "identisch" vs. "Änderung".
const CI_DIFF_FIELDS={
  banks:['type','institution','iban','bic','accountHolder'],
  identifiers:['type','number','validUntil','status'],
  insurances:['type','institution','number','details'],
  schulden:['glaeubiger','kategorie','aktenzeichen','betrag','mahnkosten','bearbeitungskosten','prozesskosten','ratenhoehe','ratenintervall','forderungsbeginn','verwendungszweck','iban','bic','kontoinhaber','bankname','status'],
  assets:['type','description','value'],benefits:['type','provider','amount'],
  expenses:['category','description','creditor','frequency','amount'],
  socialNetwork:['role','firstName','lastName','detail','phone','email'],
  dokuEntries:['detail'],personalContacts:['date','art','note'],remunerationDeadlines:['title','dueDate'],handkasse:['date','purpose','amount'],assetManagement:['type','amount','method'],
  approvals:['art','vorgang'],
  fristen:['title','institution','baseDate','dueDate','note'],
  appointments:['title','date','time','endTime','location','note'],
  tasks:['title','dueDate','priority','note'],
  'health.diagnoses':['icd','text','since'],'health.medications':['name','dose','schedule'],
  'health.appointments':['doctor','reason','from','to','note','recommendation'],
  'health.hospital':['clinic','reason','from','to','note','recommendation'],
  'health.procedures':['procedure','doctor','from','to','note','recommendation']
};
// Bestands-Feldwert zum Extrakt-Feldnamen (App-seitige Namensabweichungen).
function ciExistFieldVal(path,ex,k){
  if(path==='assets'){if(k==='type')return ex.category;if(k==='description')return ex.details;if(k==='value')return ex.amount;}
  if(path==='benefits'){if(k==='type')return ex.category;if(k==='amount')return ex.monthly;}
  if(path==='expenses'&&k==='amount')return ex.monthly;
  if(path==='schulden'&&k==='betrag')return ex.hauptforderung;
  if(path==='banks'&&k==='institution')return ex.institution||ex.bankName;
  if(path==='approvals'){if(k==='art')return ex.category;if(k==='vorgang')return ex.matter;}
  if(path==='appointments'){if(k==='date')return String(ex.startAt||'').slice(0,10);if(k==='time')return String(ex.startAt||'').slice(11,16);if(k==='endTime')return String(ex.endAt||'').slice(11,16);if(k==='note')return ex.description;}
  if(path==='tasks'){if(k==='dueDate')return String(ex.dueAt||'').slice(0,10);if(k==='note')return ex.description;}
  return ex[k];
}
function ciExistMatch(path,row){
  const m=CI_MATCHERS[path];if(!m||!row||!S._exist)return null;
  let list;
  if(path==='appointments')list=S._exist.events||[];
  else if(path==='tasks')list=S._exist.todos||[];
  else list=ciExistListOf(S._exist.cd,path);
  for(const ex of list){
    if(!ex)continue;
    let b=ex;
    if(path==='appointments')b={title:ex.title,date:String(ex.startAt||'').slice(0,10)};
    else if(path==='tasks')b={title:ex.title,dueDate:String(ex.dueAt||'').slice(0,10)};
    try{if(m(row,b))return ex;}catch(_e){}
  }
  return null;
}
function ciExistDiff(path,row,ex){
  const out=[];
  (CI_DIFF_FIELDS[path]||[]).forEach(k=>{
    const nv=String(row&&row[k]!=null?row[k]:'').trim();
    if(!nv)return;
    const ov=String(ciExistFieldVal(path,ex,k)??'').trim();
    // IBAN/BIC: Schreibweise (Leerzeichen/Groß-klein) ist keine inhaltliche Änderung.
    const cmp=(k==='iban'||k==='bic')?ciNormIban:ciCmpNorm;
    if(cmp(nv)!==cmp(ov))out.push({k,old:ov});
  });
  return out;
}
// Bestehender SKALAR-Wert für die Objekt-Grids (person/care/accommodation/provisions/health).
function ciExistScalar(objPath,key){
  const cdx=S._exist&&S._exist.cd;if(!cdx)return null;
  let o=null;
  if(objPath==='person')o=cdx.person;
  else if(objPath==='care')o=cdx.care;
  else if(objPath==='accommodation')o=cdx.accommodation;
  else if(objPath==='provisions')o=cdx.provisions;
  else if(objPath==='health')o=Object.assign({},cdx.healthInfo||{},cdx.health||{});
  if(!o)return null;
  const v=o[key];if(v==null)return '';
  return Array.isArray(v)?v.join(', '):String(v);
}
// Zielfall-Snapshot laden (Fallakte aus dem Login-Cache + Termine/Aufgaben vom Server).
let ciServerCaseRecords=[],ciCaseRecordsComplete=false;
function ciCaseRecords(){
  const out=(ciServerCaseRecords||[]).slice();
  try{const cache=window.__onlineCaseCache;if(cache&&cache.forEach)cache.forEach((c,id)=>out.push({id:String(id),label:String(c&&c.label||'')}));}catch(_e){}
  try{(window.caseRegistry||[]).forEach((e,i)=>out.push({id:String(e&&((e.id||e.caseId||e.key))||('local-'+i)),label:String(e&&(e.label||e.name)||'')}));}catch(_e){}
  return out;
}
async function ciRefreshCaseRecords(){
  if(!ciOnline()){ciCaseRecordsComplete=true;return ciCaseRecords();}
  ciCaseRecordsComplete=false;
  try{
    const r=await fetch('/api/cases',{credentials:'same-origin'});
    if(r&&r.ok){
      const d=await r.json();
      ciServerCaseRecords=(d.cases||[]).filter(c=>!c.archived).map(c=>({id:String(c.id||''),label:String(c.label||'')})).filter(c=>c.id);
      ciCaseRecordsComplete=true;
    }
  }catch(_e){}
  return ciCaseRecords();
}
function ciCaseMatches(item,caseId,caseLabel){
  const itemId=String(item&&item.caseId||'');
  if(itemId)return itemId===String(caseId||'');
  if(ciOnline()&&!ciCaseRecordsComplete)return false;
  if(typeof window.__caseRefMatches==='function')return window.__caseRefMatches(item,caseId,caseLabel,ciCaseRecords());
  const hits=ciCaseRecords().filter(c=>c.id&&c.label===String(caseLabel||''));
  return hits.length===1&&hits[0].id===String(caseId||'')&&String(item&&item.caseLabel||'')===String(caseLabel||'');
}
async function ciEnsureExistSnapshot(force){
  if(!(S.targetMode==='existing'&&S.targetCaseId&&ciOnline())){S._exist=null;return null;}
  await ciRefreshCaseRecords();
  if(S._exist&&!force)return S._exist;
  let cdx=null,label='';
  try{
    const c=(window.__onlineCaseCache&&window.__onlineCaseCache.get)?window.__onlineCaseCache.get(S.targetCaseId):null;
    if(c&&c.data){
      const d=c.data;label=c.label||'';
      const st=(d.stammdaten&&(d.stammdaten.person||d.stammdaten.care))?d.stammdaten:(d.caseData||d.stammdaten||{});
      cdx=Object.assign({},st);
      if(Array.isArray(d.contacts))cdx.contacts=d.contacts;
      if(Array.isArray(d.documentationEntries))cdx.documentationEntries=d.documentationEntries;
    }
  }catch(_e){}
  const snap={cd:cdx||{},label,events:[],todos:[]};
  try{const r=await fetch('/api/calendar/events',{credentials:'same-origin'});if(r&&r.ok){snap.events=((await r.json()).events||[]).filter(x=>x&&ciCaseMatches(x,S.targetCaseId,label));}}catch(_e){}
  try{const r=await fetch('/api/todos',{credentials:'same-origin'});if(r&&r.ok){snap.todos=((await r.json()).todos||[]).filter(x=>x&&ciCaseMatches(x,S.targetCaseId,label));}}catch(_e){}
  S._exist=snap;
  try{ciExistPreflag();}catch(_e){}
  return snap;
}
// Einmalig: inhaltlich identische Vorschläge abwählen (nur solange der Nutzer den Haken nie anfasste).
function ciExistPreflag(){
  if(!S._exist||!S.extract)return;
  Object.keys(CI_MATCHERS).forEach(path=>{
    let arr=[];try{arr=ciArr(path);}catch(_e){return;}
    arr.forEach(row=>{
      if(!row||row._use!==undefined||row._exFlagged)return;
      const ex=ciExistMatch(path,row);
      if(ex&&!ciExistDiff(path,row,ex).length){row._use=false;row._exFlagged=1;}
    });
  });
}
// Kompakter Bestandsblock für den KI-Prompt (leerer String außerhalb des Bestandsmodus).
function ciExistPromptBlock(){
  if(!(S.targetMode==='existing'&&S._exist))return '';
  const cdx=S._exist.cd||{};
  const nzObj=o=>{const r={};for(const k in (o||{})){const v=o[k];if(v==null||typeof v==='object')continue;const sv=String(v).trim();if(sv)r[k]=sv.slice(0,120);}return r;};
  const li=(arr,f,n)=>((Array.isArray(arr)?arr:[]).slice(0,n||40).map(x=>{try{return f(x||{});}catch(_e){return '';}}).filter(Boolean));
  const b={
    person:nzObj(cdx.person),
    care:Object.assign(nzObj(cdx.care),{taskAreas:(cdx.care&&Array.isArray(cdx.care.taskAreas))?cdx.care.taskAreas.join('; '):''}),
    accommodation:nzObj(cdx.accommodation),
    provisions:nzObj(cdx.provisions),
    gesundheit:{info:nzObj(cdx.healthInfo),werte:nzObj(cdx.health),
      diagnosen:li(cdx.healthInfo&&cdx.healthInfo.diagnoses,d=>[d.icd,d.text].filter(Boolean).join(' '),60),
      medikation:li(cdx.healthInfo&&cdx.healthInfo.medications,m=>m.name,60)},
    kontakte:li(cdx.contacts,c=>[c.role,[c.institution,[c.firstName,c.lastName].filter(Boolean).join(' ')].filter(Boolean).join(' – ')].filter(Boolean).join(': '),80),
    banken:li(cdx.banks,x=>[x.type,(x.institution||x.bankName),x.iban].filter(Boolean).join(' · ')),
    ausweise:li(cdx.identifiers,x=>[x.type,x.number].filter(Boolean).join(' ')),
    versicherungen:li(cdx.insurances,x=>[x.type,x.institution,x.number].filter(Boolean).join(' · ')),
    schulden:li(cdx.schuldenregulierung,x=>[x.glaeubiger,x.aktenzeichen,x.hauptforderung].filter(Boolean).join(' · ')),
    vermoegen:li(cdx.assets&&cdx.assets.begin,x=>[x.category,x.details,x.amount].filter(Boolean).join(' · ')),
    einkuenfte:li(cdx.livelihood&&cdx.livelihood.income,x=>[x.category,x.provider,x.monthly].filter(Boolean).join(' · ')),
    ausgaben:li(cdx.livelihood&&cdx.livelihood.expenses,x=>[x.category,x.creditor,x.monthly].filter(Boolean).join(' · ')),
    sozialesNetz:li(cdx.socialNetwork,x=>[x.role,[x.firstName,x.lastName].filter(Boolean).join(' ')].filter(Boolean).join(': ')),
    fristen:li(cdx.fristen,x=>[x.title,x.dueDate].filter(Boolean).join(' · ')),
    genehmigungen:li(cdx.approvals,x=>[x.category,x.matter].filter(Boolean).join(' · ')),
    termine:li(S._exist.events,x=>[x.title,String(x.startAt||'').slice(0,10)].filter(Boolean).join(' · '),60),
    aufgaben:li(S._exist.todos,x=>[x.title,String(x.dueAt||'').slice(0,10)].filter(Boolean).join(' · '),60),
    falldokumentation:li(cdx.documentationEntries,x=>[x.year,x.type,String(x.detail||'').slice(0,60)].filter(Boolean).join(' · '),40)
  };
  return '\n\nBESTANDSDATEN DES ZIELFALLS (bereits in der Software erfasst):\n'+JSON.stringify(b)
    +'\nREGELN FÜR DIESEN BESTANDSFALL:\n'
    +'- Einträge, die oben bereits vorhanden sind (dieselbe Sache), NICHT erneut vorschlagen – nur wirklich NEUE Erkenntnisse aus den Dokumenten aufnehmen.\n'
    +'- Belegen die Dokumente einen ABWEICHENDEN oder NEUEREN Wert (z. B. neue Anschrift, geänderte IBAN, korrigiertes Aktenzeichen, neuer Pflegegrad), gib den NEUEN Wert an – die Software zeigt ihn als Änderung mit Alt/Neu-Vergleich.\n'
    +'- Leere Felder bedeuten „keine Änderung am Bestand“.';
}
// Bestehende Termine/Aufgaben des AKTUELL GEÖFFNETEN Falls (Dubletten-Schutz beim Übernehmen).
async function ciExistingCalItems(){
  await ciRefreshCaseRecords();
  const out={events:[],todos:[]};
  const caseId=String((S.targetMode==='existing'&&S.targetCaseId)
    ?S.targetCaseId
    :(ciOnline()?window.__activeServerCaseId:((typeof caseIdentityOf==='function')?caseIdentityOf(state):''))||'');
  let label=(window.caseLabelOf?window.caseLabelOf(state):'')||'';
  try{const c=window.__onlineCaseCache&&window.__onlineCaseCache.get&&window.__onlineCaseCache.get(caseId);if(c&&c.label)label=c.label;}catch(_e){}
  const take=x=>x&&ciCaseMatches(x,caseId,label);
  if(!ciOnline()){
    try{const k=window.CAL_STORAGE_KEY||'betreuungsbuero.calendarEvents.v1';(JSON.parse(localStorage.getItem(k)||'[]')||[]).forEach(x=>{if(take(x))out.events.push(x);});}catch(_e){}
    try{const k=window.TODO_STORAGE_KEY||'betreuungsbuero.todos.v1';(JSON.parse(localStorage.getItem(k)||'[]')||[]).forEach(x=>{if(take(x))out.todos.push(x);});}catch(_e){}
  }else{
    try{const r=await fetch('/api/calendar/events',{credentials:'same-origin'});if(r&&r.ok)((await r.json()).events||[]).forEach(x=>{if(take(x))out.events.push(x);});}catch(_e){}
    try{const r=await fetch('/api/todos',{credentials:'same-origin'});if(r&&r.ok)((await r.json()).todos||[]).forEach(x=>{if(take(x))out.todos.push(x);});}catch(_e){}
  }
  return out;
}
function ciContactBase(){
  try{
    if(ciOnline()){
      if(S.targetMode==='existing'&&S.targetCaseId&&window.__onlineCaseCache&&window.__onlineCaseCache.get){
        const c=window.__onlineCaseCache.get(S.targetCaseId);const d=c&&c.data;
        if(d){if(Array.isArray(d.contacts))return d.contacts;const cd2=(d.stammdaten&&(d.stammdaten.person||d.stammdaten.care))?d.stammdaten:(d.caseData||d);if(cd2&&Array.isArray(cd2.contacts))return cd2.contacts;}
      }
      return [];
    }
    return (state&&state.caseData&&Array.isArray(state.caseData.contacts))?state.caseData.contacts:[];
  }catch(_e){return [];}
}
function ciContactMatch(list,c){
  const nrm=x=>String(x||'').toLowerCase().replace(/\s+/g,' ').trim();
  return (list||[]).find(x=>{
    if(!x)return false;
    const iA=nrm(x.institution),iB=nrm(c.institution);
    const nA=nrm([x.firstName,x.lastName].filter(Boolean).join(' ')),nB=nrm([c.firstName,c.lastName].filter(Boolean).join(' '));
    if(iA&&iB){if(iA!==iB)return false;return !nA||!nB||nA===nB;}
    return !!(nA&&nB&&nA===nB);
  })||null;
}
function ciPickerHtml(){
  const list=S._pickList||[];
  return `<div class="ci-pick"><b style="font-size:12px;color:#1f4e78">Bestehenden Kontakt übernehmen</b><div style="font-size:11.5px;color:#5f7688;margin:2px 0 4px">Klick übernimmt den Kontakt als bearbeitbare Zeile – die Änderungen ergänzen beim Übernehmen den vorhandenen Eintrag (keine Dublette).</div>${list.length?list.map((c,i)=>`<button type="button" class="ci-pickrow" onclick="window.__ciPickContactAdd(${i})">${esc([c.institution,[c.firstName,c.lastName].filter(Boolean).join(' ')].filter(Boolean).join(' – ')||('Kontakt '+(i+1)))}${c.role?` <span style="color:#8794a1">(${esc(c.role)})</span>`:''}</button>`).join(''):'<div class="ci-empty">Keine bestehenden Kontakte verfügbar (neuer Fall bzw. Ziel-Fall noch nicht geladen).</div>'}</div>`;
}
function ciConflictsHtml(onlyKeys){
  const e=S.extract||{};const p=e.person||{},c=e.care||{};
  let pairs=[['firstName','Vorname',S.base.firstName,p.firstName],['lastName','Nachname',S.base.lastName,p.lastName],['birthDate','Geburtsdatum',S.base.birthDate,p.birthDate],['fileNumber','Aktenzeichen',S.base.fileNumber,c.fileNumber],['courtName','Amtsgericht',S.base.courtName,c.courtName],['startDate','Betreuungsbeginn',S.base.startDate,c.startDate]];
  if(onlyKeys)pairs=pairs.filter(x=>onlyKeys.indexOf(x[0])>=0);
  const dif=pairs.filter(x=>String(x[2]||'').trim()&&String(x[3]||'').trim()&&String(x[2]).trim()!==String(x[3]).trim());
  if(!dif.length)return '';
  const fmt=v=>/^\d{4}-\d{2}-\d{2}$/.test(String(v||''))?ciDeDate(v):String(v||'');
  return `<div class="ci-conflict"><b>⚠ Abweichung zwischen Basisdaten und erkannten Werten.</b> Manuell eingegebene Basisdaten haben beim Übernehmen Vorrang – prüfen Sie, welcher Wert stimmt:${dif.map(x=>`<div class="ci-conflict-row"><span><b>${esc(x[1])}</b>: Basisdaten „${esc(fmt(x[2]))}" ↔ erkannt „${esc(fmt(x[3]))}"</span><button type="button" class="ci-btn ghost" style="padding:3px 10px;font-size:11.5px" onclick="window.__ciBaseTake('${x[0]}')">Erkannten Wert in Basisdaten übernehmen</button></div>`).join('')}</div>`;
}
function moduleSummaries(){
  const e=S.extract||{};
  // Vergütungs-Antragsfristen deterministisch aus dem Betreuungsbeginn vorschlagen (einmalig berechnen).
  if(S.extract&&!Array.isArray(S.extract.remunerationDeadlines)&&S.base&&S.base.startDate&&typeof window.__remDeadlinesFor==='function'){
    try{S.extract.remunerationDeadlines=window.__remDeadlinesFor({care:{startDate:ciDeDate(S.base.startDate),courtName:S.base.courtName}}).map(function(d){return {...d};});}catch(_e){S.extract.remunerationDeadlines=[];}
  }
  if(S.extract&&!Array.isArray(S.extract.startDeadlines)&&S.base&&S.base.startDate&&typeof window.__startDeadlinesFor==='function'){
    try{S.extract.startDeadlines=window.__startDeadlinesFor({care:{startDate:ciDeDate(S.base.startDate),courtName:S.base.courtName}}).map(function(d){return {...d};});}catch(_e){S.extract.startDeadlines=[];}
  }
  const p=e.person||{},care=e.care||{},h=e.health||{};
  const personBody=ciConflictsHtml(['firstName','lastName','birthDate'])
    +`<div class="ci-subhead">Person</div>`+ciObjGrid('person',[['salutation','Anrede','','','anrede'],['title','Titel','','','titel'],['firstName','Vorname'],['lastName','Nachname'],['birthName','Geburtsname'],['gender','Geschlecht','','','geschlecht'],['birthDate','Geburtsdatum','date'],['birthPlace','Geburtsort','','','ort'],['birthCountry','Geburtsland','','','land'],['nationality','Staatsangehörigkeit','','','nationalitaet'],['nationality2','Zweite Staatsangehörigkeit','','','nationalitaet'],['maritalStatus','Familienstand','','','familienstand'],['maritalSince','Familienstand seit','date'],['religion','Religionszugehörigkeit','','','religion']])
    +`<div class="ci-subhead">Anschrift &amp; Erreichbarkeit</div>`+ciObjGrid('person',[['street','Straße'],['houseNumber','Hausnummer','','','hausnummer'],['houseLetter','Hausbuchstabe','','','hausbuchstabe'],['postalCode','PLZ','','','plz'],['city','Ort','','','ort'],['postbox','Postfach'],['country','Land','','','land'],['foreignCity','Ort (Ausland)'],['institution','Einrichtung (z. B. Pflegeheim)','','','institution'],['phone','Telefon'],['mobile','Mobil'],['email','E-Mail']]);
  const careScalars=['fileNumber','courtName','startDate','courtStreet','courtPostal','courtCity','courtPostbox','authorityName','authorityStreet','authorityPostal','authorityCity','authorityFileNumber'];
  const careCount=careScalars.filter(k=>String(care[k]||'').trim()).length+ciArr('care.taskAreaDetails').length;
  // Gericht/Behörde nur zeigen, wenn Daten erkannt/ergänzt ODER per Kopfzeilen-Button eingeblendet.
  const hasCourt=['courtName','courtStreet','courtPostal','courtCity','courtPostbox'].some(k=>String(care[k]||'').trim())||S._showCourt;
  const hasAuth=['authorityName','authorityStreet','authorityPostal','authorityCity','authorityFileNumber'].some(k=>String(care[k]||'').trim())||S._showAuthority;
  const courtBlock=hasCourt?`<div class="ci-subhead">Betreuungsgericht <button type="button" class="ci-hbtn ci-lookup" title="Anschrift online über das Justizportal des Bundes und der Länder (bzw. OpenStreetMap) ermitteln" onclick="window.__ciCourtLookup()">Adresse online recherchieren</button><button type="button" class="ci-subhead-del" title="Betreuungsgericht aus diesem Fall entfernen" onclick="window.__ciCareBlockDel('court')">× entfernen</button></div>`+ciObjGrid('care',[['courtName','Bezeichnung','','wide'],['courtStreet','Straße'],['courtPostal','PLZ','','','plz'],['courtCity','Ort','','','ort'],['courtPostbox','Postfach']]):'';
  const authBlock=hasAuth?`<div class="ci-subhead">Betreuungsbehörde <button type="button" class="ci-subhead-del" title="Betreuungsbehörde aus diesem Fall entfernen" onclick="window.__ciCareBlockDel('auth')">× entfernen</button></div>`+ciObjGrid('care',[['authorityName','Bezeichnung','','wide'],['authorityFileNumber','Aktenzeichen der Behörde'],['authorityStreet','Straße'],['authorityPostal','PLZ','','','plz'],['authorityCity','Ort','','','ort']]):'';
  const careBody=ciConflictsHtml(['fileNumber','courtName','startDate'])
    +`<div class="ci-subhead">Betreuung</div>`+ciObjGrid('care',[['fileNumber','Aktenzeichen'],['startDate','Betreuungsbeginn','date']])
    +courtBlock+authBlock
    +`<div class="ci-subhead">Aufgabenkreise</div>`+ciListBody('care.taskAreaDetails');
  const careHb=[
    {l:'+ Betreuungsgericht',fn:"__ciReveal('court')",dis:hasCourt,tt:hasCourt?'Betreuungsgericht ist bereits vorhanden (nur eines möglich).':''},
    {l:'+ Betreuungsbehörde',fn:"__ciReveal('auth')",dis:hasAuth,tt:hasAuth?'Betreuungsbehörde ist bereits vorhanden (nur eine möglich).':''},
    {l:'+ Aufgabenkreis',fn:"__ciRowAdd('care.taskAreaDetails')"}
  ];
  const healthScalars=['bloodType','notes','disabilityDegree','careLevel','valueStamp'];
  const healthCount=ciArr('health.diagnoses').length+ciArr('health.medications').length+ciArr('health.appointments').length+ciArr('health.hospital').length+ciArr('health.procedures').length+ciArr('health.allergies').length+ciArr('health.marks').length+healthScalars.filter(k=>String(h[k]||'').trim()).length;
  const healthBody=`<div class="ci-subhead">Schwerbehinderung &amp; Pflege</div>`+ciObjGrid('health',[['disabilityDegree','Grad der Behinderung (GdB)','','','gdb'],['careLevel','Pflegegrad','','','pflegegrad'],['valueStamp','Wertmarke','','','wertmarke']])
    +`<div class="ci-subhead">Merkzeichen</div>`+ciChipListBody('health.marks','merkzeichen')
    +`<div class="ci-subhead">Allgemein</div>`+`<div class="ci-grid" style="grid-template-columns:repeat(3,1fr)">${ciObjFld('health',['bloodType','Blutgruppe','','','blutgruppe'],h.bloodType)}${ciObjFld('health',['notes','Hinweise','textarea','wide'],h.notes)}</div>`
    +`<div class="ci-subhead">Allergien</div>`+ciStrListBody('health.allergies','')
    +`<div class="ci-subhead">Diagnosen</div>`+ciListBody('health.diagnoses')
    +`<div class="ci-subhead">Medikation</div>`+ciListBody('health.medications')+`<div class="ci-subhead">Arzttermine</div>`+ciListBody('health.appointments')+`<div class="ci-subhead">Krankenhausaufenthalte / Pflegeleistungen</div>`+ciListBody('health.hospital')+`<div class="ci-subhead">Operationen / Eingriffe / Behandlungen</div>`+ciListBody('health.procedures');
  const contactsBody=(S._pickContact?ciPickerHtml():'')+ciListBody('contacts');
  const hb1=(path,label)=>[{l:label,fn:"__ciRowAdd('"+path+"')"}];
  return [
    {key:'person',t:'Stammdaten & Adresse',c:ciCountFilled(p),body:personBody},
    {key:'care',t:'Betreuung',c:careCount,body:careBody,hb:careHb},
    {key:'contacts',t:'Adressverzeichnis / Kontakte',c:ciArr('contacts').length,body:contactsBody,hb:[{l:'+ Neuer Kontakt',fn:"__ciRowAdd('contacts')"},{l:'+ Bestehender Kontakt',fn:"__ciPickContact()"}]},
    {key:'fristen',t:'Fristen',c:ciArr('fristen').length,body:ciListBody('fristen'),hb:hb1('fristen','+ Frist')},
    {key:'health',t:'Gesundheit',c:healthCount,body:healthBody,hb:[{l:'+ Allergie',fn:"__ciStrAdd('health.allergies')"},{l:'+ Merkzeichen',fn:"__ciStrAdd('health.marks')"},{l:'+ Diagnose',fn:"__ciRowAdd('health.diagnoses')"},{l:'ICD für alle ⌕',fn:"__ciIcdAll()"},{l:'+ Medikament',fn:"__ciRowAdd('health.medications')"},{l:'+ Arzttermin',fn:"__ciRowAdd('health.appointments')"},{l:'+ Krankenhaus',fn:"__ciRowAdd('health.hospital')"},{l:'+ Behandlung',fn:"__ciRowAdd('health.procedures')"}]},
    {key:'approvals',t:'Genehmigungen',c:ciArr('approvals').length,body:ciListBody('approvals'),hb:hb1('approvals','+ Genehmigung')},
    {key:'assets',t:'Vermögen',c:ciArr('assets').length,body:ciListBody('assets'),hb:hb1('assets','+ Vermögenswert')},
    {key:'benefits',t:'Leistungen / Einkünfte',c:ciArr('benefits').length,body:ciListBody('benefits'),hb:hb1('benefits','+ Leistung')},
    {key:'identifiers',t:'Identifikationsnummern',c:ciArr('identifiers').length,body:ciListBody('identifiers'),hb:hb1('identifiers','+ Nummer')},
    {key:'insurances',t:'Versicherungen',c:ciArr('insurances').length,body:ciListBody('insurances'),hb:hb1('insurances','+ Versicherung')},
    {key:'banks',t:'Bankverbindungen',c:ciArr('banks').length,body:ciListBody('banks'),hb:hb1('banks','+ Bankverbindung')},
    {key:'socialNetwork',t:'Soziales Netzwerk',c:ciArr('socialNetwork').length,body:ciListBody('socialNetwork'),hb:hb1('socialNetwork','+ Bezugsperson')},
    {key:'accommodation',t:'Unterkunft',c:ciCountFilled(e.accommodation),body:ciObjGrid('accommodation',[['type','Wohnform','','','unterkunftsart'],['heating','Heizungsart','','','heizung'],['hotWaterPreparation','Warmwasseraufbereitung','','','warmwasser'],['institution','Institutionsname (Name der Einrichtung)','','wide','institution'],['monthlyCost','Monatliche Kosten gesamt'],['basicRent','Grundmiete'],['heatingCosts','Heizkosten']])},
    {key:'provisions',t:'Vorsorge & Verfügungen',c:ciCountFilled(e.provisions),body:ciObjGrid('provisions',[['vorsorgevollmacht','Vorsorgevollmacht','','','vorsorgestatus'],['patientenverfuegung','Patientenverfügung','','','vorsorgestatus'],['betreuungsverfuegung','Betreuungsverfügung','','','vorsorgestatus'],['testament','Testament','','','vorsorgestatus'],['vorsorgeregister','Vorsorgeregister','','','vorsorgestatus']])},
    {key:'expenses',t:'Ausgaben (Lebensunterhalt)',c:ciArr('expenses').length,body:ciListBody('expenses'),hb:hb1('expenses','+ Ausgabe')},
    {key:'schulden',t:'Schulden / Gläubiger',c:ciArr('schulden').length,body:ciListBody('schulden'),hb:hb1('schulden','+ Gläubiger')},
    {key:'dokuEntries',t:'Falldokumentation',c:ciArr('dokuEntries').length,body:ciListBody('dokuEntries'),hb:hb1('dokuEntries','+ Doku-Eintrag')},
    {key:'personalContacts',t:'Persönlicher Kontakt (§ 1863)',c:ciArr('personalContacts').length,body:ciListBody('personalContacts'),hb:hb1('personalContacts','+ Kontakt')},
    {key:'remunerationDeadlines',t:'Vergütungs-Antragsfristen',c:ciArr('remunerationDeadlines').length,body:ciListBody('remunerationDeadlines'),hb:hb1('remunerationDeadlines','+ Frist')},
    {key:'startDeadlines',t:'Gesetzliche Fristen',c:ciArr('startDeadlines').length,body:ciListBody('startDeadlines'),hb:hb1('startDeadlines','+ Frist')},
    {key:'documentsToCreate',t:'Zu erstellende Dokumente',c:ciArr('documentsToCreate').length,body:ciListBody('documentsToCreate'),hb:hb1('documentsToCreate','+ Dokument')},
    {key:'handkasse',t:'Handkasse / Barbetrag',c:ciArr('handkasse').length,body:ciListBody('handkasse'),hb:hb1('handkasse','+ Buchung')},
    {key:'assetManagement',t:'Verfügungsstellung',c:ciArr('assetManagement').length,body:ciListBody('assetManagement'),hb:hb1('assetManagement','+ Regelung')},
    {key:'appointments',t:'Termine (Kalender)',c:ciArr('appointments').length,body:ciListBody('appointments'),hb:hb1('appointments','+ Termin')},
    {key:'tasks',t:'Aufgaben',c:ciArr('tasks').length,body:ciListBody('tasks'),hb:hb1('tasks','+ Aufgabe')},
    {key:'followUps',t:'Wiedervorlagen',c:ciArr('followUps').length,body:ciListBody('followUps'),hb:hb1('followUps','+ Wiedervorlage')},
    {key:'goalDecisionChanges',t:'Bedarfe & Wille',c:ciArr('goalDecisionChanges').length,body:ciListBody('goalDecisionChanges'),hb:hb1('goalDecisionChanges','+ Vorschlag')}
  ];
}
function renderReview(){
  if(S.targetMode==='existing'&&ciOnline()&&!S._exist&&!S._existLoading){S._existLoading=true;ciEnsureExistSnapshot().then(()=>{S._existLoading=false;try{ciReviewRefresh();}catch(_e){}}).catch(()=>{S._existLoading=false;});}
  try{ciSeedStandardFristen();}catch(_e){}
  try{ciSeedStandardDocs();}catch(_e){}
  if(!S._calLoaded&&ciOnline()&&typeof window.__calLoadConnections==='function'){S._calLoaded=true;window.__calLoadConnections().then(()=>{try{ciReviewRefresh();}catch(_e){}}).catch(()=>{});}
  ciRegisterCombos();
  const mods=moduleSummaries();
  mods.forEach(m=>{
    if(S.applyFlags[m.key]===undefined){
      const legal=(m.key==='remunerationDeadlines'||m.key==='startDeadlines');
      S.applyFlags[m.key]=legal?((S.legalDeadlineMode||'suggest')==='create'&&m.c>0):(m.c>0);
    }
  });
  S._modOpen=S._modOpen||{};
  frame(`<div class="ci-card"><h2>5 · Prüfen &amp; Übernehmen</h2><p class="desc">Die KI hat folgende Daten erkannt. Alle Einträge lassen sich direkt bearbeiten, einzeln an-/abwählen oder löschen; über die „+"-Buttons in den Kopfzeilen ergänzen Sie Einträge von Hand. Das Häkchen an der Karte wählt das ganze Modul zur Übernahme (Reihenfolge wie im Menü).</p>
    <div class="ci-topbar"><button type="button" onclick="window.__ciAllOpen()">Alle ausklappen</button><button type="button" onclick="window.__ciAllClose()">Alle zuklappen</button><span class="ci-topsep"></span><button type="button" onclick="window.__ciAllSelect()">Alle auswählen</button><button type="button" onclick="window.__ciAllDeselect()">Alle abwählen</button></div>
    ${mods.map((m,i)=>{const open=(S._modOpen[m.key]!==undefined)?S._modOpen[m.key]:m.c>0;return `<div class="ci-mod${open?' open':''}" id="ciMod${i}"><div class="ci-mod-h" onclick="window.__ciModToggle(this,'${m.key}')"><input type="checkbox" ${S.applyFlags[m.key]?'checked':''} onclick="event.stopPropagation();window.__ciFlag('${m.key}',this.checked)"><span class="t">${esc(m.t)}</span><span class="hb">${(m.hb||[]).map(b=>`<button type="button" class="ci-hbtn"${b.dis?' disabled':''}${b.tt?` title="${att(b.tt)}"`:''} onclick="event.stopPropagation();${b.dis?'':'window.'+b.fn}">${esc(b.l)}</button>`).join('')}</span><span class="c">${m.c} erkannt · Details ▾</span></div><div class="ci-mod-b">${m.body}</div></div>`;}).join('')}
    <div class="ci-foot"><button class="ci-btn ghost" onclick="window.__ciBack(3)">← Zurück</button><div class="spacer"></div><span class="ci-status" id="ciApplyStat"></span><button class="ci-btn" onclick="window.__ciApply()">Weiter: Ordnerstruktur →</button></div>
  </div>`);
}
window.__ciFlag=function(k,v){S.applyFlags[k]=v;};
window.__ciModToggle=function(el,key){const card=el.closest('.ci-mod');if(!card)return;card.classList.toggle('open');S._modOpen=S._modOpen||{};S._modOpen[key]=card.classList.contains('open');};
window.__ciEdit=function(path,idx,key,val){const arr=ciArr(path);if(arr[idx]){arr[idx][key]=val;if(key==='account'){if(path==='appointments')arr[idx].calList='';if(path==='tasks')arr[idx].taskList='';ciReviewRefresh();}ciSaveDraftSoon();}};
window.__ciRouteToggle=function(path,idx,key){const arr=ciArr(path);if(!arr[idx])return;arr[idx][key]=(arr[idx][key]===false);ciReviewRefresh();ciSaveDraftSoon();};
window.__ciEditObj=function(objPath,key,val){const e=S.extract||(S.extract=normalizeExtract({}));e[objPath]=e[objPath]||{};e[objPath][key]=val;ciSaveDraftSoon();};
window.__ciRowUse=function(path,idx,use){const arr=ciArr(path);if(!arr[idx])return;if(use)delete arr[idx]._use;else arr[idx]._use=false;ciReviewRefresh();ciSaveDraftSoon();};
window.__ciRowDel=function(path,idx){const arr=ciArr(path);arr.splice(idx,1);ciReviewRefresh();ciSaveDraftSoon();};
window.__ciRowAdd=function(path){const defs=CI_ROWS[path]||[];const o={};defs.forEach(d=>{o[d[0]]=d[2]==='check'?false:'';});if(path==='fristen'){o.toCal=true;o.toTask=true;}ciArr(path).push(o);S._modOpen=S._modOpen||{};S._modOpen[ciModKeyOf(path)]=true;ciReviewRefresh();ciSaveDraftSoon();};
window.__ciPickContact=function(){S._pickContact=!S._pickContact;if(S._pickContact)S._pickList=ciContactBase();S._modOpen=S._modOpen||{};S._modOpen.contacts=true;ciReviewRefresh();};
window.__ciPickContactAdd=function(i){const c=(S._pickList||[])[i];if(!c)return;ciArr('contacts').push({role:c.role||'',institution:c.institution||'',salutation:c.salutation||'',title:c.title||'',firstName:c.firstName||'',lastName:c.lastName||'',street:c.street||'',house:String(c.house||''),postal:String(c.postal||''),city:c.city||'',phone:c.phone||'',email:c.email||'',fax:c.fax||'',status:c.status||'aktiv'});S._pickContact=false;ciReviewRefresh();ciSaveDraftSoon();};
window.__ciBaseTake=function(k){const e=S.extract||{};const src=(k==='fileNumber'||k==='courtName'||k==='startDate')?(e.care||{}):(e.person||{});if(src[k])S.base[k]=String(src[k]);ciSaveDraftSoon();ciReviewRefresh();};
// Betreuungsgericht/-behörde-Block per Kopfzeilen-Button einblenden (leer, zum Ausfüllen).
window.__ciReveal=function(w){if(w==='court')S._showCourt=true;else S._showAuthority=true;S._modOpen=S._modOpen||{};S._modOpen.care=true;ciReviewRefresh();};
window.__ciCareBlockDel=function(w){const e=S.extract||{};e.care=e.care||{};const keys=(w==='court')?['courtName','courtStreet','courtPostal','courtCity','courtPostbox']:['authorityName','authorityFileNumber','authorityStreet','authorityPostal','authorityCity'];const lbl=(w==='court')?'Betreuungsgericht':'Betreuungsbehörde';if(!confirm(lbl+' aus diesem Fall entfernen? Die eingetragene Anschrift wird gelöscht.'))return;keys.forEach(k=>{e.care[k]='';});if(w==='court'){S._showCourt=false;if(S.base)S.base.courtName='';}else S._showAuthority=false;ciReviewRefresh();ciSaveDraftSoon();};
// Gerichtsadresse online recherchieren – nutzt die App-Lookups (Justizportal, sonst OpenStreetMap).
// Diese lesen state.caseData.care.courtName; wir spiegeln den Extrakt-Namen kurz hinein und stellen ihn
// danach wieder her (der Extrakt darf keinen fremden Arbeitsbereich verändern).
window.__ciCourtLookup=async function(){
  const e=S.extract||(S.extract=normalizeExtract({}));const care=e.care||{};
  const name=String(care.courtName||S.base.courtName||'').trim();
  if(!name){try{toast('Bitte zuerst die Bezeichnung des Betreuungsgerichts eingeben.');}catch(_e){}return;}
  if(typeof navigator!=='undefined'&&navigator.onLine===false){try{toast('Keine Internetverbindung für die Gerichtsadresssuche.');}catch(_e){}return;}
  const cc=(typeof state!=='undefined'&&state&&state.caseData&&state.caseData.care)?state.caseData.care:null;
  const bak=cc?{courtName:cc.courtName,courtCity:cc.courtCity}:null;
  document.querySelectorAll('.ci-lookup').forEach(b=>b.disabled=true);
  try{
    if(cc){cc.courtName=name;cc.courtCity=care.courtCity||cc.courtCity||'';}
    let res=null;
    try{if(typeof lookupCourtViaOfficialDirectory==='function')res=await lookupCourtViaOfficialDirectory();}catch(_e){}
    if(!res&&typeof lookupCourtViaNominatim==='function'){try{res=await lookupCourtViaNominatim();}catch(_e){}}
    if(res){
      e.care=e.care||{};
      if(res.name&&!String(e.care.courtName||'').trim())e.care.courtName=res.name;
      if(res.street)e.care.courtStreet=res.street;
      if(res.postal)e.care.courtPostal=res.postal;
      if(res.city)e.care.courtCity=res.city;
      S._showCourt=true;ciReviewRefresh();ciSaveDraftSoon();
      try{toast('Gerichtsadresse online ermittelt und eingetragen.');}catch(_e){}
    }else{try{toast('Die Gerichtsadresse konnte online nicht ermittelt werden – bitte das amtliche Verzeichnis nutzen.');}catch(_e){}}
  }catch(err){try{toast('Online-Suche nicht möglich: '+(err&&err.message||err));}catch(_e){}}
  finally{if(cc&&bak){cc.courtName=bak.courtName;cc.courtCity=bak.courtCity;}document.querySelectorAll('.ci-lookup').forEach(b=>b.disabled=false);}
};
// ICD-Recherche: mit KI-Direktverbindung Code + exakte Bezeichnung; ohne KI Web-Suche je Diagnose.
function ciIcdWebSearch(t){try{window.open('https://www.google.com/search?q='+encodeURIComponent(String(t||'')+' ICD-10-GM Code'),'_blank','noopener');}catch(_e){}}
async function __ciIcdRun(list){
  const c=(typeof ensureAIConfig==='function')?ensureAIConfig():null;
  if(!c||typeof aiProviderKeyConfigured!=='function'||!aiProviderKeyConfigured(c.provider)||typeof providerCall!=='function')return null;
  const schema={type:'object',additionalProperties:false,required:['results'],properties:{results:{type:'array',items:{type:'object',additionalProperties:false,required:['icd','text'],properties:{icd:{type:'string'},text:{type:'string'}}}}}};
  const prompt='Du bist eine erfahrene medizinische Kodierfachkraft. Ordne jedem der folgenden Diagnosetexte den passenden ICD-10-GM-Code (deutsche amtliche Fassung) zu und formuliere die exakte, standardisierte deutsche Diagnosebezeichnung. Gib in results GENAU einen Eintrag pro Eingabe zurück, in identischer Reihenfolge. icd = der Code (z. B. "I25.29"); wenn kein eindeutiger Code bestimmbar ist, lasse icd leer. text = präzise Diagnosebezeichnung.\n\nDIAGNOSEN:\n'+list.map((t,i)=>(i+1)+'. '+t).join('\n');
  try{window.__aiModuleKey='intake';const out=await providerCall(prompt,schema,c,[]);return (out&&Array.isArray(out.results))?out.results:null;}catch(_e){return null;}
}
window.__ciDocTitleRule=function(path,idx){
  const d=ciArr(path)[idx];if(!d)return;
  const dt=String(d.docType||'').trim();
  const recs=(Array.isArray(d.recipients)&&d.recipients.length)?d.recipients:(d.recipient?[String(d.recipient)]:[]);
  const rec=recs[0]||'';
  const base=(dt&&dt!=='Freidokument')?dt:'Schreiben';
  d.title=base+(rec?(' an '+rec):'');
  ciReviewRefresh();ciSaveDraftSoon();
};
window.__ciDocTitleAi=async function(path,idx){
  const d=ciArr(path)[idx];if(!d)return;
  const c=(typeof ensureAIConfig==='function')?ensureAIConfig():null;
  if(!c||typeof aiProviderKeyConfigured!=='function'||!aiProviderKeyConfigured(c.provider)||typeof providerCall!=='function'){try{toast('KI-Direktverbindung ist nicht eingerichtet.');}catch(_e){}return;}
  const recs=(Array.isArray(d.recipients)&&d.recipients.length)?d.recipients:(d.recipient?[String(d.recipient)]:[]);
  try{toast('Titel wird per KI vorgeschlagen …');}catch(_e){}
  const schema={type:'object',additionalProperties:false,required:['title'],properties:{title:{type:'string'}}};
  const prompt=window.__aiTpl('ci.doctitle')+(d.docType||'Freidokument')+'\nEmpfänger: '+(recs.join(', ')||'—')+'\nStichpunkte/Begründung: '+(d.reason||'—')+'\nGib nur {title} zurück.';
  try{window.__aiModuleKey='intake';const out=await providerCall(prompt,schema,c,[]);if(out&&out.title){d.title=String(out.title).trim();ciReviewRefresh();ciSaveDraftSoon();}else{try{toast('Kein Titelvorschlag erhalten.');}catch(_e){}}}catch(_e){try{toast('Titelvorschlag fehlgeschlagen.');}catch(_e2){}}
};
window.__ciRecDel=function(path,idx,ri){
  const d=ciArr(path)[idx];if(!d)return;
  if(!Array.isArray(d.recipients))d.recipients=d.recipient?[String(d.recipient)]:[];
  d.recipients.splice(ri,1);
  d.recipient=d.recipients.join(', ');
  ciReviewRefresh();ciSaveDraftSoon();
};
window.__ciRecPick=async function(path,idx){
  const d=ciArr(path)[idx];if(!d)return;
  if(!Array.isArray(d.recipients))d.recipients=d.recipient?[String(d.recipient)]:[];
  // Büro-Kontakte kommen online erst per Fetch – im Intake bisher nie geladen, daher nachziehen.
  try{if(typeof window.__baLoadServerBuero==='function')await window.__baLoadServerBuero();}catch(_e){}
  const intake=(S.extract&&Array.isArray(S.extract.contacts))?S.extract.contacts:[];
  let wide=[];try{if(typeof window.__baWideRows==='function')wide=window.__baWideRows()||[];}catch(_e){}
  const nameOf=c=>[c.institution,[c.title,c.firstName,c.lastName].filter(Boolean).join(' ')].filter(Boolean).join(' · ')||c.email||'Kontakt';
  const items=intake.map(c=>({c,src:'intake',grp:'intake',label:nameOf(c),sub:'Intake (dieser Fall)'}));
  wide.forEach(c=>{
    if(!c)return;
    if(typeof ciContactMatch==='function'&&ciContactMatch(intake,c))return; // bereits als Intake-Kontakt wählbar
    items.push({c,src:c.__buero?'buero':'case',grp:'ab',label:nameOf(c),sub:c.__buero?'Adressbuch (büroweit)':('Fall: '+(c.__cases||'—'))});
  });
  const sel=new Set();
  const ov=document.createElement('div');
  ov.style.cssText='position:fixed;inset:0;z-index:2147483300;display:flex;align-items:center;justify-content:center;background:rgba(15,23,42,.5);padding:20px';
  const row=(it,i)=>`<label class="ci-recpick-row" data-i="${i}"><input type="checkbox" data-i="${i}"><span><span class="n">${esc(it.label)}</span><span class="s">${esc(it.sub)}${it.c.email?(' · '+esc(it.c.email)):''}</span></span></label>`;
  const grpHtml=(g,titel,leer)=>{
    const rows=items.map((it,i)=>({it,i})).filter(x=>x.it.grp===g);
    const body=rows.length?rows.map(x=>row(x.it,x.i)).join(''):`<div class="ci-recgrp-empty">${leer}</div>`;
    return `<div class="ci-recgrp" data-g="${g}"><button type="button" class="ci-recgrp-h"><span class="tri">▾</span>${titel}<span class="ct" data-ct="${g}">${rows.length}</span></button><div class="ci-recgrp-b">${body}</div></div>`;
  };
  ov.innerHTML=`<div style="background:#fff;border-radius:14px;max-width:780px;width:100%;height:min(720px,88vh);display:flex;flex-direction:column;box-shadow:0 24px 70px rgba(0,0,0,.4);overflow:hidden">`
    +`<div style="padding:18px 22px;border-bottom:1px solid #eef2f6;font-weight:700;font-size:16px">Empfänger wählen</div>`
    +`<input type="text" id="ciRecSearch" placeholder="Suchen (Name, Institution, Fall, E-Mail) …" style="margin:14px 22px 10px;padding:10px 14px;border:1px solid #c4d0da;border-radius:9px;font-size:14px">`
    +`<div id="ciRecList" style="overflow:auto;flex:1">`
    +grpHtml('intake','Kontakte aus dem Intake (dieser Fall)','Noch keine Kontakte im Intake angelegt.')
    +grpHtml('ab','Kontakte aus dem Adressverzeichnis (büroweit & alle Fälle)','Keine weiteren Kontakte im Adressverzeichnis.')
    +`</div>`
    +`<div style="padding:14px 22px;border-top:1px solid #eef2f6;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">`
    +`<span style="font-size:12px;color:#8794a1">Kontakte aus Adressbuch/anderen Fällen werden zusätzlich als neuer Fall-Kontakt übernommen.</span>`
    +`<span style="white-space:nowrap"><button type="button" id="ciRecCancel" style="border:1px solid #c4d0da;background:#fff;border-radius:9px;padding:9px 16px;cursor:pointer;font-size:14px">Abbrechen</button> <button type="button" id="ciRecOk" style="border:0;background:#2563eb;color:#fff;border-radius:9px;padding:9px 18px;cursor:pointer;font-weight:700;font-size:14px">Übernehmen</button></span>`
    +`</div></div>`;
  document.body.appendChild(ov);
  const close=()=>{try{document.body.removeChild(ov);}catch(_e){}};
  ov.addEventListener('click',e=>{if(e.target===ov)close();});
  ov.querySelectorAll('.ci-recgrp-h').forEach(h=>h.addEventListener('click',()=>{h.closest('.ci-recgrp').classList.toggle('closed');}));
  ov.querySelectorAll('input[type=checkbox]').forEach(cb=>cb.addEventListener('change',()=>{const i=+cb.getAttribute('data-i');if(cb.checked)sel.add(i);else sel.delete(i);}));
  const search=ov.querySelector('#ciRecSearch');
  // Filter über Klasse, NICHT style.display='' – das würde das display:flex der Zeile zerstören.
  // Bei aktiver Suche werden beide Gruppen aufgeklappt und die Zähler zeigen Treffer/Gesamt.
  if(search)search.addEventListener('input',()=>{
    const q=search.value.toLowerCase();
    const vis={intake:0,ab:0},tot={intake:0,ab:0};
    ov.querySelectorAll('.ci-recpick-row').forEach(r=>{
      const i=+r.getAttribute('data-i');const it=items[i];tot[it.grp]++;
      const hit=!q||((it.label||'')+' '+(it.sub||'')+' '+(it.c.email||'')).toLowerCase().indexOf(q)>=0;
      r.classList.toggle('ci-hide',!hit);if(hit)vis[it.grp]++;
    });
    ov.querySelectorAll('.ci-recgrp').forEach(g=>{
      const k=g.getAttribute('data-g');
      if(q)g.classList.remove('closed');
      const ct=g.querySelector('[data-ct]');
      if(ct)ct.textContent=q?(vis[k]+' von '+tot[k]):String(tot[k]);
    });
  });
  ov.querySelector('#ciRecCancel').addEventListener('click',close);
  ov.querySelector('#ciRecOk').addEventListener('click',()=>{
    let added=0;
    Array.from(sel).sort((a,b)=>a-b).forEach(i=>{
      const it=items[i];if(!it)return;const nm=nameOf(it.c);
      if(d.recipients.indexOf(nm)<0){d.recipients.push(nm);added++;}
      if(it.src!=='intake'){
        const exists=(typeof ciContactMatch==='function')?ciContactMatch(S.extract.contacts,it.c):null;
        if(!exists){
          S.extract.contacts.push({role:it.c.role||it.c.category||'',institution:it.c.institution||'',salutation:it.c.salutation||'',title:it.c.title||'',firstName:it.c.firstName||'',lastName:it.c.lastName||'',street:it.c.street||'',house:String(it.c.house||''),postal:String(it.c.postal||''),city:it.c.city||'',phone:it.c.phone||it.c.mobile||'',email:it.c.email||'',fax:it.c.fax||'',status:'aktiv',_use:true});
          if(S.applyFlags)S.applyFlags.contacts=true;
        }
      }
    });
    d.recipient=d.recipients.join(', ');
    close();ciReviewRefresh();ciSaveDraftSoon();
    if(added){try{toast(added+' Empfänger übernommen.');}catch(_e){}}
  });
  setTimeout(()=>{try{if(search)search.focus();}catch(_e){}},30);
};
window.__ciIbanGen=function(idx){const b=ciArr('banks')[idx];if(!b)return;const blz=prompt('Bankleitzahl (8-stellig):','');if(blz===null)return;const kto=prompt('Kontonummer:','');if(kto===null)return;const iban=(window.__ibanComputeDE)?window.__ibanComputeDE(blz,kto):null;if(!iban){toast('IBAN nicht berechenbar (BLZ 8-stellig, Kontonummer max. 10-stellig).');return;}b.iban=iban;ciReviewRefresh();ciSaveDraftSoon();toast('IBAN berechnet: '+iban);};
window.__ciBicGen=async function(idx){const b=ciArr('banks')[idx];if(!b)return;if(typeof navigator!=='undefined'&&navigator.onLine===false){toast('Keine Internetverbindung für die BIC-Ermittlung.');return;}if(typeof window.__ibanLookupBic!=='function'){toast('BIC-Ermittlung nicht verfügbar.');return;}toast('BIC wird online ermittelt …');const res=await window.__ibanLookupBic(b.iban);if(!res){toast('BIC konnte nicht ermittelt werden – eine vollständige, gültige IBAN ist nötig.');return;}b.bic=res.bic;if(res.bank&&!String(b.institution||'').trim())b.institution=res.bank;ciReviewRefresh();ciSaveDraftSoon();toast('BIC ermittelt: '+res.bic);};
window.__ciIcdOne=async function(idx){
  const arr=ciArr('health.diagnoses');const d=arr[idx];if(!d)return;
  const t=String(d.text||'').trim();if(!t){try{toast('Bitte zuerst die Diagnose eingeben.');}catch(_e){}return;}
  try{toast('ICD-Code wird recherchiert …');}catch(_e){}
  const res=await __ciIcdRun([t]);
  if(res===null){ciIcdWebSearch(t);return;}
  if(res[0]){if(res[0].icd)d.icd=res[0].icd;if(res[0].text)d.text=res[0].text;ciReviewRefresh();ciSaveDraftSoon();try{toast('ICD-Code ergänzt.');}catch(_e){}}
  else try{toast('Kein Code gefunden.');}catch(_e){}
};
window.__ciIcdAll=async function(){
  const arr=ciArr('health.diagnoses');const items=arr.map((d,i)=>({d,i})).filter(x=>String(x.d.text||'').trim());
  if(!items.length){try{toast('Keine Diagnosen vorhanden.');}catch(_e){}return;}
  try{toast('ICD-Codes werden recherchiert …');}catch(_e){}
  const res=await __ciIcdRun(items.map(x=>String(x.d.text||'').trim()));
  if(res===null){if(!confirm('KI-Direktverbindung nicht eingerichtet. Stattdessen die ICD-Suche für jede Diagnose im Browser öffnen ('+items.length+' Tabs)?'))return;items.forEach(x=>ciIcdWebSearch(String(x.d.text||'').trim()));return;}
  let n=0;res.forEach((r,k)=>{const it=items[k];if(it&&r){if(r.icd){it.d.icd=r.icd;n++;}if(r.text)it.d.text=r.text;}});
  ciReviewRefresh();ciSaveDraftSoon();try{toast(n+' ICD-Code(s) ergänzt.');}catch(_e){}
};
// „Alle ausklappen/zuklappen/auswählen/abwählen" der Modul-Karten.
window.__ciAllOpen=function(){S._modOpen=S._modOpen||{};moduleSummaries().forEach(m=>{S._modOpen[m.key]=true;});ciReviewRefresh();};
window.__ciAllClose=function(){S._modOpen=S._modOpen||{};moduleSummaries().forEach(m=>{S._modOpen[m.key]=false;});ciReviewRefresh();};
window.__ciAllSelect=function(){moduleSummaries().forEach(m=>{S.applyFlags[m.key]=true;});ciReviewRefresh();};
window.__ciAllDeselect=function(){moduleSummaries().forEach(m=>{S.applyFlags[m.key]=false;});ciReviewRefresh();};
// Die eigentliche Übernahme erfolgt erst am Schluss (Schritt 6) – entweder als NEUER Server-Fall
// oder in den aktuellen Arbeitsbereich. So wird kein bereits geöffneter Fall versehentlich verändert.
window.__ciApply=function(){S.step=5;renderStep();};

async function applyExtract(){
  const e=S.extract||{};
  if(typeof ensureState==='function')try{ensureState()}catch(_e){}
  const cd=state.caseData;cd.person=cd.person||{};cd.care=cd.care||{};
  // Basisdaten immer setzen
  // Manuell eingegebene Basisdaten haben VORRANG (so verspricht es der Konflikt-Kasten im Prüfen-Schritt).
  if(S.base.firstName)cd.person.firstName=S.base.firstName;
  if(S.base.lastName)cd.person.lastName=S.base.lastName;
  if(S.base.birthDate)cd.person.birthDate=ciDeDate(S.base.birthDate); // App-Format TT.MM.JJJJ
  if(S.base.fileNumber)cd.care.fileNumber=S.base.fileNumber;
  if(S.base.courtName)cd.care.courtName=S.base.courtName;
  if(S.base.startDate)cd.care.startDate=ciDeDate(S.base.startDate);
  const F=S.applyFlags;
  if(F.person){const p=e.person||{};
    ['salutation','title','firstName','lastName','birthName','birthDate','gender','birthPlace','birthCountry','nationality','nationality2','maritalStatus','maritalSince','religion','street','houseNumber','houseLetter','postalCode','city','postbox','country','foreignCity','institution','phone','mobile','email'].forEach(k=>{if(p[k]!=null&&String(p[k]).trim())cd.person[k]=(k==='birthDate'||k==='maritalSince')?ciDeDate(p[k]):p[k];});
    // App-Aliasse (siehe extractMaster): house=houseNumber, postal=postalCode, nationalities=[n1,n2]
    if(cd.person.houseNumber)cd.person.house=cd.person.houseNumber;
    if(cd.person.postalCode)cd.person.postal=cd.person.postalCode;
    if(cd.person.nationality||cd.person.nationality2)cd.person.nationalities=[cd.person.nationality,cd.person.nationality2].filter(Boolean);
  }
  // Betreuung (eigene Kategorie 2026-07-18): Gerichts-/Behörden-Anschrift + Aufgabenkreise.
  if(F.care){const care=e.care||{};
    ['fileNumber','courtName','startDate','courtStreet','courtPostal','courtCity','courtPostbox','authorityName','authorityStreet','authorityPostal','authorityCity','authorityFileNumber'].forEach(k=>{if(care[k]!=null&&String(care[k]).trim())cd.care[k]=(k==='startDate')?ciDeDate(care[k]):care[k];});
    const tadSrc=(Array.isArray(care.taskAreaDetails)&&care.taskAreaDetails.length)?ciUsed(care.taskAreaDetails):((care.taskAreas||[]).map(n=>({name:n,consentReservation:false})));
    if(tadSrc.length){cd.care.taskAreas=cd.care.taskAreas||[];cd.care.taskAreaDetails=cd.care.taskAreaDetails||[];tadSrc.forEach(t=>{const n=String(t.name||'').trim();if(n&&!cd.care.taskAreas.includes(n)){cd.care.taskAreas.push(n);cd.care.taskAreaDetails.push({name:n,consentReservation:!!t.consentReservation});}});}
  }
  // Kontakte: vorhandene Eintraege werden ERGAENZT statt dupliziert (gleiche Zuordnung wie die
  // NEU/Bestehend-Kennzeichnung im Pruefen-Schritt, ciContactMatch).
  if(F.contacts){cd.contacts=Array.isArray(cd.contacts)?cd.contacts:[];ciUsed(e.contacts).forEach(c=>{const ex=ciContactMatch(cd.contacts,c);if(ex){['role','salutation','title','firstName','lastName','institution','street','house','postal','city','phone','email','fax'].forEach(k=>{const v=String(c[k]||'').trim();if(v)ex[k]=v;});if(!String(ex.status||'').trim()&&c.status)ex.status=c.status;}else{cd.contacts.push({status:c.status||'aktiv',role:c.role||'',salutation:c.salutation||'',title:c.title||'',firstName:c.firstName||'',lastName:c.lastName||'',institution:c.institution||'',street:c.street||'',house:c.house||'',postal:c.postal||'',city:c.city||'',phone:c.phone||'',mobile:'',email:c.email||'',fax:c.fax||'',fileNumber:''});}});}
  if(F.health){cd.healthInfo=cd.healthInfo||{};const h=e.health||{};
    if(h.bloodType)cd.healthInfo.bloodType=h.bloodType;
    const allergNew=(Array.isArray(h.allergies)?h.allergies:(h.allergies?[h.allergies]:[])).map(x=>String(x||'').trim()).filter(Boolean);
    if(allergNew.length){const aCur=String(cd.healthInfo.allergies||'').split(/[;,]\s*/).map(x=>x.trim()).filter(Boolean);allergNew.forEach(a=>{if(!aCur.some(c2=>ciNormV(c2)===ciNormV(a)))aCur.push(a);});cd.healthInfo.allergies=aCur.join(', ');}
    if(h.notes&&String(cd.healthInfo.notes||'').indexOf(h.notes)<0)cd.healthInfo.notes=[cd.healthInfo.notes,h.notes].filter(Boolean).join('\n');
    cd.healthInfo.diagnoses=Array.isArray(cd.healthInfo.diagnoses)?cd.healthInfo.diagnoses:[];ciUsed(h.diagnoses).forEach(d=>{const ex=cd.healthInfo.diagnoses.find(x=>x&&CI_MATCHERS['health.diagnoses'](d,x));if(ex){if(d.icd)ex.icd=d.icd;if(d.text)ex.text=d.text;if(d.since)ex.since=ciDeDate(d.since);}else cd.healthInfo.diagnoses.push({icd:d.icd||'',text:d.text||'',since:ciDeDate(d.since||'')});});
    cd.healthInfo.medications=Array.isArray(cd.healthInfo.medications)?cd.healthInfo.medications:[];ciUsed(h.medications).forEach(m=>{const ex=cd.healthInfo.medications.find(x=>x&&CI_MATCHERS['health.medications'](m,x));if(ex){if(m.dose)ex.dose=m.dose;if(m.schedule)ex.schedule=m.schedule;}else cd.healthInfo.medications.push({name:m.name||'',dose:m.dose||'',schedule:m.schedule||''});});
    ['appointments','hospital','procedures'].forEach(sec=>{const keys=CI_DIFF_FIELDS['health.'+sec]||[];cd.healthInfo[sec]=Array.isArray(cd.healthInfo[sec])?cd.healthInfo[sec]:[];ciUsed(h[sec]).forEach(a=>{const ex=cd.healthInfo[sec].find(x=>x&&CI_MATCHERS['health.'+sec](a,x));if(ex){keys.forEach(k=>{if(a[k])ex[k]=a[k];});}else{const rec={};keys.forEach(k=>{rec[k]=a[k]||'';});cd.healthInfo[sec].push(rec);}});});
    // Schwerbehinderung/Pflege gehören ins Stammdaten-Modell caseData.health.
    cd.health=cd.health||{};
    if(h.disabilityDegree)cd.health.disabilityDegree=h.disabilityDegree;
    if(h.careLevel)cd.health.careLevel=h.careLevel;
    if(h.valueStamp)cd.health.valueStamp=h.valueStamp;
    const marks=(Array.isArray(h.marks)?h.marks:(String(h.marksText||'').split(/[\n;,]+/))).map(x=>String(x||'').trim()).filter(Boolean);
    if(marks.length){const mCur=Array.isArray(cd.health.marks)?cd.health.marks.slice():[];marks.forEach(m2=>{if(!mCur.some(c2=>ciNormV(c2)===ciNormV(m2)))mCur.push(m2);});cd.health.marks=mCur;cd.health.marksText=mCur.join(', ');}
  }
  // Auf die KANONISCHEN Modul-Schlüssel abbilden (Audit 2026-07): der Extrakt liefert
  // assets={type,description,value} / benefits={type,provider,amount}, die Vermögens-/Lebensunterhalts-
  // Blätter (vaSheetXml/luSheetXml) lesen aber category/details/institution/amount bzw.
  // category/description/provider/frequency/total/monthly. Ohne Mapping blieben importierte
  // Vermögenswerte komplett unsichtbar und Einkünfte nur teilweise (Fallback) sichtbar.
  if(F.assets){cd.assets=cd.assets||{begin:[],end:[],debtsBegin:[],debtsEnd:[]};cd.assets.begin=Array.isArray(cd.assets.begin)?cd.assets.begin:[];ciUsed(e.assets).forEach(a=>{const ex=cd.assets.begin.find(x=>x&&CI_MATCHERS.assets(a,x));if(ex){if(a.value)ex.amount=a.value;}else cd.assets.begin.push({category:a.type||'',details:a.description||'',institution:'',amount:a.value||''});});}
  if(F.benefits){cd.livelihood=cd.livelihood||{income:[],expenses:[]};cd.livelihood.income=Array.isArray(cd.livelihood.income)?cd.livelihood.income:[];ciUsed(e.benefits).forEach(b=>{const ex=cd.livelihood.income.find(x=>x&&CI_MATCHERS.benefits(b,x));if(ex){if(b.amount)ex.monthly=b.amount;}else cd.livelihood.income.push({category:b.type||'',description:b.type||'',provider:b.provider||'',frequency:'',total:'',monthly:b.amount||''});});}
  // Intake-Audit 2026-07-17: die übrigen datentragenden Module (kanonische Feldnamen wie in den
  // Modul-Editoren/Excel-Injektoren - siehe arrayDefsV156 bzw. SR-Template).
  if(F.identifiers){cd.identifiers=Array.isArray(cd.identifiers)?cd.identifiers:[];ciUsed(e.identifiers).forEach(x=>{const ex=cd.identifiers.find(y=>y&&CI_MATCHERS.identifiers(x,y));if(ex){if(x.number)ex.number=x.number;if(x.validUntil)ex.validUntil=ciDeDate(x.validUntil);if(x.status)ex.status=x.status;}else cd.identifiers.push({type:x.type||'',number:x.number||'',validUntil:ciDeDate(x.validUntil||''),status:x.status||'vorhanden'});});}
  if(F.insurances){cd.insurances=Array.isArray(cd.insurances)?cd.insurances:[];ciUsed(e.insurances).forEach(x=>{const ex=cd.insurances.find(y=>y&&CI_MATCHERS.insurances(x,y));if(ex){if(x.institution)ex.institution=x.institution;if(x.number)ex.number=x.number;if(x.details)ex.details=x.details;}else cd.insurances.push({type:x.type||'',institution:x.institution||'',number:x.number||'',details:x.details||''});});}
  if(F.banks){cd.banks=Array.isArray(cd.banks)?cd.banks:[];ciUsed(e.banks).forEach(x=>{const ex=cd.banks.find(y=>y&&CI_MATCHERS.banks(x,y));if(ex){if(x.type)ex.type=x.type;if(x.institution){ex.institution=x.institution;ex.bankName=x.institution;}if(x.iban)ex.iban=x.iban;if(x.bic)ex.bic=x.bic;if(x.accountHolder)ex.accountHolder=x.accountHolder;}else cd.banks.push({type:x.type||'',institution:x.institution||'',bankName:x.institution||'',iban:x.iban||'',bic:x.bic||'',accountHolder:x.accountHolder||''});});}
  if(F.socialNetwork){cd.socialNetwork=Array.isArray(cd.socialNetwork)?cd.socialNetwork:[];ciUsed(e.socialNetwork).forEach(x=>{const ex=cd.socialNetwork.find(y=>y&&CI_MATCHERS.socialNetwork(x,y));if(ex){if(x.detail)ex.detail=x.detail;if(x.phone)ex.phone=x.phone;if(x.email)ex.email=x.email;}else cd.socialNetwork.push({status:'Aktiv',role:x.role||'',detail:x.detail||'',salutation:'',title:'',firstName:x.firstName||'',lastName:x.lastName||'',institution:'',street:'',house:'',postal:'',city:'',phone:x.phone||'',mobile:'',email:x.email||'',fullName:'',address:''});});}
  if(F.accommodation){cd.accommodation=cd.accommodation||{};const ac=e.accommodation||{};['type','institution','monthlyCost','basicRent','heatingCosts','heating','hotWaterPreparation'].forEach(k=>{if(ac[k]!=null&&String(ac[k]).trim())cd.accommodation[k]=ac[k];});
    // Kompatibilität: älterer Extrakt/Anzeige nutzte heatingType – auf das App-Feld heating spiegeln.
    if(ac.heatingType&&!String(cd.accommodation.heating||'').trim())cd.accommodation.heating=ac.heatingType;
    // Einrichtungsname zusätzlich ins Stammdaten-Feld person.institution übernehmen (dort zeigt es die App).
    if(ac.institution){cd.person=cd.person||{};cd.person.institution=ac.institution;}}
  if(F.provisions){cd.provisions=cd.provisions||{};const pv=e.provisions||{};['vorsorgevollmacht','patientenverfuegung','betreuungsverfuegung','testament','vorsorgeregister'].forEach(k=>{if(pv[k]!=null&&String(pv[k]).trim())cd.provisions[k]=pv[k];});}
  if(F.expenses){cd.livelihood=cd.livelihood||{income:[],expenses:[]};cd.livelihood.expenses=Array.isArray(cd.livelihood.expenses)?cd.livelihood.expenses:[];ciUsed(e.expenses).forEach(x=>{const ex=cd.livelihood.expenses.find(y=>y&&CI_MATCHERS.expenses(x,y));if(ex){if(x.frequency)ex.frequency=x.frequency;if(x.amount)ex.monthly=x.amount;}else cd.livelihood.expenses.push({category:x.category||'',description:x.description||'',creditor:x.creditor||'',frequency:x.frequency||'',total:'',monthly:x.amount||'',status:''});});}
  if(F.schulden){cd.schuldenregulierung=Array.isArray(cd.schuldenregulierung)?cd.schuldenregulierung:[];const daFlag=v=>v===true||/^(ja|true|1|eingerichtet|vorhanden)$/i.test(String(v||'').trim());ciUsed(e.schulden).forEach((x,ix)=>{
    const ex=cd.schuldenregulierung.find(y=>y&&CI_MATCHERS.schulden(x,y));
    if(ex){
      if(x.kategorie)ex.kategorie=x.kategorie;if(x.aktenzeichen)ex.aktenzeichen=x.aktenzeichen;
      if(x.betrag)ex.hauptforderung=x.betrag;if(x.mahnkosten)ex.mahnkosten=x.mahnkosten;
      if(x.bearbeitungskosten)ex.bearbeitungskosten=x.bearbeitungskosten;if(x.prozesskosten)ex.prozesskosten=x.prozesskosten;
      if(x.ratenhoehe)ex.ratenhoehe=x.ratenhoehe;if(x.ratenintervall)ex.ratenintervall=x.ratenintervall;
      if(daFlag(x.dauerauftrag))ex.dauerauftrag=true;
      if(x.status)ex.status=x.status;if(x.forderungsbeginn)ex.forderungsbeginn=x.forderungsbeginn;
      if(x.verwendungszweck)ex.verwendungszweck=x.verwendungszweck;
      if(x.iban)ex.iban=x.iban;if(x.bic)ex.bic=x.bic;if(x.kontoinhaber)ex.kontoinhaber=x.kontoinhaber;if(x.bankname)ex.bankname=x.bankname;
    }else cd.schuldenregulierung.push({id:'ci-sr-'+Date.now().toString(36)+'-'+ix,glaeubiger:x.glaeubiger||'',kategorie:x.kategorie||'',aktenzeichen:x.aktenzeichen||'',hauptforderung:x.betrag||'',mahnkosten:x.mahnkosten||'',bearbeitungskosten:x.bearbeitungskosten||'',prozesskosten:x.prozesskosten||'',ratenhoehe:x.ratenhoehe||'',ratenintervall:x.ratenintervall||'monatlich',dauerauftrag:daFlag(x.dauerauftrag),status:x.status||'offen',forderungsbeginn:x.forderungsbeginn||'',verwendungszweck:x.verwendungszweck||'',iban:x.iban||'',bic:x.bic||'',kontoinhaber:x.kontoinhaber||'',bankname:x.bankname||'',zahlungen:[]});
  });}
  if(F.dokuEntries){cd.documentationEntries=Array.isArray(cd.documentationEntries)?cd.documentationEntries:[];ciUsed(e.dokuEntries).forEach(x=>{if(cd.documentationEntries.some(y=>y&&CI_MATCHERS.dokuEntries(x,y)))return;cd.documentationEntries.push({year:String(x.date||'').slice(0,4),date:(function(_x){var _m=/^(\d{4})-(\d{2})-(\d{2})/.exec(String(_x||''));return _m?_m[3]+'.'+_m[2]+'.'+_m[1]:'';})(x.date),actorGroup:x.actorGroup||'',actor:x.actor||'',type:x.type||'Schriftverkehr',detail:x.detail||'',freeDetail:String(x.freeDetail||x.note||'').trim(),contactType:x.contactType||'',note:'',source:'case_intake'});});}
  if(F.personalContacts){cd.documentationEntries=Array.isArray(cd.documentationEntries)?cd.documentationEntries:[];ciUsed(e.personalContacts).forEach(x=>{var iso=String(x.date||'').slice(0,10);var art=String(x.art||'').trim()||'Persönlicher Kontakt';var dd=/^\d{4}-\d{2}-\d{2}$/.test(iso)?(iso.slice(8,10)+'.'+iso.slice(5,7)+'.'+iso.slice(0,4)):'';if(dd&&cd.documentationEntries.some(y=>y&&y.source==='kontaktmonitor'&&String(y.contactType||'')===art&&String(y.freeDetail||'').indexOf(dd)>=0))return;cd.documentationEntries.push({year:(iso.slice(0,4))||String(new Date().getFullYear()),date:dd,actorGroup:'Betreute Person',actor:'',type:'Persönlicher Kontakt (§ 1863 BGB)',detail:art,freeDetail:[dd?('Datum: '+dd):'',String(x.note||'').trim()].filter(Boolean).join(' · '),contactType:art,note:'',source:'kontaktmonitor'});});try{window.__kmRefreshCache&&window.__kmRefreshCache();}catch(_e){}}
  if(F.remunerationDeadlines){ciUsed(e.remunerationDeadlines).forEach(function(x){var t=String(x.title||'').trim(),due=String(x.dueDate||'').slice(0,10),inst=(cd.care&&cd.care.courtName)||'Betreuungsgericht';if(!t)return;if(typeof window.__frFindFrist==='function'&&window.__frFindFrist({...x,title:t,category:'verguetung',institution:inst,dueDate:due}))return;try{window.__frAddFromInbox&&window.__frAddFromInbox({title:t,category:'verguetung',institution:inst,dueDate:due,derivedKey:x.derivedKey,derivedDueDate:x.derivedDueDate,interval:'quarterly',routing:'both',priority:'normal',remindDays:0,note:x.note||'Vergütungsabrechnung nach Ablauf von drei Monaten (§ 14 VBVG). Abrechnungszeitraum prüfen.'});}catch(_e){}});}
  if(F.startDeadlines){ciUsed(e.startDeadlines).forEach(function(x){var t=String(x.title||'').trim(),cat=x.category||'anfangsbericht',due=String(x.dueDate||'').slice(0,10),inst=(cd.care&&cd.care.courtName)||'Betreuungsgericht';if(!t)return;if(typeof window.__frFindFrist==='function'&&window.__frFindFrist({...x,title:t,category:cat,institution:inst,dueDate:due}))return;try{window.__frAddFromInbox&&window.__frAddFromInbox({title:t,category:cat,institution:inst,dueDate:due,derivedKey:x.derivedKey,derivedDueDate:x.derivedDueDate,interval:(x.interval||(window.__frDefaultInterval?window.__frDefaultInterval(cat):'')),routing:'both',priority:'normal',remindDays:30,note:x.note||'Gesetzliche Frist zum Betreuungsbeginn, beim Fallbeginn erzeugt. Gerichtliche Vorgaben prüfen.'});}catch(_e){}});}
  if(F.handkasse){
    cd.handkasse=Array.isArray(cd.handkasse)?cd.handkasse:[];
    for(const [ix,x] of ciUsed(e.handkasse).entries()){
      if(cd.handkasse.some(y=>y&&CI_MATCHERS.handkasse(x,y)))continue;
      const entry={id:'ci-hk-'+Date.now().toString(36)+'-'+ix,date:x.date||'',type:/einnahme/i.test(x.type||'')?'einnahme':'ausgabe',recipient:x.recipient||'',purpose:x.purpose||'',category:'',amount:Number(String(x.amount||'').replace(/\./g,'').replace(',','.'))||x.amount||'',interval:''};
      cd.handkasse.push(entry);
      if(typeof window.createAutoDokuEntry==='function'&&Number(entry.amount)>0)await window.createAutoDokuEntry({
        sourceModule:'cash',sourceId:entry.id,action:'booked',
        payload:{caseId:window.__activeServerCaseId||'',date:entry.date,type:entry.type,recipient:entry.recipient,purpose:entry.purpose,amount:Number(entry.amount)}
      });
    }
  }
  if(F.assetManagement){cd.assetManagement=Array.isArray(cd.assetManagement)?cd.assetManagement:[];ciUsed(e.assetManagement).forEach(x=>{const ex=cd.assetManagement.find(y=>y&&CI_MATCHERS.assetManagement(x,y));if(ex){if(x.method)ex.method=x.method;}else cd.assetManagement.push({type:x.type||'',amount:x.amount||'',method:x.method||''});});}
  // documentsToCreate wird NICHT in die Falldaten geschrieben, sondern speist den Dokument-Plan
  // (S.docPlan) fuer den Schritt "Dokumente erstellen" (Editor -> Export -> Versand je Dokument).
  if(F.documentsToCreate){S.docPlan=S.docPlan||[];ciUsed(e.documentsToCreate).forEach((d,ix)=>{if(!S.docPlan.some(x=>x&&x.title===(d.title||'')))S.docPlan.push({id:'ci-doc-'+Date.now().toString(36)+'-'+ix,docType:String(d.docType||'').trim()||'Freidokument',title:d.title||'Dokument',reason:d.reason||'',aiSubject:String(d.subject||'').trim(),aiBody:String(d.body||'').trim(),recipient:(Array.isArray(d.recipients)&&d.recipients.length)?d.recipients.join(', '):(d.recipient||''),recipients:(Array.isArray(d.recipients)&&d.recipients.length)?d.recipients.slice():(d.recipient?[String(d.recipient)]:[]),phase:'offen',done:{editor:false,export:false,send:false}});});}
  if(typeof deriveCaseData==='function')try{deriveCaseData()}catch(_e){}
  if(typeof saveState==='function')try{saveState()}catch(_e){}
  try{window.__syncInitialHealthFieldsV254?.({render:false})}catch(_e){}
  // Fristen über die bestehende Schnittstelle (legt auch Kalender/Aufgabe an)
  if(F.fristen){ciUsed(e.fristen).forEach(f=>{try{
    const toCal=f.toCal!==false,toTask=f.toTask!==false;
    const routing=(toCal&&toTask)?'both':(toCal?'calendar':(toTask?'todo':'none'));
    const payload={category:f.category||'sonstige',title:f.title||f.category||'Frist',institution:f.institution||'',baseDate:f.baseDate||'',dueDate:f.dueDate||'',interval:f.interval||'',note:f.note||'',routing};
    const exFr=(typeof window.__frFindFrist==='function')?window.__frFindFrist({title:payload.title,category:payload.category,institution:payload.institution,dueDate:payload.dueDate}):null;
    if(exFr&&String(exFr.dueDate||'')===String(payload.dueDate||''))return; // gleiche Frist existiert schon – keine Dublette
    if(typeof window.__frAddFromInbox==='function')window.__frAddFromInbox(payload);
    else if(typeof window.__frImportFrist==='function')window.__frImportFrist({type:'sonstige',title:payload.title,institution:payload.institution,baseDate:payload.baseDate,dueDate:payload.dueDate,note:payload.note});
  }catch(_e){}});}
  // Genehmigungen über die bestehende Schnittstelle
  if(F.approvals&&typeof window.__apImportFromInbox==='function'){const apl=()=> (state.caseData&&Array.isArray(state.caseData.approvals))?state.caseData.approvals:[];ciUsed(e.approvals).forEach(a=>{try{if(apl().some(x=>x&&CI_MATCHERS.approvals(a,x)))return;window.__apImportFromInbox({art:a.art||'',vorgang:a.vorgang||'',reason:a.note||''});}catch(_e){}});}
  // Termine + Aufgaben
  if(F.appointments||F.tasks||F.followUps){
    let exCal={events:[],todos:[]};
    try{exCal=await ciExistingCalItems();}catch(_e){}
    if(F.appointments)for(const a of ciUsed(e.appointments)){
      if(!/^\d{4}-\d{2}-\d{2}$/.test(a.date||''))continue;
      if(exCal.events.some(x=>x&&CI_MATCHERS.appointments(a,{title:x.title,date:String(x.startAt||'').slice(0,10)})))continue; // existiert schon
      await ciPushCal(a);exCal.events.push({title:a.title||'Termin',startAt:(a.date||'')+'T00:00'});
    }
    if(F.tasks)for(const t of ciUsed(e.tasks)){
      if(exCal.todos.some(x=>x&&CI_MATCHERS.tasks(t,{title:x.title,dueDate:String(x.dueAt||'').slice(0,10)})))continue; // existiert schon
      await ciPushTodo(t);exCal.todos.push({title:t.title||'Aufgabe',dueAt:(t.dueDate||'')+'T00:00'});
    }
    if(F.followUps)for(const w of ciUsed(e.followUps)){
      const sourceId=String(w.id||[w.title,w.dueDate].filter(Boolean).join('@')||'fallbeginn');
      const wt={...w,title:'Wiedervorlage: '+String(w.title||'').replace(/^Wiedervorlage:\s*/i,''),note:[w.note,w.reason].filter(Boolean).join('\n'),itemType:'followup',followupKind:'followup',linkedActionKind:'followup',source:'Fallbeginn',sourceType:'intake',sourceId,sourceModule:'case-intake',sourceRef:'intake:'+sourceId};
      if(exCal.todos.some(x=>x&&CI_MATCHERS.tasks({title:wt.title,dueDate:wt.dueDate},{title:x.title,dueDate:String(x.dueAt||'').slice(0,10)})))continue;
      await ciPushTodo(wt);exCal.todos.push({title:wt.title,dueAt:(wt.dueDate||'')+'T00:00'});
    }
  }
  if(F.goalDecisionChanges){
    const bridge=window.__goalDecisionPlanningBridge;
    if(!bridge||typeof bridge.applyChange!=='function')throw new Error('Das Modul Bedarfe & Wille ist nicht verfügbar.');
    for(const change of ciUsed(e.goalDecisionChanges))await Promise.resolve(bridge.applyChange(cd,change));
  }
}
function ciOnline (){return !!(window.__runtimeCapabilities?window.__runtimeCapabilities().hasServer:window.__appMode==='online');}
function ciKnownCaseId(){
  if(S._caseActionCaseId)return String(S._caseActionCaseId);
  if(S.targetMode==='existing'&&S.targetCaseId)return String(S.targetCaseId);
  if(S._deferCaseActions)return '';
  return String(window.__activeServerCaseId||'');
}
function ciQueueCaseAction(kind,data){
  S._deferredCaseActions=Array.isArray(S._deferredCaseActions)?S._deferredCaseActions:[];
  S._deferredCaseActions.push({kind,data:{...(data||{})}});
}
async function ciFlushDeferredCaseActions(caseId){
  const list=Array.isArray(S._deferredCaseActions)?S._deferredCaseActions.slice():[];
  S._deferredCaseActions=[];S._deferCaseActions=false;S._caseActionCaseId=String(caseId||'');
  try{
    for(const action of list){
      if(action.kind==='event')await ciPushCal(action.data);
      else if(action.kind==='todo')await ciPushTodo(action.data);
    }
  }finally{S._caseActionCaseId='';}
}
async function ciPushCal(a){
  if(S._deferCaseActions){ciQueueCaseAction('event',a);return;}
  const tgt=ciResolveCalTarget('event',a.account,a.calList),tm=/^\d{2}:\d{2}$/.test(a.time||'')?a.time:'09:00',et=/^\d{2}:\d{2}$/.test(a.endTime||'')?a.endTime:ciAddMin(tm,30);
  const payload={title:a.title||'Termin',description:a.note||'',location:a.location||'',onlineUrl:'',color:'',startAt:a.date+'T'+tm,endAt:a.date+'T'+et,allDay:!!a.allDay,recurrenceRule:ciRecurRule(a.recurrence),connectionId:tgt.connectionId||'',calendarRef:tgt.calendarRef||'',caseId:ciKnownCaseId(),caseLabel:(window.caseLabelOf?window.caseLabelOf(state):'')};
  try{
    let id='';
    if(!ciOnline()){const k=window.CAL_STORAGE_KEY||'betreuungsbuero.calendarEvents.v1',l=JSON.parse(localStorage.getItem(k)||'[]'),item={id:'ci'+Math.random().toString(36).slice(2,9),...payload};id=item.id;l.push(item);localStorage.setItem(k,JSON.stringify(l));}
    else{const r=await fetch('/api/calendar/events',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}),d=await r.json().catch(()=>({}));id=d.event&&d.event.id||'';}
    if(id&&typeof window.createAutoDokuEntry==='function')await window.createAutoDokuEntry({sourceModule:'calendar',sourceId:id,action:'created',payload:{caseId:payload.caseId||'',caseLabel:payload.caseLabel,date:a.date,title:payload.title,description:payload.description,location:payload.location,startAt:payload.startAt,endAt:payload.endAt}});
  }catch(_e){}
}
async function ciPushTodo(t){
  if(S._deferCaseActions){ciQueueCaseAction('todo',t);return;}
  const tgt=ciResolveCalTarget('task',t.account,t.taskList),itemType=todoItemType(t),canonicalKind=itemType==='followup'?'followup':itemType==='deadline'?'deadline':'',payload={title:t.title||'Aufgabe',description:t.note||'',dueAt:/^\d{4}-\d{2}-\d{2}$/.test(t.dueDate||'')?t.dueDate:'',startAt:'',priority:ciPrio(t.priority),recurrenceRule:ciRecurRule(t.recurrence),connectionId:tgt.connectionId||'',calendarRef:tgt.calendarRef||'',caseId:ciKnownCaseId(),caseLabel:(window.caseLabelOf?window.caseLabelOf(state):''),itemType,...(canonicalKind?{followupKind:canonicalKind,linkedActionKind:canonicalKind}:{}),...(t.sourceType?{source:t.source||'',sourceType:t.sourceType,sourceId:t.sourceId||'',sourceModule:t.sourceModule||'',sourceRef:t.sourceRef||''}:{})};
  try{
    let id='';
    if(!ciOnline()){const k=window.TODO_STORAGE_KEY||'betreuungsbuero.todos.v1',l=JSON.parse(localStorage.getItem(k)||'[]'),item={id:'ci'+Math.random().toString(36).slice(2,9),...payload,done:false};id=item.id;l.push(item);localStorage.setItem(k,JSON.stringify(l));}
    else{const r=await fetch('/api/todos',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}),d=await r.json().catch(()=>({}));id=d.todo&&d.todo.id||'';}
    if(id&&typeof window.createAutoDokuEntry==='function')await window.createAutoDokuEntry({sourceModule:'task',sourceId:id,action:'created',payload:{caseId:payload.caseId||'',caseLabel:payload.caseLabel,date:payload.dueAt,title:payload.title,description:payload.description,dueDate:payload.dueAt}});
  }catch(_e){}
}

// ---------- Schritt 6: Ordnerstruktur (Ordnergenerator eingebettet, 2026-07-18) ----------
// Nutzt den bestehenden Ordnergenerator (Baum, Editieren, KI-Vorschläge, Leer-ZIP) über die
// __og*-Exporte; Plan lebt in S.folderPlan (Zwischenstand-fähig), Baseline aus dem EXTRAKT.
function ciOgCaseLike(){
  const e=S.extract||{};
  return {
    _nameHint:[S.base.lastName,S.base.firstName].filter(Boolean).join(', ')||'Fall',
    _azHint:S.base.fileNumber||'',
    contacts:ciUsed(e.contacts).map(c=>({role:c.role||'',institution:c.institution||''})),
    banks:ciUsed(e.banks).map(b=>({institution:b.institution||'',bankName:b.institution||''})),
    insurances:ciUsed(e.insurances).map(x=>({institution:x.institution||'',type:x.type||''})),
    benefits:ciUsed(e.benefits).map(b=>({provider:b.provider||'',basis:b.type||''})),
    accommodation:{type:(e.accommodation&&e.accommodation.type)||''},
    care:{taskAreaDetails:ciUsed((e.care&&e.care.taskAreaDetails)||[])}
  };
}
// Segment-Vergleich: führende Nummerierung ("05 - ") und Groß-/Kleinschreibung ignorieren.
function ciOgSegKey(x){return String(x||'').replace(/^\d+\s*-\s*/,'').trim().toLowerCase();}
function ciOgMergePath(plan,path){
  const segs=String(path||'').split('/').map(x=>x.trim()).filter(Boolean).slice(0,4);
  if(!segs.length)return;
  let node=plan;
  segs.forEach(seg=>{
    let child=(node.children||[]).find(c=>ciOgSegKey(c.name)===ciOgSegKey(seg));
    if(!child){
      child=(typeof window.__ogMakeNode==='function')?window.__ogMakeNode(seg,'ai'):{id:'ciog'+Math.random().toString(36).slice(2,9),name:seg,children:[],origin:'ai',sourceRef:null};
      node.children.push(child);
    }
    node=child;
  });
}
function ciEnsureFolderPlan(){
  const e=S.extract||(S.extract=normalizeExtract({}));
  e._flags=e._flags||{};
  if(!S.folderPlan||!Array.isArray(S.folderPlan.children)){
    S.folderPlan=(typeof window.__ogBaselineFrom==='function')?window.__ogBaselineFrom(ciOgCaseLike()):{id:'root',name:'',children:[],origin:'template',sourceRef:null};
  }
  if(!e._flags.ogAiMerged){
    (Array.isArray(e.folderStructure)?e.folderStructure:[]).forEach(p=>{try{ciOgMergePath(S.folderPlan,p);}catch(_e){}});
    e._flags.ogAiMerged=true;
  }
  return S.folderPlan;
}
function ciFolderPathList(){
  try{return (typeof window.__ogAllPathsOf==='function')?window.__ogAllPathsOf(ciEnsureFolderPlan()):[];}catch(_e){return [];}
}
// Lokale Ordner-Erkennung ohne KI-Angabe: 1) Institutions-Ordner, dessen Name im Absender/
// Kurztext/Dateinamen vorkommt (die datengetriebenen Ordner heißen wie die Institutionen),
// 2) Stichwort-Regeln je Hauptkategorie. So landet ohne folder-Angabe nicht alles in Kerndokumenten.
function ciFolderGuess(hay,paths){
  const h=' '+String(hay||'').normalize('NFC').toLowerCase()
    .replace(/ß/g,'ss').replace(/ä/g,'ae').replace(/ö/g,'oe').replace(/ü/g,'ue')
    .normalize('NFD').replace(/\p{M}/gu,'').replace(/\s+/g,' ')+' ';
  if(!h.trim())return '';
  let best='',bestLen=0;
  paths.forEach(p=>{
    const seg=ciOgSegKey(p.split('/').pop());
    if(seg.length>=5&&h.includes(seg)&&seg.length>bestLen){best=p;bestLen=seg.length;}
  });
  if(best)return best;
  const CATS=[
    [/\b(abschluss|herausgabe|uebergabe|nachfolgebetreuung|betreuungsende|erben?)\b/,'12'],
    [/\b(vermoegensverzeichnis|jahresbericht|schlussbericht|rechnungslegung|verguetung|abrechnungszeitraum)\b/,'10'],
    [/\b(falldokumentation|dokumentationseintrag|hausbesuch|schriftverkehr|dokumentenausgang|telefonvermerk|kontaktvermerk)\b/,'11'],
    [/(leistungstraeg|sozialleist|rent|grundsicher|wohngeld|kass|jobcenter|sozialamt|arbeitsagentur|beihilfe)/,'05'],
    [/\b(betreuungsbeschluss|beschluss|bestallung|betreuerausweis|vorsorgevollmacht|patientenverfuegung)\b/,'02'],
    [/\b(stammdaten|personalausweis|reisepass|geburtsurkunde|heiratsurkunde|sterbeurkunde|urkunde)\b/,'01'],
    [/\b(gesundheit|arzt|aerzt|klinik|pflege|pflegegrad|medikation|medikament|rezept|therapie|befund|gutachten|impfung)\b/,'04'],
    [/\b(bank|konto|iban|depot|sparkasse|volksbank|raiffeisen|schulden|glaeubiger|inkasso|mahnung|saldo|handkasse|beleg|zahlung|vermoegen)\b/,'05'],
    [/\b(versicherung|versicherer|police|haftpflicht|hausrat|rechtsschutz)\b/,'06'],
    [/\b(arbeit|arbeitgeber|werkstatt|wfbm|lohn|gehalt|tagesfoerderung|beschaeftigung)\b/,'07'],
    [/\b(miete|wohnung|wohnheim|unterkunft|aufenthalt|nebenkosten|vermieter|strom|energie|heizung)\b/,'08'],
    [/\b(gericht|justiz|urteil|behoerde|kreisverwaltung|finanzamt|landesamt|bundesamt|aktenzeichen)\b/,'03'],
    [/\b(persoenlich|familie|freizeit|biografie|bedarf|wille|wunsch|angehoerige)\b/,'09']
  ];
  for(const [re,nr] of CATS){
    if(re.test(h)){
      const top=paths.find(p=>!p.includes('/')&&new RegExp('^'+nr+'\\b').test(p));
      if(top)return top;
    }
  }
  return paths.find(p=>!p.includes('/')&&/^00\b/.test(p))||'';
}
function ciFolderResolve(want,paths,hay){
  const w=String(want||'').trim();
  if(w){
    const wk=w.split('/').map(ciOgSegKey).join('/');
    const hit=paths.find(p=>p.split('/').map(ciOgSegKey).join('/')===wk);
    if(hit)return hit;
    const tail=ciOgSegKey(w.split('/').pop());
    const hit2=paths.find(p=>ciOgSegKey(p.split('/').pop())===tail);
    if(hit2)return hit2;
  }
  const g=ciFolderGuess(hay,paths);
  if(g)return g;
  return paths.find(p=>/kerndokumente/i.test(p))||paths[0]||'';
}
function renderFolders(){
  ciEnsureFolderPlan();
  frame(`<div class="ci-card"><h2>6 · Ordnerstruktur des Falls</h2><p class="desc">Vorschlag aus der Standard-Taxonomie, den erkannten Falldaten und den KI-Vorschlägen der Analyse – frei bearbeitbar (umbenennen, verschieben, löschen, ergänzen; weitere KI-Vorschläge über den Knopf im Baum). Schritt 7 nutzt diese Struktur für das Ablage-ZIP.</p>
    <div id="ciOgHost"></div>
    <div class="ci-foot"><button class="ci-btn ghost" onclick="window.__ciBack(4)">← Zurück</button><div class="spacer"></div>
      <button class="ci-btn ghost" onclick="window.__ogDownloadZip()">Ordnerstruktur als ZIP (leer)</button>
      <button class="ci-btn" onclick="window.__ciFoldersNext()">Weiter: Dokumente sichern →</button>
    </div></div>`);
  try{
    const h=document.getElementById('ciOgHost');
    if(h&&typeof window.__ogUsePlan==='function')window.__ogUsePlan(S.folderPlan,h,ciOgCaseLike());
  }catch(_e){}
}
window.__ciFoldersNext=function(){ciSaveDraft();S.step=6;renderStep();};

// ---------- Schritt 7: Dokumente sichern (umbenannt als ZIP) ----------
function renderDocs(){
  const keep=(S.extract&&S.extract.documentsToKeep)||[];
  // Map Vorschläge auf tatsächliche Dateien (per Name)
  const byName={};S.files.forEach(f=>byName[f.name]=f);
  const rows=S.files.map((f,i)=>{
    const sug=keep.find(k=>k.fileName&&(k.fileName===f.name||f.name.includes(k.fileName)))||{};
    // NACHNAME ZUERST (Aktenordnung, Nutzervorgabe – wie im Posteingang, siehe inboxPersonFromCaseLabel).
    // .trim()+die \s+-Normalisierung unten fangen fehlende Vor-/Nachnamen ab.
    // Ohne KI-Vorschlag: JJMMTT-Präfix des Originalnamens als Datum weiterverwenden (statt "heute")
    // und das Präfix nicht doppelt in die Kurzbeschreibung übernehmen.
    const origDate=(f.name.match(/^(\d{6})[ _.-]/)||[])[1]||'';
    const datePart=sug.date?yymmdd(sug.date):(origDate||yymmdd(sug.date));
    const baseDesc=f.name.replace(/\.[a-z0-9]+$/i,'').replace(/^\d{6}[ _.-]*/,'');
    const nm=datePart+' '+sanitize((S.base.lastName+' '+S.base.firstName).trim())+' '+sanitize(sug.sender||'')+' '+sanitize(sug.shortDesc||baseDesc||f.name.replace(/\.[a-z0-9]+$/i,''));
    const ext=(f.name.match(/\.[a-z0-9]+$/i)||[''])[0];
    // keep-Flag der KI (neu): fehlt es (ältere Ergebnisse), zählt wie bisher "im Vorschlag = wichtig".
    return {i,orig:f.name,keep:sug.fileName?(sug.keep!==false):false,newName:(nm.trim()+ext).replace(/\s+/g,' '),ext,folder:String(sug.folder||'').trim(),_hay:[sug.sender||'',sug.shortDesc||'',f.name].join(' ')};
  });
  const ogPaths=ciFolderPathList();
  rows.forEach(r=>{r.folder=ciFolderResolve(r.folder,ogPaths,r._hay);});
  const folderOpts=sel=>ogPaths.map(p=>`<option value="${att(p)}" ${p===sel?'selected':''}>${esc(p)}</option>`).join('');
  S._docRows=rows;
  frame(`<div class="ci-card"><h2>7 · Wichtigste Dokumente sichern</h2><p class="desc">Wählen Sie die aufzubewahrenden Dokumente. Sie werden umbenannt (JJMMTT Nachname Vorname Absender Kurzbeschreibung) und als ZIP zum Download bereitgestellt.</p>
    <div style="display:flex;gap:8px;justify-content:flex-start;margin-bottom:8px"><button type="button" class="ci-btn ghost" style="padding:5px 12px;font-size:12.5px" onclick="window.__ciDocsAll(true)">Alle auswählen</button><button type="button" class="ci-btn ghost" style="padding:5px 12px;font-size:12.5px" onclick="window.__ciDocsAll(false)">Alle abwählen</button></div>
    <div style="border:1px solid #e5ecf3;border-radius:8px;max-height:340px;overflow:auto">${rows.map(r=>`<div class="ci-doc"><input type="checkbox" ${r.keep?'checked':''} onchange="window.__ciDocKeep(${r.i},this.checked)"><span style="width:34%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#8794a1" title="${att(r.orig)}">${esc(r.orig)}</span><input type="text" value="${att(r.newName)}" onchange="window.__ciDocName(${r.i},this.value)"><select class="ci-doc-folder" title="Ablage-Ordner für das Struktur-ZIP" onchange="window.__ciDocFolder(${r.i},this.value)">${folderOpts(r.folder)}</select><label title="Diese Datei ist die Bestellungsurkunde (früher: Betreuerausweis) – sie wird bei der Übernahme als Erstdokument im Posteingang abgelegt und zugleich als Betreuerausweis in den Stammdaten hinterlegt." style="display:flex;align-items:center;gap:4px;font-size:11.5px;white-space:nowrap"><input type="radio" name="ciUrk" ${S.urkIndex===r.i?'checked':''} onclick="window.__ciMarkUrkunde(${r.i})">Bestellungsurkunde (Betreuerausweis)</label></div>`).join('')||'<div style="padding:12px;color:#8794a1">Keine Dateien.</div>'}</div>
    <div class="ci-status" id="ciFinishStat" style="margin-top:10px"></div>
    <div class="ci-foot"><button class="ci-btn ghost" onclick="window.__ciBack(5)">← Zurück</button><div class="spacer"></div>
      <button class="ci-btn ghost" onclick="window.__ciZip()">Dokumente als ZIP</button>
      <button class="ci-btn ghost" onclick="window.__ciZipStructured()" title="Ausgewählte Dokumente einsortiert in die Ordnerstruktur aus Schritt 6, inklusive aller (leeren) Ordner">ZIP in Ordnerstruktur</button>
      <button class="ci-btn ghost" onclick="window.__ciDocsInSpeicher()" title="Ausgewählte Dokumente (umbenannt) in den Server-Dokumentenspeicher hochladen - der Ablage-Ordner je Datei wird unter dem gewählten Zielordner angelegt">In Dokumentenspeicher</button>
      ${window.__appMode==='online'?(S.targetMode==='existing'&&S.targetCaseId?'<button class="ci-btn" onclick="window.__ciApplyToExisting()">In den gewählten Fall übernehmen →</button><button class="ci-btn ghost" onclick="window.__ciCreateServerCase()">Stattdessen neuen Fall anlegen</button>':'<button class="ci-btn" onclick="window.__ciCreateServerCase()">Neuen Fall anlegen &amp; öffnen →</button><button class="ci-btn ghost" onclick="window.__ciApplyToCurrent()">In Arbeitsbereich übernehmen</button>'):'<button class="ci-btn" onclick="window.__ciApplyToCurrent()">Fall übernehmen &amp; öffnen →</button>'}
    </div>
  </div>`);
}
window.__ciDocKeep=function(i,v){const r=(S._docRows||[]).find(x=>x.i===i);if(r)r.keep=v;};
window.__ciDocsAll=function(v){(S._docRows||[]).forEach(r=>{r.keep=!!v;});document.querySelectorAll('.ci-doc input[type="checkbox"]').forEach(cb=>{cb.checked=!!v;});};
window.__ciMarkUrkunde=function(i){S.urkIndex=(S.urkIndex===i?null:i);};
window.__ciDocName=function(i,v){const r=(S._docRows||[]).find(x=>x.i===i);if(r)r.newName=v;};
window.__ciZip=async function(){
  const rows=(S._docRows||[]).filter(r=>r.keep);
  if(!rows.length){toast('Keine Dokumente ausgewählt.');return;}
  try{
    const entries=[];const used={};
    for(const r of rows){const f=S.files[r.i];if(!f)continue;let name=r.newName||f.name;if(used[name]){used[name]++;name=name.replace(/(\.[a-z0-9]+)?$/i,' ('+used[name]+')$1');}else used[name]=1;const buf=new Uint8Array(await f.arrayBuffer());entries.push({name,data:buf});}
    const bytes=(window.phase4ZipStore||phase4ZipStore)(entries);
    downloadBlob(bytes,ciExportName('Fallakte')+'.zip','application/zip');
    toast(rows.length+' Dokument(e) als ZIP gesichert.');
  }catch(e){console.error(e);toast('ZIP-Erstellung fehlgeschlagen.');}
};
window.__ciDocFolder=function(i,v){const r=(S._docRows||[]).find(x=>x.i===i);if(r)r.folder=v;};
window.__ciDocsInSpeicher=async function(){
  /* D28b: Uebernahme in den Server-Dokumentenspeicher (Picker aus dok-ablage-v1) */
  const rows=(S._docRows||[]).filter(r=>r.keep);
  if(!rows.length){toast('Keine Dokumente ausgewählt.');return;}
  const abl=window.__dokExportAblage;
  if(!abl){toast('Der Dokumentenspeicher-Baustein ist nicht geladen.');return;}
  const ziel=await abl.picker(rows.length+' Dokument(e) in den Dokumentenspeicher übernehmen');
  if(!ziel)return;
  const stat=document.getElementById('ciFinishStat');
  const T=m=>{if(stat)stat.textContent=m;};
  try{
    let basis='';
    if(ziel.folderId){
      const liste=await abl.ordnerListe(ziel.area,ziel.caseId);
      const tr=(liste||[]).find(o=>o.id===ziel.folderId);
      if(tr&&tr.pfad&&tr.pfad!=='(Hauptordner)')basis=tr.pfad.split(' / ').join('/');
    }
    const fidCache={};let n=0;
    for(const r of rows){
      const f=S.files[r.i];if(!f)continue;
      T('Lade hoch: '+(r.newName||f.name)+' …');
      const pfad=[basis,String(r.folder||'').trim()].filter(Boolean).join('/');
      let fid=ziel.folderId||'';
      if(pfad){if(!(pfad in fidCache))fidCache[pfad]=await abl.ordnerSicherstellen(ziel.area,ziel.caseId,pfad);fid=fidCache[pfad];}
      /* 2026-07-27: bevorzugt der Strom-Upload - dieser Schritt schiebt regelmaessig DUTZENDE
         Dateien am Stueck hoch (der abgeschlossene Bestandslauf hatte 60), und jede einzelne
         lief bisher zusaetzlich durch eine Base64-Zeichenkette im Browser-Speicher. */
      if(abl.hochladenDatei)await abl.hochladenDatei(ziel.area,ziel.caseId,fid,r.newName||f.name,f);
      else{
        const b64=await new Promise((rs,rj)=>{const fr=new FileReader();fr.onload=()=>rs(String(fr.result).split(',')[1]||'');fr.onerror=rj;fr.readAsDataURL(f);});
        await abl.hochladen(ziel.area,ziel.caseId,fid,r.newName||f.name,f.type||'application/octet-stream',b64);
      }
      n++;
    }
    T(n+' Dokument(e) im Dokumentenspeicher abgelegt.');
    toast(n+' Dokument(e) im Dokumentenspeicher abgelegt.');
  }catch(e){console.error(e);T('');toast('Ablage fehlgeschlagen: '+((e&&e.message)||String(e)));}
};
window.__ciZipStructured=async function(){
  const rows=(S._docRows||[]).filter(r=>r.keep);
  if(!rows.length){toast('Keine Dokumente ausgewählt.');return;}
  const plan=ciEnsureFolderPlan();
  const san=(typeof window.__ogSanitizeSeg==='function')?window.__ogSanitizeSeg:(x=>String(x||'').replace(/[\\/:*?"<>|]+/g,'-').trim()||'Ordner');
  try{
    const entries=[];const used={};const usedFolders=new Set();
    for(const r of rows){
      const f=S.files[r.i];if(!f)continue;
      let name=r.newName||f.name;
      if(used[name]){used[name]++;name=name.replace(/(\.[a-z0-9]+)?$/i,' ('+used[name]+')$1');}else used[name]=1;
      const folder=String(r.folder||'').split('/').map(san).filter(Boolean).join('/');
      if(folder)usedFolders.add(folder);
      entries.push({name:(folder?folder+'/':'')+name,data:new Uint8Array(await f.arrayBuffer())});
    }
    // Stammdaten- + Adressverzeichnis-Excel GENERIERT unter „01 - Stammdaten" (Nutzerwunsch 2026-07-18).
    // Quelle ist der GEÖFFNETE Fall - nach „In den gewählten Fall übernehmen" also der Zielfall
    // inklusive aller übernommenen Daten/Kontakte. Nur online (lokal würde reflowAll ein echtes,
    // eingelesenes Adressarchiv umsortieren) und nur, wenn der offene Fall zur Intake-Person passt.
    try{
      const p2=(state&&state.caseData&&state.caseData.person)||{};
      const sameCase=!!ciNormV(S.base.lastName)&&ciNormV(p2.lastName)===ciNormV(S.base.lastName)&&ciNormV(p2.firstName)===ciNormV(S.base.firstName);
      if(ciOnline()&&sameCase&&typeof window.captureDownloadDuring==='function'&&typeof window.addressbookDownloadUpdated==='function'){
        const origPicker=window.showSaveFilePicker;
        let abBytes=null,mBytes=null;
        try{
          window.showSaveFilePicker=undefined; // Download-Abgriff erzwingen (wie Einzelfall-Sicherung)
          // Stammdaten-Excel: Hash-Sperren löschen, damit der Injektor sicher ALLE Blätter schreibt
          // (phase4DownloadUpdatedWorkbook schreibt sonst nur bei erkannter Änderung – Muster der Einzelfall-Sicherung).
          try{
            const storageKey=typeof STORAGE_KEY==='string'?STORAGE_KEY:'betreuungsbuero_dokumentenassistent_v02';
            localStorage.removeItem(storageKey+':last-stammdaten-excel-hash');
            localStorage.removeItem(storageKey+':last-doku-excel-hash');
          }catch(_e){}
          try{if(typeof phase4DownloadUpdatedWorkbook==='function')mBytes=await window.captureDownloadDuring(()=>phase4DownloadUpdatedWorkbook());}catch(_e){}
          if(typeof window.addressbookReflowAllForBlankTemplate==='function')window.addressbookReflowAllForBlankTemplate();
          abBytes=await window.captureDownloadDuring(()=>window.addressbookDownloadUpdated());
        }finally{window.showSaveFilePicker=origPicker;}
        const allP=(typeof window.__ogAllPathsOf==='function')?window.__ogAllPathsOf(plan):[];
        const topStamm=allP.find(x=>!x.includes('/')&&/^01\b/.test(x))||'01 - Stammdaten';
        if(mBytes&&mBytes.length){entries.push({name:topStamm+'/'+ciExportName('Stammdaten')+'.xlsx',data:(mBytes instanceof Uint8Array)?mBytes:new Uint8Array(mBytes)});usedFolders.add(topStamm);}
        if(abBytes&&abBytes.length){entries.push({name:topStamm+'/'+ciExportName('Adressverzeichnis')+'.xlsx',data:(abBytes instanceof Uint8Array)?abBytes:new Uint8Array(abBytes)});usedFolders.add(topStamm);}
        try{const fotoB=(typeof window.__caseFotoBytes==='function')?window.__caseFotoBytes():null;if(fotoB){entries.push({name:topStamm+'/'+ciExportName('Passfoto')+'.jpg',data:fotoB});usedFolders.add(topStamm);}}catch(_e){}
      }else if(!sameCase){
        try{toast('Hinweis: Stammdaten- und Adressverzeichnis-Excel werden mit eingepackt, sobald der Zielfall geöffnet ist (nach „In den gewählten Fall übernehmen" das ZIP erneut ziehen).');}catch(_e){}
      }
    }catch(_e){}
    // Struktur vollständig mitliefern: Platzhalter für alle Blattordner ohne eigene Datei
    const leafs=(typeof window.__ogLeafPathsOf==='function')?window.__ogLeafPathsOf(plan):[];
    const enc=new TextEncoder();
    const ph='Dieser Ordner wurde automatisch vom Ordnergenerator angelegt. Diese Datei kann gelöscht werden, sobald der Ordner Dokumente enthält.';
    leafs.forEach(p=>{
      const belegt=[...usedFolders].some(f2=>f2===p||f2.startsWith(p+'/'));
      if(!belegt)entries.push({name:p+'/_Platzhalter.txt',data:enc.encode(ph)});
    });
    const bytes=(window.phase4ZipStore||phase4ZipStore)(entries);
    downloadBlob(bytes,ciExportName('Fallakte (Ordnerstruktur)')+'.zip','application/zip');
    toast(rows.length+' Dokument(e) in der Ordnerstruktur als ZIP gesichert.');
  }catch(e){console.error(e);toast('ZIP-Erstellung fehlgeschlagen.');}
};
// ===== Schritt 7: Dokumente erstellen & versenden (Nutzerwunsch 2026-07-17) =====
// Je geplantem Dokument ein mehrfach klickbarer Zyklus: Editor (vorbefuellt) -> Export -> Versand.
// Editor/Export oeffnen die BESTEHENDEN Module (Freidokument + Standard-Exportdialog); das
// Wizard-Overlay wird dabei ausgeblendet und ueber einen schwebenden Knopf wieder geoeffnet.
// Standard-Fristen zum Fallbeginn (Nutzerwunsch 2026-07-18): Vermögensverzeichnis ~6 Wochen,
// Anfangsbericht ~3 Monate nach Betreuungsbeginn - über die Fristen-Schnittstelle (legt auch
// Kalender/Aufgabe an), mit Titel-Dublettenschutz (mehrfaches Übernehmen erzeugt nichts doppelt).
function ciParseDate(v){
  const t=String(v||'').trim();
  let m=t.match(/^(\d{4})-(\d{2})-(\d{2})/);if(m)return new Date(Number(m[1]),Number(m[2])-1,Number(m[3]));
  m=t.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})/);if(m)return new Date(Number(m[3]),Number(m[2])-1,Number(m[1]));
  return null;
}
function ciIso(d){const p=n=>String(n).padStart(2,'0');return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate());}
/* Standard-Fristen zum Fallbeginn erscheinen seit 2026-07-18 bereits in Schritt 5 als normale,
   editier-/löschbare Fristen-Zeilen (inkl. Kalender/Aufgabe-Routing-Icons) statt erst still beim
   Übernehmen. _flags.stdFristen verhindert erneutes Einfügen (auch nach Zwischenstand-Restore,
   normalizeExtract trägt _flags durch) – gelöschte Vorschläge bleiben also gelöscht. */
function ciSeedStandardFristen(){
  const e=S.extract;if(!e)return;
  e._flags=e._flags||{};
  if(e._flags.stdFristen)return;
  e.fristen=Array.isArray(e.fristen)?e.fristen:[];
  const basis=ciParseDate(S.base.startDate)||new Date();
  const mk=(title,plusTage,note)=>{
    const t14=title.toLowerCase().slice(0,14);
    if(e.fristen.some(f=>f&&String(f.title||'').toLowerCase().includes(t14)))return;
    try{const exF=(S._exist&&S._exist.cd&&Array.isArray(S._exist.cd.fristen))?S._exist.cd.fristen:[];if(exF.some(f=>f&&String(f.title||'').toLowerCase().includes(t14)))return;}catch(_e){}
    const due=new Date(basis.getTime());due.setDate(due.getDate()+plusTage);
    e.fristen.push({title,category:'sonstige',institution:S.base.courtName||'Betreuungsgericht',baseDate:ciIso(basis),dueDate:ciIso(due),note});
  };
  mk('Vermögensverzeichnis einreichen',42,'Standard-Frist zum Fallbeginn: Anfangsvermögen zum Stichtag Betreuungsbeginn (Vorschlag – bei Bedarf anpassen oder löschen).');
  mk('Anfangsbericht an das Betreuungsgericht',90,'Standard-Frist zum Fallbeginn: § 863 FamFG, ca. 3 Monate nach Bestellung (Vorschlag – bei Bedarf anpassen oder löschen).');
  e._flags.stdFristen=true;
}
/* Standard-Schreiben erscheinen seit 2026-07-18 als NORMALE Zeile im Schritt-5-Modul
   „Zu erstellende Dokumente" (editier-/abwähl-/löschbar) statt still erst im Dokumentenplan.
   _flags.stdDocs = Re-Seed-Sperre (übersteht Zwischenstand-Restore); hat die KI bereits ein
   Nachsende-Schreiben vorgeschlagen (inkl. Brieftext), wird NICHT zusätzlich geseedet. */
function ciSeedStandardDocs(){
  const e=S.extract;if(!e)return;
  e._flags=e._flags||{};
  if(e._flags.stdDocs)return;
  e.documentsToCreate=Array.isArray(e.documentsToCreate)?e.documentsToCreate:[];
  const hat=re=>e.documentsToCreate.some(d=>d&&re.test(String(d.title||'')+' '+String(d.docType||'')));
  const cdd=(typeof state!=='undefined'&&state.caseData)||{};
  const nmRaw=((typeof fullName==='function'&&fullName())||[cdd.person&&cdd.person.firstName,cdd.person&&cdd.person.lastName].filter(Boolean).join(' ')||[S.base&&S.base.firstName,S.base&&S.base.lastName].filter(Boolean).join(' ')||'').trim();
  const az=(cdd.care&&cdd.care.fileNumber)||'';
  const gericht=(cdd.care&&cdd.care.courtName)||'Betreuungsgericht';
  const beginn=(S.base&&S.base.startDate)||(cdd.care&&cdd.care.startDate)||'';
  const nmB=nmRaw?esc(nmRaw):'die betreute Person';
  const subj=b=>b+(nmRaw?' – '+nmRaw:'')+(az?' – Az. '+az:'');
  // 1) Betreuungsanzeige (Freidokument)
  if(!hat(/betreuungsanzeige|anzeige der (rechtlichen )?betreuung/i)){
    e.documentsToCreate.push({docType:'',title:'Betreuungsanzeige',recipient:'',recipients:[],reason:'Bestehen der rechtlichen Betreuung anzeigen; Aufgabenkreis nennen, Bestellungsurkunde beifügen.',subject:subj('Anzeige der rechtlichen Betreuung'),body:'<p>Sehr geehrte Damen und Herren,</p><p>hiermit zeige ich an, dass ich durch Beschluss des Betreuungsgerichts zum rechtlichen Betreuer für '+nmB+' bestellt worden bin'+(beginn?' (Betreuungsbeginn: '+esc(beginn)+')':'')+'.</p><p>Eine Kopie der Bestellungsurkunde ist beigefügt. Ich bitte Sie, die Betreuung in Ihren Unterlagen zu vermerken und mich künftig als gesetzlichen Vertreter der betreuten Person zu führen. Schriftverkehr in deren Angelegenheiten richten Sie bitte an mein Büro.</p><p>Mit freundlichen Grüßen</p>'});
  }
  // 2) Anfangsbericht (Report-Modul „initial")
  if(!hat(/anfangsbericht/i)){
    e.documentsToCreate.push({docType:'Anfangsbericht',title:'Anfangsbericht an das Betreuungsgericht',recipient:gericht,recipients:[gericht],reason:'Anfangsbericht (§ 1863 BGB) über die persönlichen Verhältnisse – Modul „Anfangsbericht" ausfüllen.',subject:'',body:''});
  }
  // 3) Post-Nachsendeauftrag (Freidokument) – jetzt mit Standardtext
  if(!hat(/nachsende/i)){
    e.documentsToCreate.push({docType:'Post-Nachsendeauftrag',title:'Post-Nachsendeauftrag einrichten',recipient:'Deutsche Post AG',recipients:['Deutsche Post AG'],reason:'Nachsendung der Post der betreuten Person an das Betreuerbüro beantragen (Beginn: Betreuungsbeginn; bisherige Anschrift, neue Zustelladresse, Az beifügen).',subject:subj('Postnachsendeauftrag'),body:'<p>Sehr geehrte Damen und Herren,</p><p>als bestellter rechtlicher Betreuer von '+nmB+' beantrage ich die Nachsendung der an die betreute Person gerichteten Postsendungen an mein Betreuerbüro.</p><p>Bisherige Anschrift der betreuten Person: ____________________<br>Neue Zustelladresse (Betreuerbüro): ____________________<br>Beginn der Nachsendung: '+(beginn?esc(beginn):'mit Betreuungsbeginn')+'.</p><p>Eine Kopie der Bestellungsurkunde als Nachweis der Vertretungsbefugnis ist beigefügt.</p><p>Mit freundlichen Grüßen</p>'});
  }
  // 4) Bankenanmeldung (Freidokument)
  if(!hat(/banken?anmeldung|anzeige.*bank|bank.*anzeige/i)){
    e.documentsToCreate.push({docType:'',title:'Bankenanmeldung',recipient:'Kreditinstitut',recipients:['Kreditinstitut'],reason:'Betreuung + Verfügungsberechtigung bei der Bank anzeigen; Saldenbestätigung erbitten; Bestellungsurkunde beifügen.',subject:subj('Anzeige der Betreuung und Verfügungsberechtigung'),body:'<p>Sehr geehrte Damen und Herren,</p><p>hiermit zeige ich an, dass ich zum rechtlichen Betreuer für '+nmB+' bestellt worden bin; der Aufgabenkreis umfasst die Vermögenssorge.</p><p>Ich bitte um Anerkennung meiner Verfügungsberechtigung für die Konten der betreuten Person sowie um Übersendung eines aktuellen Kontostands (Saldenbestätigung zum Betreuungsbeginn'+(beginn?', '+esc(beginn):'')+'). Eine Kopie der Bestellungsurkunde ist beigefügt.</p><p>Mit freundlichen Grüßen</p>'});
  }
  e._flags.stdDocs=true;
}
// Nachsendeauftrag als Standard-Dokumentvorschlag (einmalig je Lauf).
// Schritt-5-Dokumente IMMER in den Plan spiegeln (Nutzerfund 2026-07-18: das hing bisher am
// Modul-Haken „Zu erstellende Dokumente" beim Übernehmen – war der aus, blieb Schritt 8 leer).
// Zeilen-Haken (_use) werden respektiert; Dublettenschutz über den Titel; bestehende Karten
// (inkl. Bearbeitungsstand) bleiben unangetastet.
function ciSyncDocPlanFromExtract(){
  S.docPlan=S.docPlan||[];
  const e=S.extract||{};
  const nrm=t=>String(t||'').toLowerCase().replace(/\s+/g,' ').trim();
  ciUsed(e.documentsToCreate||[]).forEach((d,ix)=>{
    const dt=String(d.docType||'').trim();
    const title=String(d.title||'').trim()||((dt&&dt!=='Freidokument')?dt:'');
    if(!title&&!dt)return; // komplett leere Zeile
    const t2=title||'Dokument';
    if(S.docPlan.some(x=>x&&nrm(x.title)===nrm(t2)))return;
    S.docPlan.push({id:'ci-doc-'+Date.now().toString(36)+'-'+ix,docType:dt||'Freidokument',title:t2,reason:d.reason||'',aiSubject:String(d.subject||'').trim(),aiBody:String(d.body||'').trim(),recipient:(Array.isArray(d.recipients)&&d.recipients.length)?d.recipients.join(', '):(d.recipient||''),recipients:(Array.isArray(d.recipients)&&d.recipients.length)?d.recipients.slice():(d.recipient?[String(d.recipient)]:[]),phase:'offen',done:{editor:false,export:false,send:false}});
  });
}
function ciSeedDocPlan(){
  S.docPlan=S.docPlan||[];
  try{ciSyncDocPlanFromExtract();}catch(_e){}
  // Der Standard-Nachsendeauftrag wird seit 2026-07-18 als Schritt-5-Zeile geseedet
  // (ciSeedStandardDocs) und kommt über die normale Plan-Spiegelung hierher.
}
// Bestellungsurkunde als Erstdokument im Fall ablegen: die im Schritt „Dokumente" markierte Datei
// wandert (umbenannt nach Aktenschema) in den Posteingang des Falls - dessen Dateinamens-Heuristik
// ordnet sie dem Fall zu; von dort ist sie dauerhaft als Dokument des Falls greifbar.
async function ciFileUrkunde(){
  try{
    if(S.urkIndex==null)return;
    const f=S.files[S.urkIndex];
    if(!f){toast('Bestellungsurkunde: Datei nicht mehr geladen – bitte im Schritt „Dokumente" erneut hochladen.');return;}
    if(typeof window.__inboxUpload!=='function')return;
    const ext=(f.name.match(/\.[a-z0-9]+$/i)||[''])[0];
    const heute=new Date();const yy=v=>String(v).padStart(2,'0');
    const stamp=String(heute.getFullYear()).slice(2)+yy(heute.getMonth()+1)+yy(heute.getDate());
    const nm=(stamp+' '+(S.base.lastName||'')+' '+(S.base.firstName||'')+' Bestellungsurkunde').replace(/\s+/g,' ').trim()+ext;
    const f2=new File([f],nm,{type:f.type});
    await window.__inboxUpload({files:[f2],value:''});
    /* D70: Bestellungsurkunde = Betreuerausweis – zusaetzlich in der Fallakte hinterlegen,
       damit er in den Stammdaten steht und im Export beifuegbar ist. */
    var alsAusweis=false;
    try{
      if(typeof window.__betreuerausweisAusDatei==='function'&&!window.__betreuerausweisGet()){
        window.__betreuerausweisAusDatei(f);
        alsAusweis=true;
      }
    }catch(_e){}
    S.urkFiled=true;
    S.urkIndex=null; // erledigt - ein erneutes „Übernehmen" legt die Urkunde nicht doppelt ab
    toast('Bestellungsurkunde im Posteingang des Falls abgelegt („'+nm+'")'+(alsAusweis?' und als Betreuerausweis hinterlegt.':'.'));
  }catch(_e){}
}
function ciAfterApply(msg){
  try{if(typeof saveState==='function')saveState();}catch(_e){}
  // Standard-Fristen laufen seit 2026-07-18 über Schritt 5 (ciSeedStandardFristen) und die
  // normale Fristen-Übernahme – hier kein stiller Zusatz-Anleger mehr (sonst kämen gelöschte zurück).
  ciSeedDocPlan();
  ciFileUrkunde();
  if(Array.isArray(S.docPlan)&&S.docPlan.length){
    ciSaveDraft();
    S.step=7;renderStep();
    toast('Daten übernommen. '+msg+' Jetzt die geplanten Dokumente erstellen.');
  }else{
    ciSaveDraft();
    S.step=8;renderStep();
    toast('Daten übernommen. '+msg+' Zur Zusammenfassung.');
  }
}
function ciDocPhaseState(d){return d.done.send?'versendet':d.done.export?'exportiert':d.done.editor?'entworfen':'offen';}
function ciEnsureReturnBtn(label,fn){
  let b=document.getElementById('ciReturnBtn');
  if(!b){b=document.createElement('button');b.id='ciReturnBtn';b.style.cssText='position:fixed;bottom:18px;right:18px;z-index:99998;background:#1f4e78;color:#fff;border:1px solid #ffffff44;border-radius:10px;padding:11px 16px;font-weight:700;cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,.25)';document.body.appendChild(b);}
  b.textContent=label;b.onclick=fn;b.style.display='';
}
function ciHideReturnBtn(){const b=document.getElementById('ciReturnBtn');if(b)b.style.display='none';}
window.__ciReturnToWizard=function(){
  ciHideReturnBtn();
  const ov=document.getElementById('ciOverlay');if(ov)ov.classList.add('ci-open');
  renderStep();
};
function ciOpenModuleFor(d,mode,opts){
  // Overlay ausblenden, Zielmodul oeffnen, Rueckkehr-Knopf anbieten. opts={overlayId,returnLabel,returnFn}
  const o=opts||{};
  const ov=document.getElementById(o.overlayId||'ciOverlay');if(ov)ov.classList.remove('ci-open');
  try{document.getElementById('startPage')&&document.getElementById('startPage').classList.add('hidden');document.getElementById('workspace')&&document.getElementById('workspace').classList.remove('hidden');if(document.getElementById('workspace'))document.getElementById('workspace').hidden=false;}catch(_e){}
  let target='free_document';
  if(d.docType&&d.docType!=='Freidokument'&&typeof REPORTS!=='undefined'){
    const m=REPORTS.find(r=>String(r.title||'').toLowerCase().includes(String(d.docType).toLowerCase()));
    if(m)target=m.id;
  }
  if(target==='free_document'&&mode==='editor'){
    try{
      if(typeof ensureState==='function')ensureState();
      state.reports=state.reports||{};state.reports.free_document=state.reports.free_document||{fields:{},meta:{}};
      const f=state.reports.free_document.fields=state.reports.free_document.fields||{};
      const setV=(k,val)=>{f[k]=Object.assign({},(f[k]&&typeof f[k]==='object')?f[k]:{},{value:val,source:'master',reviewed:true});};const willOverwrite=String((f.free_text&&typeof f.free_text==='object')?(f.free_text.value||''):(f.free_text||'')).trim()&&!d.filled;
      if(!willOverwrite||confirm('Das Freidokument enthält bereits Text. Für „'+d.title+'" überschreiben?')){
        setV('free_reference',d.aiReference||d.aiSubject||[d.title,d.recipient?('an '+d.recipient):''].filter(Boolean).join(' – '));
        if(d.aiSubject)setV('free_subject',d.aiSubject);setV('free_text',String(d.aiBody||'').trim()||('<p>'+String(d.reason||'').split('\n').map(x=>x.trim()).filter(Boolean).join('</p><p>')+'</p>'));
        d.filled=true;
        try{saveState()}catch(_e){}
      }
    }catch(_e){}
  }
  try{window.openReport(target);}catch(_e){toast('Dokumentenmodul konnte nicht geöffnet werden.');}
  if(target!=='free_document'&&mode==='editor'&&d.reason)toast(('Stichpunkte zu „'+(d.title||'')+'": '+d.reason).slice(0,220));
  if(mode==='export'||mode==='send'){setTimeout(()=>{try{openExportDialog();}catch(_e){}},250);}
  ciEnsureReturnBtn(o.returnLabel||'← Zurück zum Fallbeginn',o.returnFn||window.__ciReturnToWizard);
}
/* ===== Inline-Dokumentzyklen (2026-07-18): Editor/Export/Versand klappen IN der Karte auf =====
   Technik: die ECHTEN App-Knoten (#reportContainer bzw. #modal) werden temporär in den Karten-Host
   verschoben (Adoption) und beim Einklappen/Re-Render an ihren Ursprungsort zurückgestellt. So
   arbeiten alle bestehenden Modul-Funktionen (getElementById!) unverändert weiter. */
window.__docInline=window.__docInline||{
  adopted:null,
  restore(){
    const a=this.adopted;if(!a)return;this.adopted=null;
    try{a.node.classList.remove('ci-inline-embed');}catch(_e){}
    try{if(a.next&&a.next.parentNode===a.parent)a.parent.insertBefore(a.node,a.next);else a.parent.appendChild(a.node);}catch(_e){}
    if(a.kind==='modal'){try{a.node.classList.add('hidden');}catch(_e){}}
  },
  adoptInto(host,node,kind,onClosed){
    this.restore();
    if(!host||!node||!node.parentNode)return false;
    this.adopted={node,parent:node.parentNode,next:node.nextSibling,kind,onClosed:onClosed||null};
    host.appendChild(node);
    node.classList.add('ci-inline-embed');
    return true;
  }
};
if(!window.__docInlineCloseWrapped){
  window.__docInlineCloseWrapped=true;
  const _cm=window.closeModal;
  window.closeModal=function(){
    const a=window.__docInline.adopted;
    const wasModal=a&&a.kind==='modal';
    const cb=wasModal?a.onClosed:null;
    const r=(typeof _cm==='function')?_cm.apply(this,arguments):undefined;
    if(wasModal){window.__docInline.restore();try{if(cb)cb();}catch(_e){}}
    return r;
  };
}
// Vorbereitung wie ciOpenModuleFor, aber OHNE Overlay-Wechsel: Ziel-Report auflösen, Freidokument
// vorbefüllen, Report öffnen (rendert in #reportContainer, wo immer der gerade hängt) und für
// Export/Versand direkt das Exportmenü öffnen.
// Bestellungsurkunde (Schritt „Dokumente sichern") automatisch als Anlage an jedes Anschreiben
// des Fallbeginns hängen - gilt für Export UND Versand, bei Neufall wie Bestandsfall gleichermaßen.
function ciAttachUrkunde(reportId){
  try{
    const ovOpen=document.getElementById('ciOverlay')&&document.getElementById('ciOverlay').classList.contains('ci-open');
    if(!ovOpen)return; // nur im Fallbeginn-Kontext (S gehört dem Intake)
    if(S.urkIndex==null)return;
    const f=S.files&&S.files[S.urkIndex];
    if(!f)return;
    state.ui=state.ui||{};state.ui.documentAttachments=state.ui.documentAttachments||{};
    const list=state.ui.documentAttachments[reportId]=Array.isArray(state.ui.documentAttachments[reportId])?state.ui.documentAttachments[reportId]:[];
    if(list.some(m=>m&&/bestellungsurkunde/i.test(String(m.name||''))))return; // bereits beigefügt
    const ext=(f.name.match(/\.[a-z0-9]+$/i)||[''])[0];
    const heute=new Date();const p=v=>String(v).padStart(2,'0');
    const stamp=String(heute.getFullYear()).slice(2)+p(heute.getMonth()+1)+p(heute.getDate());
    const nm=(stamp+' '+(S.base.lastName||'')+' '+(S.base.firstName||'')+' Bestellungsurkunde').replace(/\s+/g,' ').trim()+ext;
    const f2=new File([f],nm,{type:f.type});
    if(typeof window.addDocumentAttachments==='function'){
      window.addDocumentAttachments({files:[f2],value:''});
      try{toast('Bestellungsurkunde als Anlage beigefügt.');}catch(_e){}
    }
  }catch(e){console.error('Urkunden-Anlage fehlgeschlagen',e);}
}
function ciDocPrep(d,mode){
  try{document.getElementById('startPage')&&document.getElementById('startPage').classList.add('hidden');document.getElementById('workspace')&&document.getElementById('workspace').classList.remove('hidden');if(document.getElementById('workspace'))document.getElementById('workspace').hidden=false;}catch(_e){}
  let target='free_document';
  if(d.docType&&d.docType!=='Freidokument'&&typeof REPORTS!=='undefined'){
    const m=REPORTS.find(r=>String(r.title||'').toLowerCase().includes(String(d.docType).toLowerCase()));
    if(m)target=m.id;
  }
  if(target==='free_document'){
    try{
      if(typeof ensureState==='function')ensureState();
      state.reports=state.reports||{};state.reports.free_document=state.reports.free_document||{fields:{},meta:{}};
      const f=state.reports.free_document.fields=state.reports.free_document.fields||{};
      const cur=String((f.free_text&&typeof f.free_text==='object')?(f.free_text.value||''):(f.free_text||'')).trim();const setV=(k,val)=>{f[k]=Object.assign({},(f[k]&&typeof f[k]==='object')?f[k]:{},{value:val,source:'master',reviewed:true});};
      const setzen=()=>{
        setV('free_reference',d.aiReference||d.aiSubject||[d.title,d.recipient?('an '+d.recipient):''].filter(Boolean).join(' – '));
        if(d.aiSubject)setV('free_subject',d.aiSubject);
        setV('free_text',String(d.aiBody||'').trim()||('<p>'+String(d.reason||'').split('\n').map(x=>x.trim()).filter(Boolean).join('</p><p>')+'</p>'));
        d.filled=true;
        try{saveState()}catch(_e){}
      };
      // Leerer Editor wird IMMER vorbefüllt (auch wenn d.filled aus einem früheren Lauf true blieb);
      // fremder Text nur nach Rückfrage; eigener, evtl. handbearbeiteter Stand bleibt unangetastet.
      if(!cur)setzen();
      else if(!d.filled&&confirm('Das Freidokument enthält bereits Text. Für „'+d.title+'" überschreiben?'))setzen();
    }catch(e){console.error('Freidokument-Vorbefüllung fehlgeschlagen',e);}
  }
  try{window.openReport(target);}catch(_e){toast('Dokumentenmodul konnte nicht geöffnet werden.');return false;}
  if(target!=='free_document'&&mode==='editor'&&d.reason)toast(('Stichpunkte zu „'+(d.title||'')+'": '+d.reason).slice(0,220));
  if(mode==='export'||mode==='send'){
    try{openExportDialog();}catch(_e){toast('Exportmenü konnte nicht geöffnet werden.');return false;}
    // Nach dem verzögerten Dialog-Aufbau (~240 ms): Urkunde anhängen; beim Versand zusätzlich
    // direkt zur Empfängerauswahl scrollen, damit „Versenden" nicht wie „Export" aussieht.
    setTimeout(()=>{try{ciAttachUrkunde(target);}catch(_e){}},300);
    if(mode==='send'){setTimeout(()=>{try{
      const mb=document.getElementById('modalBody');
      const h=[...(mb?mb.querySelectorAll('h4'):[])].find(x=>/Empfängerauswahl/i.test(x.textContent||''));
      if(h&&h.scrollIntoView)h.scrollIntoView({block:'start',behavior:'smooth'});
    }catch(_e){}},480);}
  }
  return true;
}
// Aufklappen in einen Karten-Host: editor -> #reportContainer adoptieren, export/send -> #modal.
window.__docInlineExpand=function(d,host,phase,onModalClosed){
  if(!d||!host)return false;
  if(phase==='editor'){
    if(ciDocPrep(d,'editor')===false)return false;
    const rc=document.getElementById('reportContainer');
    if(!rc)return false;
    return window.__docInline.adoptInto(host,rc,'editor',null);
  }
  // ki = KI-Ausfüllhilfe (prepareDirectAI), chat = KI-Fallbesprechung – beide rendern ins #modal.
  if(phase==='ki'||phase==='chat'){
    if(ciDocPrep(d,phase==='ki'?'editor':'chat')===false)return false;
    try{if(phase==='ki')prepareDirectAI();else window.openCaseChat();}catch(_e){return false;}
    const md=document.getElementById('modal');
    if(!md||md.classList.contains('hidden'))return false; // z. B. „keine offenen KI-Felder"-Toast
    return window.__docInline.adoptInto(host,md,'modal',onModalClosed||null);
  }
  if(ciDocPrep(d,phase)===false)return false;
  const md=document.getElementById('modal');
  if(!md||md.classList.contains('hidden'))return false;
  return window.__docInline.adoptInto(host,md,'modal',onModalClosed||null);
};
// Gemeinsames Zyklus-Kit fuer den Outtake-Block (eigene IIFE) - nutzt dieselben Bausteine.
window.__docCycleKit={openModule:ciOpenModuleFor,navCss:ciNavCss,hideReturn:ciHideReturnBtn};
window.__ciDocPhase=function(id,phase){
  const d=(S.docPlan||[]).find(x=>x&&x.id===id);if(!d)return;
  const same=S._docOpen&&S._docOpen.id===id&&S._docOpen.phase===phase;
  if(phase==='editor')d.done.editor=true;
  S._docOpen=same?null:{id:id,phase:phase};
  if(!same&&phase==='send')toast('Versand direkt im aufgeklappten Exportmenü: Empfänger wählen und senden.');
  ciSaveDraft();renderStep();
};
window.__ciDocCollapse=function(){S._docOpen=null;renderStep();};
window.__ciDocTool=function(id,tool){
  const d=(S.docPlan||[]).find(x=>x&&x.id===id);if(!d)return;
  const same=S._docOpen&&S._docOpen.id===id&&S._docOpen.phase===tool;
  S._docOpen=same?null:{id:id,phase:tool};
  renderStep();
};
// „Vorschlag": Standardtext+Betreff (Freidokument) bzw. Falldaten-Standard (Modul) ERZWINGEN – auch nach Überschreiben.
window.__ciDocVorschlag=function(id){
  const d=(S.docPlan||[]).find(x=>x&&x.id===id);if(!d)return;
  let rid=null;
  if(typeof coDocReportId==='function')rid=coDocReportId(d);
  else if(d.docType&&d.docType!=='Freidokument'){try{const m=REPORTS.find(r=>String(r.title||'').toLowerCase().includes(String(d.docType).toLowerCase()));if(m)rid=m.id;}catch(_e){}}
  try{
    if(!rid){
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
      const done=(typeof coReseedModule==='function')?coReseedModule(rid):false;
      toast(done?(d.title+' – aus den Falldaten neu befüllt.'):'Für dieses Modul liegt kein Standardvorschlag vor.');
    }
  }catch(_e){toast('Vorschlag konnte nicht eingefügt werden.');return;}
  d.done.editor=true;S._docOpen={id:d.id,phase:'editor'};ciSaveDraft();renderStep();
};
// KI-Sammel-Entwurf: für alle Freidokumente im Plan Betreff + Brieftext erzeugen; die Editor-
// Vorbefüllung (ciDocPrep) nutzt aiSubject/aiBody dann mit Vorrang vor den Stichpunkten.
window.__ciDocsAiDraftAll=async function(){
  const c=(typeof ensureAIConfig==='function')?ensureAIConfig():null;
  if(!c||typeof aiProviderKeyConfigured!=='function'||!aiProviderKeyConfigured(c.provider)||typeof providerCall!=='function'){try{toast('KI-Direktverbindung ist nicht eingerichtet.');}catch(_e){}return;}
  const docs=(S.docPlan||[]).filter(d=>d&&(!d.docType||d.docType==='Freidokument'));
  const anz=(S.docPlan||[]).length-docs.length;
  if(!docs.length){toast('Keine Freidokumente im Plan – Vorlagen-Dokumente bitte je Karte über „KI ausfüllen" befüllen.');return;}
  toast('KI entwirft '+docs.length+' Dokumenttext(e) …'+(anz?(' ('+anz+' Vorlagen-Dokument(e) bleiben der Karten-Ausfüllhilfe.)'):''));
  const schema={type:'object',additionalProperties:false,required:['drafts'],properties:{drafts:{type:'array',items:{type:'object',additionalProperties:false,required:['title','subject','body'],properties:{title:{type:'string'},subject:{type:'string'},body:{type:'string'}}}}}};
  const prompt=window.__aiTpl('ci.docsdraft')
    +'Fall: '+JSON.stringify({name:((S.base.firstName||'')+' '+(S.base.lastName||'')).trim(),geburtsdatum:S.base.birthDate||'',aktenzeichen:S.base.fileNumber||'',betreuungsgericht:S.base.courtName||'',betreuungsbeginn:S.base.startDate||''})
    +'\nGeplante Schreiben: '+JSON.stringify(docs.map(d=>({title:d.title||'',empfaenger:d.recipient||'',stichpunkte:d.reason||''})))
    +'\nGib je Schreiben zurück: title EXAKT wie oben, subject = prägnante Betreffzeile, body = vollständiger Brieftext als HTML-Absätze (<p>…</p>), beginnend mit passender Anrede und endend mit „Mit freundlichen Grüßen" – OHNE Absender-/Empfängerblock und ohne erfundene Fakten (fehlende Angaben als [PLATZHALTER] markieren).';
  try{
    window.__aiModuleKey='intake';
    const out=await providerCall(prompt,schema,c,[]);
    let n=0;
    (out&&Array.isArray(out.drafts)?out.drafts:[]).forEach(dr=>{
      const key=String(dr.title||'').trim().toLowerCase();
      const d=docs.find(x=>String(x.title||'').trim().toLowerCase()===key);
      if(!d)return;
      d.aiSubject=String(dr.subject||'').trim();
      d.aiBody=String(dr.body||'').trim();
      d.filled=false; // nächstes Editor-Öffnen darf neu vorbefüllen
      n++;
    });
    ciSaveDraft();renderStep();
    toast(n?(n+' Entwurf/Entwürfe erstellt – beim Öffnen des jeweiligen Editors vorbefüllt.'):'Keine passenden Entwürfe erhalten.');
  }catch(e){console.error(e);toast('KI-Entwurf fehlgeschlagen.');}
};
window.__ciDocMark=function(id,phase,v){const d=(S.docPlan||[]).find(x=>x&&x.id===id);if(!d)return;if(phase==='export'){d.done.export=!!v;d.done.send=!!v;}else d.done[phase]=!!v;ciSaveDraft();renderStep();};
window.__ciDocRemove=function(id){
  const d=(S.docPlan||[]).find(x=>x&&x.id===id);
  if(d&&/nachsende/i.test(d.title||''))S.nsaRemoved=true; // Standard-Vorschlag nicht erneut säen
  S.docPlan=(S.docPlan||[]).filter(x=>x&&x.id!==id);ciSaveDraft();renderStep();
};
window.__ciDocAdd=function(){
  const t=(document.getElementById('ciNewDocTitle')||{}).value||'';
  if(!String(t).trim()){toast('Bitte einen Dokument-Titel angeben.');return;}
  S.docPlan=S.docPlan||[];
  S.docPlan.push({id:'ci-doc-'+Date.now().toString(36),docType:'Freidokument',title:String(t).trim(),reason:(document.getElementById('ciNewDocReason')||{}).value||'',recipient:(document.getElementById('ciNewDocRecipient')||{}).value||'',phase:'offen',done:{editor:false,export:false,send:false}});
  ciSaveDraft();renderStep();
};
window.__ciFinishWizard=async function(){try{ciMobileCapture();window.__mobileCaseWizard?.captureDocument();await ciSaveDraft(true,true);}catch(error){toast('Abschluss nicht gespeichert: '+error.message);return false;}ciDeleteIntakeStore(S.draftId);ciHideReturnBtn();window.__ciClose();try{if(typeof goStart==='function')goStart();}catch(_e){}toast('Fallbeginn abgeschlossen.');};
{const finish=window.__ciFinishWizard;let busy=false;window.__ciFinishWizard=async function(){if(busy)return false;busy=true;try{return await finish.apply(this,arguments);}finally{busy=false;}};}

// Checkliste „Kontoumstellung/Verfügungsberechtigung bei Banken" (Nutzerwunsch 2026-07-18):
// je Bankverbindung ein Haken; unerledigte lassen sich gesammelt als Aufgaben anlegen.
function ciBankListe(){
  const seen={};const out=[];
  const add=b=>{const label=[b&&b.institution||b&&b.bankName||'',b&&b.iban||''].filter(Boolean).join(' · ');if(!label||seen[label])return;seen[label]=1;out.push(label);};
  try{((state.caseData&&state.caseData.banks)||[]).forEach(add);}catch(_e){}
  ((S.extract&&S.extract.banks)||[]).forEach(add);
  return out;
}
// Checkliste Banken (2026-07-18 ausgebaut): VIER abhakbare Arbeitsschritte je Konto, Aufgaben-
// Anlage mit Speicherkonto-/Listen-Auswahl (gleiche Zielauflösung wie die Intake-Aufgaben) und
// je Bank ein Direkteinstieg „Betreuungsanzeige erstellen" (Dokumentkarte + Editor klappt auf).
const CI_BANK_STEPS=[
  ['anzeige','Betreuungsanzeige vorgelegt'],
  ['umstellung','Konto auf Betreuerverwaltung umgestellt'],
  ['verfuegung','Verfügungsberechtigung nachgewiesen'],
  ['vollmachten','Alt-Vollmachten geprüft']
];
function ciBankSteps(label){
  S.bankCheck=S.bankCheck||{};
  let st=S.bankCheck[label];
  if(st===true){st={anzeige:true,umstellung:true,verfuegung:true,vollmachten:true};S.bankCheck[label]=st;} // Altformat: ganzes Konto war abgehakt
  if(!st||typeof st!=='object'){st={};S.bankCheck[label]=st;}
  return st;
}
function ciBankTaskAccounts(){
  const out=[CI_LOCAL_ACC];
  const conns=(typeof window.__calConnList==='function')?(window.__calConnList()||[]):[];
  conns.forEach(c=>{if(c&&(c.calendars||[]).some(x=>x&&x.kind==='task'))out.push(c.displayName||'Konto');});
  return out;
}
function ciBankTaskLists(acc){
  if(!acc||acc===CI_LOCAL_ACC)return [];
  const conns=(typeof window.__calConnList==='function')?(window.__calConnList()||[]):[];
  const conn=conns.find(c=>(c&&c.displayName||'')===acc);
  if(!conn)return [];
  return (conn.calendars||[]).filter(c=>c&&c.kind==='task').map(c=>c.name||acc);
}
function ciBankChecklistHTML(){
  const banken=ciBankListe();
  if(!banken.length)return '';
  const accs=ciBankTaskAccounts();
  const acc=S._bankTaskAcc&&accs.includes(S._bankTaskAcc)?S._bankTaskAcc:accs[0];
  S._bankTaskAcc=acc;
  const lists=ciBankTaskLists(acc);
  const list=S._bankTaskList&&lists.includes(S._bankTaskList)?S._bankTaskList:(lists[0]||'');
  S._bankTaskList=list;
  const zeilen=banken.map((b,i)=>{
    const st=ciBankSteps(b);
    const fertig=CI_BANK_STEPS.every(x=>st[x[0]]);
    const chips=CI_BANK_STEPS.map(x=>`<label class="ci-bank-step${st[x[0]]?' done':''}"><input type="checkbox" ${st[x[0]]?'checked':''} onclick="window.__ciBankStep(${i},'${x[0]}',this.checked)">${esc(x[1])}</label>`).join('');
    return `<div class="ci-bank-row${fertig?' done':''}">
      <div class="ci-bank-head"><span class="nm">${fertig?'✓ ':''}${esc(b)}</span><button type="button" class="ci-hbtn" title="Legt eine Bank-Betreuungsanzeige als Dokumentkarte an und klappt direkt den Editor auf" onclick="window.__ciBankDoc(${i})">Betreuungsanzeige erstellen</button></div>
      <div class="ci-bank-steps">${chips}</div>
    </div>`;
  }).join('');
  return `<div class="ci-card"><h2 style="margin-top:0">Checkliste: Banken (Kontoumstellung / Verfügungsberechtigung)</h2>
    <p class="desc">Je Bankverbindung vier Arbeitsschritte – einzeln abhakbar. Unerledigte Schritte lassen sich gesammelt als Aufgaben speichern (Konto/Liste unten wählen).</p>
    ${zeilen}
    <div class="ci-grid" style="grid-template-columns:1fr 1fr auto;align-items:end;margin-top:12px;gap:10px">
      <div class="ci-fld"><label>Aufgaben-Speicherkonto</label><select onchange="window.__ciBankTaskAcc(this.value)">${accs.map(a2=>`<option ${a2===acc?'selected':''}>${esc(a2)}</option>`).join('')}</select></div>
      <div class="ci-fld"><label>Aufgabenliste</label><select onchange="window.__ciBankTaskList(this.value)" ${lists.length?'':'disabled'}>${lists.length?lists.map(l2=>`<option ${l2===list?'selected':''}>${esc(l2)}</option>`).join(''):'<option>Standard (intern)</option>'}</select></div>
      <div class="ci-fld"><label>&nbsp;</label><button type="button" class="ci-btn ghost" style="width:100%;padding:12px 16px" onclick="window.__ciBankTasks()">Unerledigte Schritte als Aufgaben anlegen</button></div>
    </div>
  </div>`;
}
window.__ciBankStep=function(i,step,v){
  const label=ciBankListe()[i];if(label==null)return;
  const st=ciBankSteps(label);st[step]=!!v;
  ciSaveDraft();renderStep();
};
window.__ciBankTaskAcc=function(v){S._bankTaskAcc=v;S._bankTaskList='';renderStep();};
window.__ciBankTaskList=function(v){S._bankTaskList=v;};
window.__ciBankTasks=async function(){
  const offen=[];
  ciBankListe().forEach(b=>{
    const st=ciBankSteps(b);
    CI_BANK_STEPS.forEach(x=>{if(!st[x[0]])offen.push({bank:b,step:x[1]});});
  });
  if(!offen.length){toast('Alle Schritte sind abgehakt.');return;}
  const acc=S._bankTaskAcc||CI_LOCAL_ACC,liste=S._bankTaskList||'';
  toast(offen.length+' Aufgabe(n) werden angelegt …');
  for(const o of offen){
    try{await ciPushTodo({title:o.step+' – '+o.bank.split(' · ')[0],dueDate:'',note:'Checkliste Kontoumstellung (Fallbeginn): '+o.bank,account:acc,taskList:liste});}catch(_e){}
  }
  toast(offen.length+' Aufgabe(n) angelegt ('+acc+(liste?(' / '+liste):'')+').');
};
window.__ciBankDoc=function(i){
  const bank=ciBankListe()[i];if(bank==null)return;
  const name=bank.split(' · ')[0];
  const title='Betreuungsanzeige an '+name;
  S.docPlan=S.docPlan||[];
  let d=S.docPlan.find(x=>x&&String(x.title||'').trim().toLowerCase()===title.toLowerCase());
  if(!d){
    d={id:'ci-doc-'+Date.now().toString(36)+'-bk'+i,docType:'Bank-Betreuungsanzeige (Kontoumstellung)',title,reason:'Kontoumstellung auf Betreuerverwaltung; Verfügungsberechtigung des Betreuers nachweisen; Bestellungsurkunde liegt als Anlage bei. Bankverbindung: '+bank+'.',recipient:name,recipients:[name],phase:'offen',done:{editor:false,export:false,send:false}};
    S.docPlan.push(d);
  }
  d.done.editor=true;
  S._docOpen={id:d.id,phase:'editor'};
  ciSaveDraft();renderStep();
  setTimeout(()=>{try{const el=document.getElementById('ciDoc-'+d.id);if(el&&el.scrollIntoView)el.scrollIntoView({block:'start',behavior:'smooth'});}catch(_e){}},80);
};
function renderDocCycle(){
  try{ciSyncDocPlanFromExtract();}catch(_e){}
  const plan=S.docPlan||[];
  const karten=plan.map(d=>{
    const openPh=(S._docOpen&&S._docOpen.id===d.id)?S._docOpen.phase:null;
    const ph=(key,label)=>`<label class="ci-doc-phase${(key==='export'?(d.done.export&&d.done.send):d.done[key])?' done':''}${openPh===key?' act':''}"><input type="checkbox" title="${key==='export'?'Export und Versand als erledigt bestätigen':'Dokumententwurf als erledigt bestätigen'}" aria-label="${key==='export'?'Export und Versand bestätigt':'Dokumententwurf bestätigt'}: ${att(d.title)}" ${(key==='export'?(d.done.export&&d.done.send):d.done[key])?'checked':''} onclick="window.__ciDocMark('${att(d.id)}','${key}',this.checked)"><button type="button" class="ci-btn ghost" onclick="window.__ciDocPhase('${att(d.id)}','${key}')">${openPh===key?'▴ ':''}${label}</button></label>`;
    return `<div class="ci-card ci-doc-card" id="ciDoc-${att(d.id)}">
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><h2 style="margin:0;flex:1;min-width:0">${esc(d.title)}</h2><span class="ci-sub" style="font-size:12px">${esc(d.docType)}${d.recipient?(' · an '+esc(d.recipient)):''} · ${esc(ciDocPhaseState(d))}</span><button type="button" class="ci-btn ghost" onclick="window.__ciDocRemove('${att(d.id)}')" title="aus dem Plan entfernen">✕</button></div>
      ${d.reason?`<p class="desc" style="margin:6px 0 8px">${esc(d.reason)}</p>`:''}
      <div class="ci-doc-phasen">${ph('editor','1 · Dokumenteneditor öffnen')}${ph('export','2 · Exportieren &amp; Versenden')}<span class="ci-doc-tools"><button type="button" class="ci-hbtn" title="Standardvorschlag (Betreff + Text) für dieses Dokument einfügen – ersetzt den aktuellen Dokumentinhalt" onclick="window.__ciDocVorschlag('${att(d.id)}')">Vorschlag</button><button type="button" class="ci-hbtn${openPh==='ki'?' act':''}" title="KI-Ausfüllhilfe für dieses Dokument (füllt offene Formularfelder)" onclick="window.__ciDocTool('${att(d.id)}','ki')">${openPh==='ki'?'▴ ':''}KI ausfüllen</button><button type="button" class="ci-hbtn${openPh==='chat'?' act':''}" title="Dokumentbezogene KI-Fallbesprechung" onclick="window.__ciDocTool('${att(d.id)}','chat')">${openPh==='chat'?'▴ ':''}KI-Chat</button></span></div>
      ${openPh?`<div class="ci-doc-exp"><div class="ci-doc-exp-head"><span>${openPh==='editor'?'Dokumenteneditor':(openPh==='export'?'Export &amp; Versand':(openPh==='send'?'Versand':(openPh==='ki'?'KI-Ausfüllhilfe':'KI-Chat')))} – ${esc(d.title)}</span><button type="button" class="ci-mini" onclick="window.__ciDocCollapse()">▴ Einklappen</button></div><div class="ci-doc-exp-host" id="ciDocInlineHost"></div></div>`:''}
    </div>`;
  }).join('');
  frame(`<div class="ci-card"><h2>8 · Dokumente erstellen &amp; versenden</h2><p class="desc">Je geplantem Dokument: Editor (mit vorbereitetem Inhalt) → Exportieren &amp; Versenden (ein Menü: Ausgabeart oben, Empfängerauswahl/Versand darunter). Die Häkchen bestätigen den erledigten Entwurf sowie Export und Versand; jeder Knopf lässt sich mehrfach anklicken. Jeder Schritt klappt direkt unter dem Dokument auf; Einklappen über ▴ oder erneuten Klick auf den Schritt.</p><div class="button-row" style="margin-top:4px"><button type="button" class="ci-btn ghost" onclick="window.__ciDocsAiDraftAll()">KI: Alle Freidokument-Texte entwerfen</button></div></div>
    ${karten||'<div class="ci-card"><p class="desc">Keine Dokumente im Plan. Aus der KI-Analyse übernommene „Zu erstellende Dokumente" erscheinen hier – oder unten manuell ergänzen.</p></div>'}
    ${ciBankChecklistHTML()}
    <div class="ci-card"><h2 style="margin-top:0">Dokument ergänzen</h2>
      <div class="ci-grid">
        <div class="ci-fld"><label>Titel</label><input id="ciNewDocTitle" placeholder="z. B. Betreuungsanzeige an die Bank"></div>
        <div class="ci-fld"><label>Empfänger</label><input id="ciNewDocRecipient" placeholder="z. B. Sparkasse Musterstadt"></div>
        <div class="ci-fld wide" style="grid-column:1/-1"><label>Stichpunkte / Inhalt</label><textarea id="ciNewDocReason" rows="2"></textarea></div>
      </div>
      <div class="button-row" style="margin-top:8px"><button type="button" class="ci-btn ghost" onclick="window.__ciDocAdd()">+ In den Plan aufnehmen</button></div>
    </div>
    <div class="ci-foot"><button class="ci-btn ghost" onclick="window.__ciBack(6)">← Zurück</button><div class="spacer"></div><button class="ci-btn" onclick="window.__ciToFinish()">Weiter: Abschluss →</button></div>`);
  if(S._docOpen){setTimeout(()=>{try{
    const o=S._docOpen;if(!o)return;
    const d=(S.docPlan||[]).find(x=>x&&x.id===o.id);
    const host=document.getElementById('ciDocInlineHost');
    const ok=d&&host&&window.__docInlineExpand&&window.__docInlineExpand(d,host,o.phase,()=>{S._docOpen=null;try{renderStep();}catch(_e){}});
    if(!ok){S._docOpen=null;try{renderStep();}catch(_e2){}}
  }catch(_e){S._docOpen=null;}},0);}
}
// ===== Linke Feinschritt-Navigation (Intake) =====
function ciNavCss(){
  if(document.getElementById('ciNavCss'))return;
  const st=document.createElement('style');st.id='ciNavCss';
  st.textContent=`.ci-body{display:flex;align-items:stretch;min-height:0}
.ci-nav{flex:0 0 235px;overflow-y:auto;border-right:1px solid #d7e0e8;background:#eef2f6;padding:12px 10px;display:flex;flex-direction:column;gap:2px}
.ci-nav .n-step{border:none;background:none;color:#33536b;text-align:left;padding:7px 9px;border-radius:8px;cursor:pointer;font-size:13px;display:flex;gap:7px;align-items:baseline}
.ci-nav .n-step[disabled]{opacity:.4;cursor:default}
.ci-nav .n-step:not([disabled]):hover{background:#e0e9f1}
.ci-nav .n-step.active{background:linear-gradient(90deg,#12314e,#1f4e78);font-weight:700;color:#fff}
.ci-nav .n-step .nr{font-size:11px;opacity:.75;min-width:14px}
.ci-nav .n-sub{margin:0 0 2px 20px;padding:4px 8px;border-left:2px solid #b9cbdc;font-size:12px;color:#4a6274;cursor:pointer;border-radius:0 7px 7px 0}
.ci-nav .n-sub:hover{background:#e0e9f1}
.ci-nav .n-sub .ph{opacity:.9}
.ci-fld input:not([type=checkbox]):not([type=radio]),.ci-fld select{height:38px;box-sizing:border-box}
.ci-fld select:disabled{background:#eef1f4;color:#93a3b1;border-color:#d5dde4;cursor:not-allowed}
.ci-doc-phasen{display:flex;gap:8px;flex-wrap:wrap;margin-top:4px}
.ci-doc-phase{display:flex;align-items:center;gap:5px;border:1px solid #dbe4ec;border-radius:8px;padding:4px 8px;background:#f7fafc}
.ci-doc-phase.done{background:#e6f2e8;border-color:#bcd9c2}
@media (max-width:900px){.ci-nav{display:none}}`;
  document.head.appendChild(st);
}
function ciNavHTML(){
  S.maxStep=Math.max(S.maxStep||0,S.step);
  const steps=STEPS.map((t,i)=>{
    const reachable=i<=S.maxStep||(i===7&&(S.docPlan||[]).length);
    return `<button type="button" class="n-step${i===S.step?' active':''}" ${reachable?'':'disabled'} onclick="window.__ciNavGo(${i})"><span class="nr">${i+1}</span><span>${esc(t)}</span></button>`
      +((i===7&&(S.docPlan||[]).length)?(S.docPlan.map(d=>`<div class="n-sub" onclick="window.__ciNavGo(7,'${att(d.id)}')">${esc(d.title.slice(0,34))}<br><span class="ph">${d.done.editor?'✓':'○'} Editor · ${(d.done.export&&d.done.send)?'✓':'○'} Export/Versand</span></div>`).join('')):'');
  }).join('');
  return steps;
}
window.__ciNavGo=function(i,docId){
  if(i===S.step&&!docId){return;}
  if(i<=Math.max(S.maxStep||0,S.step)||(i===7&&(S.docPlan||[]).length)){S.step=i;renderStep();}
  if(docId)setTimeout(()=>{const el=document.getElementById('ciDoc-'+docId);if(el)el.scrollIntoView({behavior:'smooth',block:'start'});},60);
};
function ciCaseLabel(){const p=(S.extract&&S.extract.person)||{};const ln=S.base.lastName||p.lastName||'';const fn=S.base.firstName||p.firstName||'';return [ln,fn].filter(Boolean).join(', ')||'Neuer Fall';}
// In den aktuell geöffneten/leeren Arbeitsbereich übernehmen (lokal oder „diesen Fall füllen").
window.__ciApplyToCurrent=async function(){
  status('ciFinishStat','Übernehme Daten …');
  try{await applyExtract();}catch(e){console.error(e);status('ciFinishStat','Fehler: '+(e&&e.message||e),'err');return;}
  try{if(typeof saveState==='function')saveState();}catch(_e){}
  ciAfterApply('Die erkannten Daten stehen in den Modulen bereit.');
};
/* BESTEHENDEN Fall ergänzen (Nutzerwunsch): Zielfall öffnen, dann exakt derselbe applyExtract-Weg wie
   beim Arbeitsbereich – die Häkchen im Prüf-Schritt bestimmen, welche Modul-Daten übernommen werden.
   Vorsicht-Hinweis: applyExtract SETZT die angehakten Bereiche (kein Feld-Merge) – deshalb steht der
   Zielfall schon im Prüf-Schritt fest und der Nutzer sieht dort, was übernommen wird. */
window.__ciApplyToExisting=async function(){
  const sync=window.__onlineCaseSync;
  if(!sync||typeof sync.open!=='function'){status('ciFinishStat','Server-Fallzugriff nicht verfügbar – bitte „In Arbeitsbereich übernehmen" nutzen.','err');return;}
  const id=S.targetCaseId;
  if(!id){status('ciFinishStat','Kein Ziel-Fall gewählt – bitte in Schritt 1 auswählen.','err');return;}
  status('ciFinishStat','Öffne den Fall und übernehme die Daten …');
  try{
    await sync.open(id);
    await new Promise(r=>setTimeout(r,200));
    await applyExtract();
    try{if(typeof saveState==='function')saveState();}catch(_e){}
    try{if(window.__onlineRealtime&&typeof window.__onlineRealtime.flush==='function')await window.__onlineRealtime.flush();}catch(_e){}
    ciAfterApply('Die erkannten Daten wurden in den bestehenden Fall übernommen.');
  }catch(e){console.error(e);status('ciFinishStat','Übernahme fehlgeschlagen: '+(e&&e.message||e),'err');}
};
// Als NEUEN Server-Fall anlegen: frischen Zustand herstellen, befüllen, migrieren, öffnen.
window.__ciCreateServerCase=async function(){
  const sync=window.__onlineCaseSync;
  if(!sync||typeof sync.freshState!=='function'||typeof sync.migrateCurrentState!=='function'){status('ciFinishStat','Server-Fallanlage nicht verfügbar – bitte „In Arbeitsbereich übernehmen".','err');return;}
  status('ciFinishStat','Lege neuen Fall an …');
  try{
    S._deferredCaseActions=[];S._deferCaseActions=true;S._caseActionCaseId='';
    sync.freshState();               // blanker Arbeits-Zustand (offener Fall ist serverseitig gesichert)
    await applyExtract();            // Basisdaten + erkannte Daten in den frischen Zustand schreiben
    const id=await sync.migrateCurrentState(ciCaseLabel());
    if(!id){S._deferredCaseActions=[];S._deferCaseActions=false;S._caseActionCaseId='';status('ciFinishStat','Fall wurde nicht angelegt (evtl. abgebrochen oder Dublette).','err');return;}
    status('ciFinishStat','Fall angelegt – wird geöffnet …','ok');
    await ciFlushDeferredCaseActions(id);
    window.__ciClose();
    try{if(typeof sync.open==='function')await sync.open(id);}catch(_e){}
    toast('Neuer Fall angelegt und geöffnet – die erkannten Daten sind hinterlegt.');
  }catch(e){S._deferredCaseActions=[];S._deferCaseActions=false;S._caseActionCaseId='';console.error(e);status('ciFinishStat','Fallanlage fehlgeschlagen: '+(e&&e.message||e),'err');}
};

// ---------- Schritt 9: Abschluss – Zusammenfassung (2026-07-18) ----------
function renderFinish(){
  const docs=(S.docPlan||[]);
  const modZeilen=[];
  try{moduleSummaries().forEach(m=>{if(S.applyFlags[m.key]&&m.c>0)modZeilen.push(esc(m.t)+': '+m.c);});}catch(_e){}
  let bankDone=0,bankAll=0;
  try{ciBankListe().forEach(b=>{const st=ciBankSteps(b);CI_BANK_STEPS.forEach(x=>{bankAll++;if(st[x[0]])bankDone++;});});}catch(_e){}
  let ordner=0;try{if(S.folderPlan&&typeof window.__ogLeafPathsOf==='function')ordner=window.__ogLeafPathsOf(S.folderPlan).length;}catch(_e){}
  let ziel='Neuer Fall';
  if(S.targetMode==='existing'){
    let lbl='';try{const c=window.__onlineCaseCache&&window.__onlineCaseCache.get?window.__onlineCaseCache.get(S.targetCaseId):null;lbl=(c&&c.label)||'';}catch(_e){}
    ziel='Bestehender Fall ergänzt'+(lbl?(': '+lbl):'');
  }
  const docZeilen=docs.map(d=>`<div class="ci-sum-row"><span class="ic">${d.done.send?'✅':(d.done.export?'📤':(d.done.editor?'📝':'○'))}</span><span class="t">${esc(d.title)}</span><span class="s">${esc(ciDocPhaseState(d))}</span></div>`).join('');
  frame(`<div class="ci-card"><h2>9 · Abschluss – Zusammenfassung</h2>
    <p class="desc">${esc(ciHeaderSub())}</p>
    <div class="ci-sum-grid">
      <div class="ci-sum-box"><b>Ziel</b>${esc(ziel)}</div>
      <div class="ci-sum-box"><b>Unterlagen</b>${S.files.length} Datei(en) verarbeitet${S.urkFiled?'<br>Bestellungsurkunde im Posteingang abgelegt':''}</div>
      <div class="ci-sum-box"><b>Ordnerstruktur</b>${ordner?ordner+' Ordner geplant':'nicht erstellt'}</div>
      <div class="ci-sum-box"><b>Banken-Checkliste</b>${bankAll?bankDone+' von '+bankAll+' Schritten erledigt':'keine Bankverbindungen'}</div>
    </div>
    ${modZeilen.length?`<h3 class="ci-sum-h">Übernommene Module (erkannte Datensätze)</h3><p class="desc">${modZeilen.join(' · ')}</p>`:''}
    <h3 class="ci-sum-h">Dokumente (${docs.length})</h3>
    ${docZeilen||'<p class="desc">Keine Dokumente im Plan.</p>'}
    <p class="desc" style="margin-top:12px">„Abschließen" räumt den Zwischenstand auf und führt zurück zur Hauptseite der Software. Über „Zurück" lassen sich alle Schritte weiterhin erreichen.</p>
    <div class="ci-foot"><button class="ci-btn ghost" onclick="window.__ciBack(7)">← Zurück</button><div class="spacer"></div><button class="ci-btn" onclick="return window.__ciFinishWizard()">Fallbeginn abschließen &amp; zur Hauptseite ✓</button></div>
  </div>`);
}
window.__ciToFinish=function(){ciSaveDraft();S.step=8;renderStep();};
// ---------- Navigation ----------
window.__ciBack=function(step){S.step=step;renderStep();};
function renderStep(){try{window.__ogRelease&&window.__ogRelease();}catch(_e){}const R=[renderBase,renderUpload,renderOcr,renderAi,renderReview,renderFolders,renderDocs,renderDocCycle,renderFinish];R[S.step]&&R[S.step]();}
window.__ciGoReview=function(){S.step=4;renderReview();};
window.__ciSaveAndClose=async function(){if(await window.__ciSaveNow()===false)return false;window.__ciClose();return true;};
window.__ciClose=function(){try{window.__docInline&&window.__docInline.restore();}catch(_e){}S._docOpen=null;const ov=document.getElementById('ciOverlay');if(ov)ov.classList.remove('ci-open');try{if(typeof goStart==='function')goStart();}catch(_e){}};
// Optionales prefill-Objekt (z. B. aus dem Posteingang „Neuen Fall anlegen" im Lokal-Modus):
// {firstName,lastName,birthDate(YYYY-MM-DD),fileNumber,courtName,startDate}. Nur nicht-leere Werte
// werden übernommen; der Aufruf ohne Argument (Sidebar-Button) bleibt unverändert.
window.openCaseIntake=function(prefill){try{window.__docInline?.restore();}catch(_e){}S._docOpen=null;S.step=0;S.files=[];S.ocr=[];S.ocrDone=false;S.extract=null;S.applyFlags={};S.docPlan=[];S.bankCheck={};S.urkIndex=null;S.urkFiled=false;S.folderPlan=null;S.nsaRemoved=false;S.maxStep=0;S.targetMode='new';S.targetCaseId='';S.legalDeadlineMode='suggest';S.draftId='';S.fileNames=[];S.base={firstName:'',lastName:'',birthDate:'',fileNumber:'',courtName:'',startDate:''};if(prefill&&typeof prefill==='object'){['firstName','lastName','birthDate','fileNumber','courtName','startDate'].forEach(k=>{if(prefill[k])S.base[k]=String(prefill[k]);});if(prefill.legalDeadlineMode)S.legalDeadlineMode=String(prefill.legalDeadlineMode);}renderBase();};
/* ===== Gespeicherte Läufe erscheinen NUR auf den Modul-Startseiten von Intake/Outtake
   (Container #ciSavedInline via __ciRenderSavedInline). Auf der Stammdaten-Seite gehören sie NICHT
   hin (Nutzerbug 2026-07-18): der frühere renderCaseReview-Wrapper ist entfernt. __ciRenderStartList
   bleibt nur als harmloser Aufräumer für die vorhandenen Refresh-Aufrufe (Speichern/Löschen). */
window.__ciRenderStartList=function(){
  const box=document.getElementById('ciStartList');if(box)box.remove();
};

function triggerHTML(){return `<button type="button" class="service-accounts-btn no-print" data-caseintake-menu onclick="window.openCaseIntake()"><span style="display:flex;align-items:center;gap:9px"><span class="nav-icon-svg"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12h14"/></svg></span><span>Fallbeginn (Intake)</span></span><span class="ai-status-indicator" data-caseintake-count title="Offene Fallbeginn-Läufe" style="margin-left:auto">•</span></button>`}
function install(){document.querySelectorAll('.sidebar-bottom').forEach(box=>{if(box.querySelector('[data-caseintake-menu]'))return;box.insertAdjacentHTML('beforeend',triggerHTML())})}
/* Indikator (Nutzerwunsch): Anzahl OFFENER Fallbeginn-Läufe (status≠abgeschlossen); 0 = neutral. */
async function refreshIntakeIndicator(){
  let open=0;
  try{const list=await ciStoreLoad();open=(Array.isArray(list)?list:[]).filter(e=>e&&e.status!=='abgeschlossen').length;}catch(_e){open=0;}
  document.querySelectorAll('[data-caseintake-count]').forEach(el=>{
    el.className='ai-status-indicator';
    el.textContent=open?String(open):'•';
    el.title=open?(open+(open===1?' offener Fallbeginn-Lauf':' offene Fallbeginn-Läufe')):'Keine offenen Fallbeginn-Läufe';
  });
}
window.__refreshIntakeIndicator=refreshIntakeIndicator;
/* __ciRenderStartList wird bei JEDEM Speichern/Löschen von Intake UND Outtake aufgerufen -
   ein Wrap hält damit beide Indikatoren sofort aktuell. */
const _ciRenderStartListBaseInd=window.__ciRenderStartList;
window.__ciRenderStartList=function(){
  try{if(typeof _ciRenderStartListBaseInd==='function')_ciRenderStartListBaseInd.apply(this,arguments);}catch(_e){}
  try{refreshIntakeIndicator();}catch(_e){}
  try{if(typeof window.__refreshOuttakeIndicator==='function')window.__refreshOuttakeIndicator();}catch(_e){}
};
window.addEventListener('appLoginReady',install);
window.addEventListener('appLoginReady',()=>setTimeout(refreshIntakeIndicator,900));
setTimeout(install,800);
setTimeout(refreshIntakeIndicator,1300);
setInterval(refreshIntakeIndicator,20000);
})();
