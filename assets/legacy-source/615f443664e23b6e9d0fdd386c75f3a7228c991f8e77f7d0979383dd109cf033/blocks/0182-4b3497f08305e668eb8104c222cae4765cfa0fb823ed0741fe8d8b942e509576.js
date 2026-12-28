
(()=>{
'use strict';

function clonePlain(value){
  try{
    return structuredClone(value);
  }catch(_error){
    return JSON.parse(JSON.stringify(value));
  }
}

function safeFilePart(value){
  return String(value||'Dokument')
    .replace(/[<>:"/\\|?*\x00-\x1F]/g,'-')
    .replace(/\s+/g,' ')
    .trim() || 'Dokument';
}

function currentDocumentSnapshot(reportId, entry=null){
  const report=state?.reports?.[reportId] || null;
  const definition=(typeof REPORTS!=='undefined' && Array.isArray(REPORTS))
    ? REPORTS.find(item=>item.id===reportId)
    : null;

  return {
    format:'Betreuungsbuero-Dokumentexport',
    formatVersion:1,
    generatedAt:new Date().toISOString(),
    exportHistoryId:entry?.id||'',
    exportCreatedAt:entry?.createdAt||'',
    reportId:reportId||'',
    documentTitle:entry?.documentTitle||definition?.title||reportId||'Dokument',
    export:{
      mode:entry?.exportMode||'',
      filename:entry?.filename||'',
      recipient:entry?.recipient||'',
      recipientEmail:entry?.recipientEmail||'',
      recipientFax:entry?.recipientFax||'',
      subject:entry?.subject||'',
      body:entry?.body||'',
      pages:entry?.pages||null,
      parts:clonePlain(entry?.parts||[]),
      status:entry?.status||'',
      channel:entry?.channel||'',
      preparedChannel:entry?.preparedChannel||'',
      sentAt:entry?.sentAt||'',
      note:entry?.note||''
    },
    caseData:clonePlain(state?.caseData||{}),
    document:clonePlain(report||{fields:{},meta:{}}),
    documentOptions:clonePlain(state?.ui?.documentOptions?.[reportId]||{}),
    exportOptions:clonePlain(state?.ui?.exportOptions?.[reportId]||{})
  };
}

function snapshotForEntry(entry){
  if(entry?.documentJsonSnapshot){
    return clonePlain(entry.documentJsonSnapshot);
  }
  return currentDocumentSnapshot(entry?.reportId||'',entry);
}

function downloadJsonObject(data, filename){
  const text=JSON.stringify(data,null,2);
  const blob=new Blob([text],{type:'application/json;charset=utf-8'});
  const url=URL.createObjectURL(blob);
  const link=document.createElement('a');
  link.href=url;
  link.download=filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),10000);
}

window.phase4DownloadDocumentJson=function(id){
  const entry=typeof phase4Find==='function' ? phase4Find(id) : null;
  if(!entry){
    toast('Der Historieneintrag wurde nicht gefunden.');
    return;
  }

  const snapshot=snapshotForEntry(entry);
  const base=safeFilePart(
    String(entry.filename||entry.documentTitle||'Dokument')
      .replace(/\.pdf$/i,'')
  );
  downloadJsonObject(snapshot,`${base}.json`);
  toast('Dokument-JSON wurde heruntergeladen.');
};

/* ---------------------------------------------------------------------------
   V1.59.3 - Zusammenfuehrung mehrerer Exporte desselben Vorgangs
   (Nutzerentscheidung 2026-07-27, woertlich: "Wenn der Inhalt und Empfaenger des
   Freidokuments gleich ist, dann ist es ein Vorgang, ansonsten mehrere!")

   INHALT GLEICH heisst: der Feldsatz des Dokument-Schnappschusses ist gleich, wenn man
   ihn stabil macht - Schluessel alphabetisch sortiert, leere Felder (undefined, null,
   Leerstring, reine Leerzeichen, leere Listen/Objekte) weggelassen, Mehrfach-Leerzeichen
   zusammengezogen, Zahlen als Text. Die Reihenfolge der Felder spielt damit keine Rolle,
   und ein Feld, das einmal leer und einmal gar nicht vorhanden ist, macht keinen
   Unterschied. Bei Tabellenfeldern bleibt die Zeilenreihenfolge erhalten; nur leere
   Zeilen am Ende fallen weg (die Vorlagen legen dort Blankozeilen an).

   EMPFAENGER GLEICH heisst: recipient, recipientEmail (beide getrimmt, kleingeschrieben,
   Leerzeichen zusammengezogen) und recipientFax (nur Ziffern und +) stimmen ueberein.
   --------------------------------------------------------------------------- */
function vorgangWert(v){
  if(v===undefined||v===null)return null;
  if(Array.isArray(v)){
    const liste=v.map(vorgangWert);
    while(liste.length&&liste[liste.length-1]===null)liste.pop();
    return liste.length?liste:null;
  }
  if(typeof v==='object'){
    const o={};
    Object.keys(v).sort().forEach(k=>{const w=vorgangWert(v[k]);if(w!==null)o[k]=w});
    return Object.keys(o).length?o:null;
  }
  if(typeof v==='boolean')return v;
  if(typeof v==='number')return Number.isFinite(v)?String(v):null;
  const s=String(v).replace(/\s+/g,' ').trim();
  return s===''?null:s;
}
function vorgangFeldsatz(entry){
  const dok=(entry&&entry.documentJsonSnapshot&&entry.documentJsonSnapshot.document)||{};
  const felder=dok.fields||{};
  const o={};
  Object.keys(felder).sort().forEach(k=>{
    const f=felder[k];
    const roh=(f&&typeof f==='object'&&'value' in f)?f.value:f;
    const w=vorgangWert(roh);
    if(w!==null)o[k]=w;
  });
  return JSON.stringify(o);
}
function vorgangEmpfaenger(entry){
  const norm=v=>String(v==null?'':v).replace(/\s+/g,' ').trim().toLowerCase();
  const fax=String((entry&&entry.recipientFax)||'').replace(/[^0-9+]/g,'');
  return [norm(entry&&entry.recipient),norm(entry&&entry.recipientEmail),fax].join('|');
}
/* >>> DIE Vergleichsbedingung. Sie steht absichtlich an genau EINER Stelle, damit sie
       leicht geaendert werden kann - etwa auf "bei nicht versendeten Eintraegen gewinnt
       immer die letzte Fassung, der Empfaenger bleibt das Unterscheidungsmerkmal"
       (dann faellt schlicht der Feldsatz-Vergleich in der letzten Zeile weg). <<< */
function vorgangIstDerselbe(neu,alt){
  if(!neu||!alt)return false;
  if(String(alt.reportId||'')!==String(neu.reportId||''))return false;
  if(alt.sentAt||['sent','printed','cancelled'].includes(String(alt.status||'')))return false;
  if(vorgangEmpfaenger(alt)!==vorgangEmpfaenger(neu))return false;
  return vorgangFeldsatz(alt)===vorgangFeldsatz(neu);
}
function vorgangZusammenfuehren(neu){
  try{
    if(!neu||neu.__buero)return null;
    if(typeof phase4History!=='function')return null;
    const liste=phase4History();
    if(!Array.isArray(liste))return null;
    const platz=liste.indexOf(neu);
    if(platz<0)return null;
    const alt=liste.find(x=>x&&x!==neu&&vorgangIstDerselbe(neu,x));
    if(!alt)return null;
    /* den offenen Vorgang fortschreiben statt einen zweiten anzulegen */
    alt.documentJsonSnapshot=neu.documentJsonSnapshot;
    if(alt.documentJsonSnapshot){
      alt.documentJsonSnapshot.exportHistoryId=alt.id;
      alt.documentJsonSnapshot.exportCreatedAt=alt.createdAt;
    }
    alt.exportMode=neu.exportMode;
    alt.filename=neu.filename;
    alt.subject=neu.subject;
    alt.body=neu.body;
    alt.pages=neu.pages;
    alt.parts=neu.parts;
    if(neu.documentTitle)alt.documentTitle=neu.documentTitle;
    alt.updatedAt=new Date().toISOString();
    if(typeof phase4Event==='function')phase4Event(alt,'created','Erneut exportiert – gleicher Inhalt, gleicher Empfänger');
    liste.splice(platz,1);
    try{phase4CurrentHistoryId=alt.id}catch(_e){}
    try{window.phase4CurrentHistoryId=alt.id}catch(_e){}
    saveState();
    return alt;
  }catch(error){
    console.warn('Vorgaenge konnten nicht zusammengefuehrt werden.',error);
    return null;
  }
}
window.__vorgangIstDerselbe=vorgangIstDerselbe;
window.__vorgangFeldsatz=vorgangFeldsatz;
window.__vorgangEmpfaenger=vorgangEmpfaenger;

/* Neue Historieneinträge erhalten einen unveränderlichen Dokument-Snapshot. */
const previousCreateHistory=window.phase4CreateHistory;
if(typeof previousCreateHistory==='function'){
  window.phase4CreateHistory=function(eo,d,result){
    const entry=previousCreateHistory.apply(this,arguments);
    try{
      entry.documentJsonSnapshot=currentDocumentSnapshot(entry.reportId,entry);
      entry.updatedAt=new Date().toISOString();
      saveState();
    }catch(error){
      console.warn('Dokument-JSON-Snapshot konnte nicht gespeichert werden.',error);
    }
    /* Der Schnappschuss muss stehen, bevor verglichen werden kann - deshalb erst hier. */
    const zusammengefuehrt=vorgangZusammenfuehren(entry);
    return zusammengefuehrt||entry;
  };
  try{phase4CreateHistory=window.phase4CreateHistory}catch(_error){}
}

/* Historienrenderer zentral erweitern, ohne Filter- und Statuslogik zu verändern. */
const previousHistoryHtml=window.phase4HistoryHTML;
if(typeof previousHistoryHtml==='function'){
  window.phase4HistoryHTML=function(){
    const rendered=previousHistoryHtml.apply(this,arguments);
    if(!rendered || !rendered.includes('phase4-history-actions'))return rendered;

    return rendered.replace(
      /(<div class="phase4-history-actions">)([\s\S]*?)(<button class="danger" onclick="phase4Delete\('([^']+)'\)">Löschen<\/button>)/g,
      (_all,open,actions,deleteButton,id)=>
        `${open}${actions}<div class="phase4-actions-right"><button class="phase4-json-button" onclick="phase4DownloadDocumentJson('${id}')">JSON herunterladen</button>${deleteButton}</div>`
    );
  };
  try{phase4HistoryHTML=window.phase4HistoryHTML}catch(_error){}
}

/* Bereits geöffnete Historie nachladen, falls dieses Skript später initialisiert wird. */
if(document.getElementById('phase4HistoryList') && typeof phase4RefreshHistory==='function'){
  phase4RefreshHistory();
}

document.title=document.title.replace(/v1\.57\.\d+\b/,'v1.57.70');
console.info('Version 1.57.68: KI-Excel-Option neu gestaltet und Dokument-JSON zur Exporthistorie ergänzt.');
})();
