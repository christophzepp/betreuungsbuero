
/* Plan Abschnitt AM: Ordnergenerator - schlägt für den aktuell geöffneten Fall die verbindliche
   13-teilige Registerstruktur 00–12 vor. Unterordner entstehen erst mit der ersten Datei;
   die Struktur bleibt vollständig editierbar (hinzufügen/umbenennen/löschen auf beliebiger Ebene),
   optional per KI-Vorschlag erweiterbar, Export als ZIP mit leeren, korrekt benannten Ordnern
   (Platzhalterdatei je Blattordner statt Directory-only-ZIP-Einträgen - Letzteres hat in dieser
   Codebase keinen Präzedenzfall und ist über Entpacker-Programme hinweg nicht zuverlässig genug,
   siehe Planungsnotiz). Taxonomie und "immer anlegen"-Platzhalter stammen aus zwei übereinstimmenden
   Quellen: 38 echten Fallordnern sowie der Referenz-Excel "260103 Betreuungsorganisation.xlsx"
   (Blatt "Organisation", Abschnitt "1. Ordnerstruktur"). */
(function(){
'use strict';

let ogIdCounter=1;
function ogUid(){return 'og'+(ogIdCounter++)+'_'+Math.random().toString(36).slice(2,8)}
function ogYear(){return String(new Date().getFullYear())}
function ogNode(name,origin,sourceRef){return {id:ogUid(),name,children:[],origin,sourceRef:sourceRef||null}}
function ogAddChild(parent,name,origin,sourceRef){const n=ogNode(name,origin,sourceRef);parent.children.push(n);return n}
function ogRoleText(c){return norm([c.role,c.institution].filter(Boolean).join(' '))}

/* Rollenbasierte Kontakt-Zuordnung je Kategorie - fügt für jeden Kontakt, dessen Rolle/Institution
   auf `re` matcht und dessen Institutionsname noch nicht durch `excludeNames` (z.B. bereits als
   generischer Platzhalter abgedeckt) oder einen bereits hinzugefügten gleichnamigen Ordner
   abgedeckt ist, einen eigenen Unterordner hinzu. */

function ogBuildBaseline(dIn){
  // Verbindlich sind ausschließlich die Register 00–12. Sämtliche Fach-Unterordner werden
  // bedarfsgerecht mit der ersten Datei erzeugt und deshalb hier nicht vorab angelegt.
  void dIn;
  const root={id:'root',name:'',children:[],origin:'template',sourceRef:null};
  [
    '00 - Eingang',
    '01 - Stammdaten',
    '02 - Kerndokumente',
    '03 - Behörden & Gerichte',
    '04 - Gesundheit & Pflege',
    '05 - Finanzen',
    '06 - Versicherungen',
    '07 - Arbeit & Alltagsstruktur',
    '08 - Unterkunft & Aufenthalt',
    '09 - Persönliches',
    '10 - Berichte & Rechnungslegung',
    '11 - Betreuungsführung',
    '12 - Abschluss & Herausgabe'
  ].forEach(name=>ogAddChild(root,name,'template'));
  return root;
}

function ogEnsurePlan(){
  if(ogPlanOverride)return ogPlanOverride;
  state.ui=state.ui||{};
  if(!state.ui.folderPlan)state.ui.folderPlan=ogBuildBaseline();
  return state.ui.folderPlan;
}
function ogFindNode(node,id){
  if(node.id===id)return node;
  for(const c of node.children){const f=ogFindNode(c,id);if(f)return f}
  return null;
}
function ogFindParent(node,id,parent){
  if(node.id===id)return parent;
  for(const c of node.children){const f=ogFindParent(c,id,node);if(f)return f}
  return null;
}

/* Einbettung im Fallintake (2026-07-18): Host-Element + Plan-/Daten-Override, damit derselbe
   editierbare Baum im Wizard-Schritt statt im Modal arbeiten kann. */
let ogHost=null,ogPlanOverride=null,ogDataOverride=null;
let ogAiSuggestions=[],ogAiLoading=false,ogCollapsed={},ogSelected=new Set(),ogDragId=null;

function ogIsSelfOrDescendant(node,id){
  if(node.id===id)return true;
  return node.children.some(c=>ogIsSelfOrDescendant(c,id));
}
function ogCollectIdsWithChildren(node,out){
  if(node.children.length){if(node.id!=='root')out.push(node.id);node.children.forEach(c=>ogCollectIdsWithChildren(c,out))}
  return out;
}
function ogCollectAllIds(node,out){
  if(node.id!=='root')out.push(node.id);
  node.children.forEach(c=>ogCollectAllIds(c,out));
  return out;
}

window.__ogToggleSelect=function(id){
  if(ogSelected.has(id))ogSelected.delete(id);else ogSelected.add(id);
  renderOrdnergeneratorModal();
};
window.__ogSelectAll=function(){
  const plan=ogEnsurePlan();
  ogCollectAllIds(plan,[]).forEach(id=>ogSelected.add(id));
  renderOrdnergeneratorModal();
};
window.__ogSelectNone=function(){
  ogSelected.clear();
  renderOrdnergeneratorModal();
};
window.__ogDeleteSelected=function(){
  if(!ogSelected.size)return;
  if(!confirm(`${ogSelected.size} ausgewählte(n) Ordner (inkl. aller Unterordner) wirklich löschen?`))return;
  const plan=ogEnsurePlan();
  (function prune(node){
    node.children=node.children.filter(c=>!ogSelected.has(c.id));
    node.children.forEach(prune);
  })(plan);
  ogSelected.clear();
  saveState();renderOrdnergeneratorModal();
  toast('Ausgewählte Ordner wurden gelöscht.');
};
window.__ogExpandAll=function(){
  const plan=ogEnsurePlan();
  ogCollectIdsWithChildren(plan,[]).forEach(id=>{ogCollapsed[id]=false});
  renderOrdnergeneratorModal();
};
window.__ogCollapseAll=function(){
  const plan=ogEnsurePlan();
  ogCollectIdsWithChildren(plan,[]).forEach(id=>{ogCollapsed[id]=true});
  renderOrdnergeneratorModal();
};
window.__ogMoveSibling=function(id,dir){
  const plan=ogEnsurePlan(),parent=ogFindParent(plan,id,null);
  if(!parent)return;
  const idx=parent.children.findIndex(c=>c.id===id);
  const newIdx=idx+dir;
  if(idx<0||newIdx<0||newIdx>=parent.children.length)return;
  const [node]=parent.children.splice(idx,1);
  parent.children.splice(newIdx,0,node);
  saveState();renderOrdnergeneratorModal();
};
window.__ogDragStart=function(id,ev){
  ogDragId=id;
  if(ev?.dataTransfer){ev.dataTransfer.effectAllowed='move';try{ev.dataTransfer.setData('text/plain',id)}catch(_e){}}
};
window.__ogDragOverRow=function(id,ev){
  ev.preventDefault();
  if(ev.currentTarget)ev.currentTarget.classList.add('og-drag-over');
};
window.__ogDragLeaveRow=function(ev){
  if(ev.currentTarget)ev.currentTarget.classList.remove('og-drag-over');
};
window.__ogDropOnRow=function(targetId,ev){
  ev.preventDefault();
  if(ev.currentTarget)ev.currentTarget.classList.remove('og-drag-over');
  const dragId=ogDragId;ogDragId=null;
  if(!dragId||dragId===targetId)return;
  const plan=ogEnsurePlan();
  const dragged=ogFindNode(plan,dragId),targetNode=ogFindNode(plan,targetId);
  if(!dragged||!targetNode)return;
  if(ogIsSelfOrDescendant(dragged,targetId)){toast('Ein Ordner kann nicht in sich selbst oder einen eigenen Unterordner verschoben werden.');return}
  const oldParent=ogFindParent(plan,dragId,null);
  if(!oldParent)return;
  oldParent.children=oldParent.children.filter(c=>c.id!==dragId);
  targetNode.children.push(dragged);
  ogCollapsed[targetId]=false;
  saveState();renderOrdnergeneratorModal();
  toast(`„${dragged.name}" wurde nach „${targetNode.name}" verschoben.`);
};
window.__ogDragOverTree=function(ev){
  if(!ogDragId)return;
  ev.preventDefault();
  if(ev.target===ev.currentTarget)ev.currentTarget.classList.add('og-drag-over-root');
};
window.__ogDragLeaveTree=function(ev){
  if(ev.target===ev.currentTarget)ev.currentTarget.classList.remove('og-drag-over-root');
};
window.__ogDropOnTree=function(ev){
  ev.preventDefault();
  ev.currentTarget.classList.remove('og-drag-over-root');
  if(ev.target!==ev.currentTarget)return; // wurde bereits von einer Zeilen-Drop-Zone behandelt
  const dragId=ogDragId;ogDragId=null;
  if(!dragId)return;
  const plan=ogEnsurePlan();
  const dragged=ogFindNode(plan,dragId);
  if(!dragged)return;
  const oldParent=ogFindParent(plan,dragId,null);
  if(!oldParent||oldParent.id==='root')return;
  oldParent.children=oldParent.children.filter(c=>c.id!==dragId);
  plan.children.push(dragged);
  saveState();renderOrdnergeneratorModal();
  toast(`„${dragged.name}" wurde auf die oberste Ebene verschoben.`);
};

window.__ogAddChild=function(parentId){
  const plan=ogEnsurePlan(),parent=ogFindNode(plan,parentId);
  if(!parent)return;
  const name=(prompt('Name des neuen Ordners:')||'').trim();
  if(!name)return;
  ogAddChild(parent,name,'manual');
  saveState();renderOrdnergeneratorModal();
};
window.__ogAddRoot=function(){
  const plan=ogEnsurePlan();
  const name=(prompt('Name der neuen Hauptkategorie:')||'').trim();
  if(!name)return;
  ogAddChild(plan,name,'manual');
  saveState();renderOrdnergeneratorModal();
};
window.__ogRename=function(id,value){
  const plan=ogEnsurePlan(),node=ogFindNode(plan,id);
  if(!node)return;
  node.name=(value||'').trim()||node.name;
  saveState();
};
window.__ogDelete=function(id){
  const plan=ogEnsurePlan(),node=ogFindNode(plan,id);
  if(!node)return;
  const parent=ogFindParent(plan,id,null);
  if(!parent)return;
  const isTopLevel=parent.id==='root',hasChildren=node.children.length>0;
  const msg=isTopLevel
    ?`Hauptkategorie „${node.name}" wirklich löschen${hasChildren?' (inkl. aller Unterordner)':''}?`
    :(hasChildren?`Ordner „${node.name}" und alle Unterordner wirklich löschen?`:`Ordner „${node.name}" wirklich löschen?`);
  if(!confirm(msg))return;
  parent.children=parent.children.filter(c=>c.id!==id);
  ogCollectAllIds(node,[]).concat(id).forEach(x=>ogSelected.delete(x));
  saveState();renderOrdnergeneratorModal();
};
window.__ogToggleCollapse=function(id){
  ogCollapsed[id]=!ogCollapsed[id];
  renderOrdnergeneratorModal();
};
window.__ogResetPlan=function(){
  if(!confirm('Systemvorschlag wirklich neu aufbauen? Alle eigenen Änderungen, übernommenen KI-Vorschläge und Umbenennungen an der aktuellen Ordnerstruktur gehen dabei verloren.'))return;
  state.ui=state.ui||{};
  state.ui.folderPlan=ogBuildBaseline();
  ogAiSuggestions=[];ogSelected.clear();ogCollapsed={};
  saveState();renderOrdnergeneratorModal();
  toast('Systemvorschlag wurde neu aufgebaut.');
};

function ogFlattenTree(node,path,out){
  if(node.id!=='root')out.push({id:node.id,label:(path?path+' > ':'')+node.name});
  const newPath=node.id==='root'?'':(path?path+' > ':'')+node.name;
  node.children.forEach(c=>ogFlattenTree(c,newPath,out));
}
function ogAiSchema(){
  return {type:'object',additionalProperties:false,required:['suggestions'],properties:{
    suggestions:{type:'array',items:{type:'object',additionalProperties:false,required:['parentId','folderName','reasoning'],properties:{
      parentId:{type:'string'},folderName:{type:'string'},reasoning:{type:'string'}
    }}}
  }};
}
function ogAiPrompt(plan){
  const d=ogDataOverride||state.caseData||{};
  const flat=[];ogFlattenTree(plan,'',flat);
  const context={
    aufgabenkreise:(d.care?.taskAreaDetails||[]).map(x=>x.name).filter(Boolean),
    unterkunftsart:d.accommodation?.type||'',
    banken:(d.banks||[]).map(b=>b.institution||b.bankName).filter(Boolean),
    versicherungen:(d.insurances||[]).map(i=>i.institution||i.type).filter(Boolean),
    leistungen:(d.benefits||[]).map(b=>b.provider||b.basis).filter(Boolean),
    kontakte:(d.contacts||[]).map(c=>({rolle:c.role||'',institution:c.institution||''})).filter(c=>c.rolle||c.institution)
  };
  return window.__aiTpl('og.system') + `${flat.map(f=>`${f.id}: ${f.label}`).join('\n')}\n\nFALLKONTEXT:\n${JSON.stringify(context)}\n\nGib je Vorschlag die id des übergeordneten Ordners an (parentId, aus der Liste oben, oder "root" für eine neue Hauptkategorie), den Ordnernamen und eine kurze Begründung.`;
}
let ogAiRequest=0;
window.__ogRequestAiSuggestions=async function(){
  const c=ensureAIConfig();
  if(!aiProviderKeyConfigured(c.provider)){showAISettings();toast('Bitte zuerst die KI-Direktverbindung konfigurieren.');return}
  const plan=ogEnsurePlan(),request=++ogAiRequest,caseKey=ogmKey(),mobile=ogmActive();
  const stillCurrent=()=>request===ogAiRequest&&plan===ogEnsurePlan()&&caseKey===ogmKey();
  const renderCurrent=()=>{if(!mobile||document.querySelector('#modal:not(.hidden) .mobile-folder-generator'))renderOrdnergeneratorModal()};
  ogAiLoading=true;renderOrdnergeneratorModal();
  try{window.__workToast&&window.__workToast.start('og-ai',{title:'KI: Ordnergenerator',message:'KI-Vorschläge werden erstellt …',progress:.18});}catch(_e){}
  try{
    const obj=await providerCall(ogAiPrompt(plan),ogAiSchema(),c,[],'analysis',[]);
    if(!stillCurrent()){if(request===ogAiRequest){ogAiLoading=false;renderCurrent()}return;}
    const flat=[];ogFlattenTree(plan,'',flat);
    const validIds=new Set(flat.map(f=>f.id).concat(['root']));
    let hadUnknown=false;
    ogAiSuggestions=(obj.suggestions||[]).map(s=>{
      const known=validIds.has(s.parentId);
      if(!known)hadUnknown=true;
      return {id:ogUid(),parentId:known?s.parentId:'root',folderName:String(s.folderName||'').trim(),reasoning:String(s.reasoning||'').trim()};
    }).filter(s=>s.folderName);
    if(hadUnknown)toast('Einzelne KI-Vorschläge hatten eine unbekannte Zielposition und wurden der obersten Ebene zugeordnet.');
    if(!ogAiSuggestions.length)toast('Die KI hat keine zusätzlichen Ordner vorgeschlagen.');
    try{window.__workToast&&window.__workToast.success('og-ai',ogAiSuggestions.length?`${ogAiSuggestions.length} Vorschlag/Vorschläge erstellt.`:'Keine zusätzlichen Vorschläge erstellt.',{title:'KI: Ordnergenerator'});}catch(_e){}
  }catch(e){console.error(e);try{window.__workToast&&window.__workToast.error('og-ai','KI-Vorschlag fehlgeschlagen: '+(e.message||e),{title:'KI: Ordnergenerator'});}catch(_e){}toast('KI-Vorschlag fehlgeschlagen: '+(e.message||e),{type:'error'});}
  if(request===ogAiRequest){ogAiLoading=false;renderCurrent();}
};
window.__ogAcceptSuggestion=function(id){
  const s=ogAiSuggestions.find(x=>x.id===id);
  if(!s)return;
  const plan=ogEnsurePlan(),parent=ogFindNode(plan,s.parentId)||plan;
  ogAddChild(parent,s.folderName,'ai',{type:'ai'});
  ogAiSuggestions=ogAiSuggestions.filter(x=>x.id!==id);
  saveState();renderOrdnergeneratorModal();
};
window.__ogRejectSuggestion=function(id){
  ogAiSuggestions=ogAiSuggestions.filter(x=>x.id!==id);
  renderOrdnergeneratorModal();
};
window.__ogAcceptAllSuggestions=function(){
  const plan=ogEnsurePlan();
  ogAiSuggestions.forEach(s=>{
    const parent=ogFindNode(plan,s.parentId)||plan;
    ogAddChild(parent,s.folderName,'ai',{type:'ai'});
  });
  ogAiSuggestions=[];
  saveState();renderOrdnergeneratorModal();
};

function ogSanitizeSegment(name){return String(name||'Ordner').replace(/[\\/:*?"<>|]+/g,'-').trim()||'Ordner'}
function ogCollectLeafPaths(node,prefix,out){
  if(node.id==='root'){node.children.forEach(c=>ogCollectLeafPaths(c,'',out));return}
  const path=prefix?prefix+'/'+ogSanitizeSegment(node.name):ogSanitizeSegment(node.name);
  if(!node.children.length){out.push(path);return}
  node.children.forEach(c=>ogCollectLeafPaths(c,path,out));
}
window.__ogDownloadZip=function(){
  const plan=ogEnsurePlan();
  const leafPaths=[];ogCollectLeafPaths(plan,'',leafPaths);
  if(!leafPaths.length){toast('Es sind keine Ordner zum Exportieren vorhanden.');return}
  const placeholderText='Dieser Ordner wurde automatisch vom Ordnergenerator angelegt. Diese Datei kann gelöscht werden, sobald der Ordner Dokumente enthält.';
  const enc=new TextEncoder();
  const entries=leafPaths.map(p=>({name:`${p}/_Platzhalter.txt`,data:enc.encode(placeholderText)}));
  const stamp=new Date().toISOString().slice(0,10);
  const _ogP=state?.caseData?.person||{},_ogNV=(ogDataOverride&&ogDataOverride._nameHint)||[_ogP.lastName,_ogP.firstName].filter(Boolean).join(', ')||fullName()||'Fall',_ogAz=(ogDataOverride&&ogDataOverride._azHint!=null)?String(ogDataOverride._azHint).replace(/\//g,'_').trim():String(state?.caseData?.care?.fileNumber||'').replace(/\//g,'_').trim();
  const filename=`${fileTimestamp()} Ordnerstruktur ${_ogNV}${_ogAz?` (${_ogAz})`:''}.zip`.replace(/[\\/:*?"<>|]+/g,' ').replace(/\s+/g,' ').trim();
  if(typeof window.downloadZip==='function'){window.downloadZip(entries,filename);}
  else if(typeof phase4ZipStore==='function'){
    const zip=phase4ZipStore(entries);
    const url=URL.createObjectURL(new Blob([zip],{type:'application/zip'}));
    const a=document.createElement('a');a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),3000);
  }else{toast('ZIP-Funktion ist nicht verfügbar.');return}
  toast('Ordnerstruktur wurde als ZIP heruntergeladen.');
};

/* D72: Fragt vor dem Uebernehmen nach, wenn im Fallordner schon etwas liegt. Bewusst mit konkreten
   Zahlen und mit der Klarstellung, was tatsaechlich passiert - "Warnung ohne Inhalt" hilft niemandem. */
function ogBestandFragen(ordnerDa,dateienDa,neuAnz){
  return new Promise(function(res){
    var alt=document.getElementById('ogUebernahmeFrage');if(alt)alt.remove();
    var ov=document.createElement('div');
    ov.id='ogUebernahmeFrage';
    ov.style.cssText='position:fixed;inset:0;background:#0006;z-index:100000;display:flex;align-items:center;justify-content:center';
    ov.innerHTML='<div style="background:#fff;border-radius:12px;padding:18px 20px;width:min(560px,92vw);box-shadow:0 20px 70px #0004;font-size:13px;line-height:1.5">'
      +'<h3 style="margin:0 0 10px;color:#a4442c;font-size:16px">Der Fallordner ist nicht leer</h3>'
      +'<p style="margin:0 0 10px">Im Datei-Explorer dieses Falls liegen bereits <b>'+ordnerDa+' Ordner</b> und <b>'+dateienDa+' Datei(en)</b>.</p>'
      +'<p style="margin:0 0 10px;background:#eef6ff;border:1px solid #cfe2f5;border-radius:8px;padding:9px 11px">Beim &Uuml;bernehmen werden <b>nur fehlende Ordner erg&auml;nzt</b>. Vorhandene Ordner, alle Dateien und deren Inhalte bleiben unver&auml;ndert &ndash; es wird nichts &uuml;berschrieben und nichts gel&ouml;scht.</p>'
      +'<p style="margin:0 0 14px;color:#5a6b7a">Zu beachten: Wenn deine vorhandenen Ordner anders hei&szlig;en als die im Vorschlag, entstehen zus&auml;tzliche Ordner nebeneinander. Der Vorschlag umfasst '+neuAnz+' Ordnerpfad(e).</p>'
      +'<div style="display:flex;gap:8px;justify-content:flex-end">'
      +'<button type="button" id="ogUeNein" style="border:1px solid #bdd0df;background:#fff;color:#1f4e79;border-radius:7px;padding:7px 14px;cursor:pointer;font-family:inherit;font-size:13px">Abbrechen</button>'
      +'<button type="button" id="ogUeJa" style="border:0;background:#1f4e79;color:#fff;border-radius:7px;padding:7px 14px;cursor:pointer;font-family:inherit;font-size:13px">Struktur &uuml;bernehmen</button>'
      +'</div></div>';
    document.body.appendChild(ov);
    var fertig=function(v){try{ov.remove();}catch(_e){}res(v);};
    ov.addEventListener('mousedown',function(e){if(e.target===ov)fertig(false);});
    ov.querySelector('#ogUeNein').onclick=function(){fertig(false);};
    ov.querySelector('#ogUeJa').onclick=function(){fertig(true);};
  });
}

/* D72: Legt die Struktur im Dokumentenspeicher des offenen Falls an. */
window.__ogInDateiExplorer=async function(){
  var plan=ogEnsurePlan();
  var paths=[];ogCollectLeafPaths(plan,'',paths);
  if(!paths.length){toast('Es sind keine Ordner zum Übernehmen vorhanden.');return}
  var caseId=String(window.__activeServerCaseId||'');
  if(!caseId){toast('Dafür muss der Fall auf dem Server geöffnet sein (im Lokalmodus gibt es keinen Datei-Explorer).');return}
  var bestand;
  try{
    var r=await fetch('/api/documents/tree?area=case&caseId='+encodeURIComponent(caseId),{credentials:'same-origin'});
    if(!r.ok)throw new Error('Status '+r.status);
    bestand=await r.json();
  }catch(e){toast('Der Datei-Explorer ist nicht erreichbar: '+(e&&e.message||e));return}
  var ordnerDa=(bestand.folders||[]).length;
  var zaehler=bestand.fileCounts||{};
  var dateienDa=Object.keys(zaehler).reduce(function(s,k){return s+(Number(zaehler[k])||0);},0);
  if(ordnerDa||dateienDa){
    var weiter=await ogBestandFragen(ordnerDa,dateienDa,paths.length);
    if(!weiter){toast('Übernahme abgebrochen – im Datei-Explorer wurde nichts verändert.');return}
  }
  try{
    var a=await fetch('/api/documents/folders/bulk',{method:'POST',credentials:'same-origin',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({area:'case',caseId:caseId,paths:paths})});
    if(!a.ok){var tx='';try{tx=(await a.json()).error||'';}catch(_e){}throw new Error(tx||('Status '+a.status));}
    var j=await a.json(),neu=Number(j.created||0);
    toast(neu?(neu+' Ordner im Datei-Explorer angelegt.'):'Alle Ordner der Struktur waren bereits vorhanden – nichts verändert.');
    try{if(typeof window.__dokReload==='function')window.__dokReload();}catch(_e){}
  }catch(e){toast('Übernahme fehlgeschlagen: '+(e&&e.message||e));}
};

function ogOriginBadge(origin){
  const map={template:'Standard',data:'Fall',ai:'KI',manual:'Eigen'};
  return `<span class="og-badge og-badge-${origin}">${esc(map[origin]||'Eigen')}</span>`;
}
function ogNodeRowHTML(node,depth,siblingCount,index){
  const collapsed=!!ogCollapsed[node.id],hasChildren=node.children.length>0;
  const caret=hasChildren?`<button type="button" class="og-caret" onclick="window.__ogToggleCollapse('${node.id}')" title="${collapsed?'Aufklappen':'Zuklappen'}">${collapsed?'▸':'▾'}</button>`:'<span class="og-caret-spacer"></span>';
  const checked=ogSelected.has(node.id)?' checked':'';
  const checkbox=`<input type="checkbox" class="og-checkbox" title="Zur Mehrfachauswahl hinzufügen" ${checked} onchange="window.__ogToggleSelect('${node.id}')">`;
  const moveBtns=`<span class="og-move-btns"><button type="button" class="og-move-btn" title="Nach oben verschieben" onclick="window.__ogMoveSibling('${node.id}',-1)" ${index<=0?'disabled':''}>▲</button><button type="button" class="og-move-btn" title="Nach unten verschieben" onclick="window.__ogMoveSibling('${node.id}',1)" ${index>=siblingCount-1?'disabled':''}>▼</button></span>`;
  const row=`<div class="og-row${ogSelected.has(node.id)?' og-selected':''}" style="padding-left:${depth*20}px;--mcw-folder-indent:${Math.min(depth,4)*8}px" draggable="true" ondragstart="window.__ogDragStart('${node.id}',event)" ondragover="window.__ogDragOverRow('${node.id}',event)" ondragleave="window.__ogDragLeaveRow(event)" ondrop="window.__ogDropOnRow('${node.id}',event)">${checkbox}${moveBtns}${caret}${ogOriginBadge(node.origin)}<input class="og-name-input" value="${escAttr(node.name)}" onchange="window.__ogRename('${node.id}',this.value)"><span class="og-row-actions">${ogPlanOverride?`<button type="button" class="btn light og-btn-sm mcw-folder-move" onclick="window.__ogMobileMove('${node.id}')">Verschieben</button>`:''}<button type="button" class="btn light og-btn-sm" onclick="window.__ogAddChild('${node.id}')">+ Unterordner</button><button type="button" class="btn danger og-btn-sm" onclick="window.__ogDelete('${node.id}')">Löschen</button></span></div>`;
  const childrenHTML=(!collapsed&&hasChildren)?node.children.map((c,i)=>ogNodeRowHTML(c,depth+1,node.children.length,i)).join(''):'';
  return row+childrenHTML;
}

function ordnergeneratorModalHTML(){
  if(!ogPlanOverride&&!state?.ui?.caseLoaded){
    return `<p class="status-line">Kein Fall geöffnet. Bitte zuerst einen Fall öffnen, um eine Ordnerstruktur vorzuschlagen.</p>`;
  }
  const plan=ogEnsurePlan();
  const treeHTML=plan.children.map((c,i)=>ogNodeRowHTML(c,0,plan.children.length,i)).join('');
  const suggestionsHTML=ogAiLoading
    ?`<div class="status-line">KI-Vorschläge werden erstellt. Der Fortschritt wird unten rechts angezeigt.</div>`
    :(ogAiSuggestions.length?`<div class="og-ai-suggestions"><h4>KI-Vorschläge</h4>${ogAiSuggestions.map(s=>{
        const parentNode=ogFindNode(plan,s.parentId);
        const parentLabel=(parentNode&&parentNode.id!=='root')?parentNode.name:'Neue Hauptkategorie';
        return `<div class="og-ai-suggestion-row"><div><strong>${esc(s.folderName)}</strong><small>unter „${esc(parentLabel)}" · ${esc(s.reasoning)}</small></div><div class="og-row-actions"><button type="button" class="btn og-btn-sm" onclick="window.__ogAcceptSuggestion('${s.id}')">Übernehmen</button><button type="button" class="btn light og-btn-sm" onclick="window.__ogRejectSuggestion('${s.id}')">Verwerfen</button></div></div>`;
      }).join('')}<div class="button-row" style="margin-top:8px"><button type="button" class="btn light" onclick="window.__ogAcceptAllSuggestions()">Alle übernehmen</button></div></div>`:'');
  const selCount=ogSelected.size;
  return `<p class="status-line">Vorschlag für <strong>${esc(ogDataOverride?ogDataOverride._nameHint||'diesen Fall':fullName()||'diesen Fall')}</strong>. Ordner können einzeln hinzugefügt, umbenannt, verschoben (Pfeile oder Ziehen &amp; Ablegen auf einen anderen Ordner) oder gelöscht werden.</p><div class="button-row" style="margin-bottom:10px"><button type="button" class="btn secondary" onclick="window.__ogResetPlan()">Systemvorschlag zurücksetzen</button><button type="button" class="btn light" onclick="window.__ogRequestAiSuggestions()">KI-Vorschlag anfordern</button></div><div class="og-tree-toolbar"><div class="button-row"><button type="button" class="btn light og-btn-sm" onclick="window.__ogExpandAll()">Alle aufklappen</button><button type="button" class="btn light og-btn-sm" onclick="window.__ogCollapseAll()">Alle zuklappen</button></div><div class="button-row"><button type="button" class="btn light og-btn-sm" onclick="window.__ogSelectAll()">Alle auswählen</button><button type="button" class="btn light og-btn-sm" onclick="window.__ogSelectNone()">Auswahl aufheben</button><button type="button" class="btn danger og-btn-sm" onclick="window.__ogDeleteSelected()" ${selCount?'':'disabled'}>Ausgewählte löschen (${selCount})</button></div></div><div class="og-tree" ondragover="window.__ogDragOverTree(event)" ondragleave="window.__ogDragLeaveTree(event)" ondrop="window.__ogDropOnTree(event)">${treeHTML}</div><div class="button-row" style="margin-top:8px"><button type="button" class="btn light" onclick="window.__ogAddRoot()">+ Neue Hauptkategorie</button></div>${suggestionsHTML}${ogPlanOverride?'':`<div class="button-row og-footer" style="margin-top:16px;justify-content:space-between;align-items:center"><button type="button" class="btn" onclick="window.__ogDownloadZip()">Ordnerstruktur als ZIP herunterladen</button><button type="button" class="btn secondary" style="margin-left:8px" title="Legt die Ordner dieser Struktur im Datei-Explorer des Falls an. Vorhandene Ordner und Dateien bleiben unveraendert." onclick="window.__ogInDateiExplorer()">Ordnerstruktur in Datei-Explorer &uuml;bernehmen</button><button type="button" class="btn secondary" onclick="closeModal()">Schließen</button></div>`}`;
}
/* Mobile Ordnerplanung uses the same tree, exports and KI proposals as the desktop. */
const OGM={parent:'root',id:'',screen:'list',query:'',search:false,origin:'all',select:false,scroll:0,all:false,guard:null,view:null,busy:false,caseKey:''};
const ogmActive=()=>!!window.__mobileUI&&document.documentElement.classList.contains('mobile-online-active')&&!ogHost;
const ogmNode=(tag,cls,text)=>window.__mobileUI.node(tag,cls,text);
const ogmButton=(label,run,extra={})=>window.__mobileUI.button({label,onClick:run,...extra});
const ogmKey=()=>String(window.__activeServerCaseId||demoOffenerOgCase());
function demoOffenerOgCase(){try{return window.caseIdentityOf(state)||''}catch(_e){return ''}}
function ogmCanEdit(){return !window.__mwReadOnly&&(typeof permissionValue!=='function'||permissionValue(window.__currentUser,'editCases'));}
function ogmPath(id){const out=[];let n=ogFindNode(ogEnsurePlan(),id);while(n&&n.id!=='root'){out.unshift(n.name);n=ogFindParent(ogEnsurePlan(),n.id,null)}return out.join(' / ')}
function ogmSaveScroll(){if(OGM.view?.root.isConnected&&OGM.screen==='list')OGM.scroll=OGM.view.content.scrollTop;}
function ogmGo(screen,id){ogmSaveScroll();OGM.screen=screen;OGM.id=id||'';ogmRender();}
function ogmRun(run){if(OGM.busy)return;const root=OGM.view?.root;OGM.busy=true;root?.querySelectorAll('button').forEach(b=>b.disabled=true);Promise.resolve(run()).catch(e=>toast(e.message||'Aktion fehlgeschlagen.')).finally(()=>{OGM.busy=false;if(root?.isConnected&&OGM.screen!=='form')ogmRender()});}
function ogmRows(){const plan=ogEnsurePlan(),parent=ogFindNode(plan,OGM.parent)||plan;let rows=parent.children;const q=OGM.query.trim().toLocaleLowerCase('de');if(OGM.all||q||OGM.origin!=='all'){rows=[];(function walk(n){n.children.forEach(c=>{rows.push(c);walk(c)})})(plan)}return rows.filter(n=>(!q||ogmPath(n.id).toLocaleLowerCase('de').includes(q))&&(OGM.origin==='all'||n.origin===OGM.origin));}
function ogmMount(config){const v=window.__mobileUI.createView(config);OGM.view=window.__mobileUI.mount('folder-generator',v,'mobile-folder-generator');return v;}
function ogmRender(){
 if(!ogmActive())return;
 if(OGM.screen==='form'&&OGM.guard?.active())return;
 const key=ogmKey();if(OGM.caseKey!==key){OGM.caseKey=key;OGM.parent='root';OGM.id='';OGM.screen='list';OGM.query='';ogSelected.clear();}
 const ui=window.__mobileUI,body=ogmNode('div','morg-content');
 if(!state?.ui?.caseLoaded){body.append(ogmNode('p','morg-notice','Bitte zuerst einen Fall öffnen.'));ogmMount({title:'Ordnergenerator',subtitle:'Kein Fall geöffnet',body});return;}
 const plan=ogEnsurePlan();
 if(OGM.screen==='detail'&&!ogFindNode(plan,OGM.id))OGM.screen='list';
 if(OGM.screen==='detail'){
  const n=ogFindNode(plan,OGM.id),parent=ogFindParent(plan,n.id,null),position=parent.children.indexOf(n),edit=ogmCanEdit();
  body.append(ogmNode('h3','morg-title',n.name),ui.section('Ordner',[['Pfad',ogmPath(n.id)],['Herkunft',({template:'Systemvorschlag',data:'Falldaten',ai:'KI-Vorschlag',manual:'Eigener Ordner'})[n.origin]||n.origin],['Unterordner',String(n.children.length)],['Position',(position+1)+' von '+parent.children.length]]));
  if(n.children.length)body.append(ogmButton('Unterordner anzeigen',()=>{OGM.parent=n.id;OGM.query='';OGM.origin='all';OGM.all=false;OGM.scroll=0;ogmGo('list')},{icon:'folder'}));
  ogmMount({kind:'detail',title:'Ordner',subtitle:fullName()||'Aktueller Fall',onBack:()=>ogmGo('list'),body,footer:edit?[{label:'Bearbeiten',icon:'edit',onClick:()=>ogmForm(n.id)},{label:'Unterordner',icon:'plus',onClick:()=>ogmForm('',n.id)},{label:'Mehr',icon:'more',onClick:()=>ogmItemMenu(n.id)}]:[]});return;
 }
 OGM.screen='list';const parent=ogFindNode(plan,OGM.parent)||plan;OGM.parent=parent.id;
 const v=ogmMount({title:'Ordnergenerator',subtitle:fullName()||'Aktueller Fall',onBack:parent.id!=='root'?()=>{OGM.parent=ogFindParent(plan,parent.id,null)?.id||'root';OGM.scroll=0;ogmRender()}:undefined,actions:[{label:'Ordner suchen',icon:'search',iconOnly:true,onClick:()=>{OGM.search=!OGM.search;ogmRender();OGM.view.root.querySelector('input[type=search]')?.focus()}},{label:'Ordner filtern',icon:'filter',iconOnly:true,onClick:ogmFilter},{label:'Ordneraktionen',icon:'more',iconOnly:true,onClick:ogmMenu}],body,footer:ogmCanEdit()?[{label:parent.id==='root'?'Neue Hauptkategorie':'Neuer Unterordner',icon:'plus',onClick:()=>ogmForm('',parent.id)}]:[]});
 if(OGM.search||OGM.query){const search=ogmNode('input');search.type='search';search.placeholder='Ordner oder Pfad suchen';search.setAttribute('aria-label','Ordner durchsuchen');search.value=OGM.query;search.oninput=()=>{OGM.query=search.value;OGM.scroll=0;fill()};body.append(search)}
 const path=ogmNode('div','morg-context',parent.id==='root'?'Ordnerstruktur':ogmPath(parent.id));body.append(path);
 const notice=ogmNode('p','morg-notice','Änderungen betreffen den Strukturvorschlag. Die Übernahme in den Datei-Explorer erfolgt über „Ordneraktionen“.');body.append(notice);
 if(ogAiLoading)body.append(ogmNode('p','morg-notice','KI-Vorschläge werden erstellt …'));
 if(ogAiSuggestions.length)body.append(ogmButton(ogAiSuggestions.length+' KI-Vorschläge prüfen',ogmSuggestions,{icon:'spark'}));
 const count=ogmNode('div','morg-count'),rows=ogmNode('div','morg-rows');body.append(count,rows);
 function fill(){const items=ogmRows();rows.replaceChildren();count.textContent=items.length+' Ordner'+(OGM.select?' · '+ogSelected.size+' ausgewählt':'');
  if(!items.length)rows.append(ogmNode('p','morg-empty','Keine Ordner in dieser Auswahl.'));
  for(const n of items){const row=ogmNode('div','morg-row');if(OGM.select){const cb=ogmNode('input');cb.type='checkbox';cb.checked=ogSelected.has(n.id);cb.setAttribute('aria-label',n.name+' auswählen');cb.onchange=()=>{cb.checked?ogSelected.add(n.id):ogSelected.delete(n.id);count.textContent=items.length+' Ordner · '+ogSelected.size+' ausgewählt';selectionFooter()};row.append(cb)}
   const b=ogmNode('button','morg-row-main');b.type='button';b.dataset.ogFolder=n.id;b.setAttribute('aria-label','Details: '+n.name);b.append(ogmNode('strong','',n.name),ogmNode('small','',((OGM.all||OGM.query||OGM.origin!=='all')?ogmPath(n.id)+' · ':'')+n.children.length+' Unterordner · '+(({template:'Standard',manual:'Eigen',ai:'KI',data:'Fall'})[n.origin]||'Eigen')));b.onclick=()=>ogmGo('detail',n.id);row.append(b);
   if(n.children.length){const enter=ogmButton('Unterordner von '+n.name,()=>{ogmSaveScroll();OGM.parent=n.id;OGM.query='';OGM.origin='all';OGM.all=false;OGM.scroll=0;ogmRender()},{icon:'arrow',iconOnly:true});row.append(enter)}rows.append(row);
  }selectionFooter();
 }
 function selectionFooter(){if(!OGM.select)return;v.root.classList.remove('mobile-list-create');v.actionBar.hidden=false;const del=ogmButton('Löschen ('+ogSelected.size+')',()=>ogmRun(()=>window.__ogDeleteSelected()),{icon:'trash'});del.disabled=!ogSelected.size;v.actionBar.replaceChildren(ogmButton('Fertig',()=>{OGM.select=false;ogSelected.clear();ogmRender()},{icon:'check'}),del);}
 fill();v.content.scrollTop=OGM.scroll;v.content.onscroll=()=>{OGM.scroll=v.content.scrollTop};
}
function ogmFilter(){const ui=window.__mobileUI,body=ogmNode('div'),d={origin:OGM.origin};const select=ui.field(body,'Herkunft',[['all','Alle Ordner'],['template','Systemvorschlag'],['manual','Eigene Ordner'],['ai','KI-Vorschläge'],['data','Falldaten']],d.origin,v=>d.origin=v);ui.openFilter({title:'Ordner filtern',content:body,onReset:()=>{select.value=d.origin='all'},onApply:()=>{OGM.origin=d.origin;OGM.scroll=0;ogmRender()}});}
function ogmMenu(){window.__mobileUI.openSheet('Ordneraktionen',body=>{body.classList.add('mobile-module-menu');const add=(label,fn)=>body.append(ogmButton(label,()=>{window.__mobileUI.closeSheet();fn()}));
 add('Ordnerstruktur als ZIP herunterladen',()=>ogmRun(()=>window.__ogDownloadZip()));
 if(ogmCanEdit()){add('In Datei-Explorer übernehmen',()=>ogmRun(()=>window.__ogInDateiExplorer()));add('Neue Hauptkategorie',()=>ogmForm('','root'));add('Ordner auswählen',()=>{OGM.select=true;ogmRender()});add('Alle Treffer auswählen',()=>{OGM.select=true;ogmRows().forEach(n=>ogSelected.add(n.id));ogmRender()});add('Auswahl aufheben',()=>{ogSelected.clear();ogmRender()});add('KI-Vorschläge anfordern',()=>ogmRun(()=>window.__ogRequestAiSuggestions()));if(ogAiSuggestions.length)add('KI-Vorschläge prüfen',ogmSuggestions);add('Systemvorschlag zurücksetzen',()=>ogmRun(()=>window.__ogResetPlan()));}
 add(OGM.all?'Nach Ordnerebenen anzeigen':'Alle Ordner anzeigen',()=>{OGM.all=!OGM.all;OGM.scroll=0;ogmGo('list')});
 add('Oberste Ordnerebene',()=>{OGM.parent='root';OGM.query='';OGM.origin='all';OGM.all=false;OGM.scroll=0;ogmGo('list')});
 });}
function ogmItemMenu(id){if(!ogmCanEdit())return;const n=ogFindNode(ogEnsurePlan(),id);if(!n)return;window.__mobileUI.openSheet('Ordneraktionen',body=>{body.classList.add('mobile-module-menu');const add=(text,fn,disabled=false)=>{const b=ogmButton(text,()=>{window.__mobileUI.closeSheet();fn()});b.disabled=disabled;body.append(b)};const p=ogFindParent(ogEnsurePlan(),id,null),i=p.children.indexOf(n);add('In anderen Ordner verschieben',()=>ogmMove(id));add('Nach oben verschieben',()=>window.__ogMoveSibling(id,-1),i===0);add('Nach unten verschieben',()=>window.__ogMoveSibling(id,1),i===p.children.length-1);add('Ordner löschen',()=>window.__ogDelete(id));});}
window.__ogMobileMove=ogmMove;
function ogmMove(id){const plan=ogEnsurePlan(),n=ogFindNode(plan,id),body=ogmNode('div'),options=[['root','Oberste Ebene']];(function walk(p){p.children.forEach(c=>{if(ogIsSelfOrDescendant(n,c.id))return;options.push([c.id,ogmPath(c.id)]);walk(c)})})(plan);let target=ogFindParent(plan,id,null)?.id||'root';window.__mobileUI.field(body,'Zielordner',options,target,v=>target=v);window.__mobileUI.openFilter({title:'Ordner verschieben',heading:'Ordner verschieben',content:body,applyLabel:'Verschieben',onApply:()=>{if(!ogmCanEdit())return false;const node=ogFindNode(ogEnsurePlan(),id),dest=ogFindNode(ogEnsurePlan(),target),parent=ogFindParent(ogEnsurePlan(),id,null);if(!node||!dest||!parent||ogIsSelfOrDescendant(node,target))throw new Error('Dieses Verschiebeziel ist nicht mehr verfügbar.');if(parent!==dest){parent.children=parent.children.filter(c=>c.id!==id);dest.children.push(node);saveState()}if(ogPlanOverride&&ogHost)renderOrdnergeneratorModal();else ogmRender();}});}
function ogmForm(id,parentId){if(!ogmCanEdit())return;const plan=ogEnsurePlan(),node=id?ogFindNode(plan,id):null,body=ogmNode('form','morg-form');if(id&&!node)return;const sourceKey=ogmKey(),original=node?JSON.stringify(node):'',previous={screen:OGM.screen,id:OGM.id};OGM.screen='form';const label=ogmNode('label','mobile-module-field','Ordnername'),input=ogmNode('input');input.value=node?.name||'';input.required=true;input.setAttribute('aria-label','Ordnername');label.append(input);body.append(label,ogmNode('p','morg-notice',node?ogmPath(id):'Unter '+(parentId==='root'?'Oberste Ebene':ogmPath(parentId))));
 const restore=()=>{OGM.screen=previous.screen;OGM.id=previous.id;ogmRender()};let guard;const cancel=()=>guard.leave(restore);const save=()=>{if(!body.reportValidity())return;if(sourceKey!==ogmKey())return toast('Der geöffnete Fall hat sich geändert. Bitte den Ordner erneut öffnen.');if(!ogmCanEdit())return;if(node){const live=ogFindNode(ogEnsurePlan(),id);if(!live||JSON.stringify(live)!==original)return toast('Dieser Ordner wurde zwischenzeitlich geändert. Bitte erneut öffnen.');const name=input.value.trim();if(!name)return;live.name=name;}else{const parent=ogFindNode(ogEnsurePlan(),parentId);if(!parent)return toast('Der Zielordner ist nicht mehr vorhanden.');if(!input.value.trim())return;ogAddChild(parent,input.value.trim(),'manual')}saveState();guard.release();restore();};
 const v=ogmMount({kind:'form',title:node?'Ordner bearbeiten':'Neuer Ordner',subtitle:'Noch nicht gespeichert',onBack:cancel,body,footer:[{label:'Abbrechen',onClick:cancel},{label:'Speichern',icon:'check',primary:true,onClick:save}]});guard=OGM.guard=window.__mobileUI.guardForm({root:v.root,discard:()=>{OGM.screen=previous.screen;OGM.id=previous.id}});body.onsubmit=e=>{e.preventDefault();save()};input.focus();}
function ogmSuggestions(){if(!ogmCanEdit())return;window.__mobileUI.openSheet('KI-Vorschläge',body=>{body.classList.add('mobile-module-menu');body.append(ogmNode('p','morg-notice','Vorschläge werden erst nach Ihrer Übernahme Teil der Ordnerstruktur.'));const redraw=()=>{window.__mobileUI.closeSheet();ogmRender();if(ogAiSuggestions.length)ogmSuggestions()};for(const s of ogAiSuggestions){const card=ogmNode('section','morg-proposal');card.append(ogmNode('h3','',s.folderName),ogmNode('p','',ogmPath(s.parentId)||'Oberste Ebene'),ogmNode('p','',s.reasoning));const actions=ogmNode('div','morg-pair');actions.append(ogmButton('Übernehmen: '+s.folderName,()=>{window.__ogAcceptSuggestion(s.id);redraw()}),ogmButton('Verwerfen: '+s.folderName,()=>{window.__ogRejectSuggestion(s.id);redraw()}));card.append(actions);body.append(card)}if(ogAiSuggestions.length)body.append(ogmButton('Alle Vorschläge übernehmen',()=>{window.__ogAcceptAllSuggestions();redraw()},{primary:true}));});}

let ogmLastMobile=false;
new MutationObserver(()=>{const active=ogmActive();if(active===ogmLastMobile)return;ogmLastMobile=active;requestAnimationFrame(()=>{const modal=document.getElementById('modal');if(!modal||modal.classList.contains('hidden')||OGM.guard?.active())return;if(modal.querySelector('.mobile-folder-generator')&&!active){delete modal.dataset.mobileView;delete modal.dataset.mobileViewProfile;renderOrdnergeneratorModal()}else if(active&&document.getElementById('modalTitle').textContent==='Ordnergenerator')ogmRender()})}).observe(document.documentElement,{attributes:true,attributeFilter:['class']});

function renderOrdnergeneratorModal(){
  if(ogHost){
    if(document.contains(ogHost)){ogHost.innerHTML=ordnergeneratorModalHTML();return;}
    ogHost=null;ogPlanOverride=null;ogDataOverride=null;
  }
  if(ogmActive())return ogmRender();
  document.getElementById('modalTitle').textContent='Ordnergenerator';
  document.getElementById('modalBody').innerHTML=ordnergeneratorModalHTML();
}
window.openOrdnergeneratorModal=function(){
  OGM.guard?.release();OGM.screen='list';OGM.id='';
  ogAiRequest++;ogAiSuggestions=[];ogAiLoading=false;ogSelected.clear();ogDragId=null;
  document.getElementById('modal').classList.remove('hidden');
  renderOrdnergeneratorModal();
};

/* ===== Exporte für die Fallintake-Einbettung (2026-07-18) ===== */
window.__ogUsePlan=function(plan,host,dataLike){ogPlanOverride=plan||null;ogHost=host||null;ogDataOverride=dataLike||null;if(ogPlanOverride&&ogHost)renderOrdnergeneratorModal();};
window.__ogRelease=function(){ogPlanOverride=null;ogHost=null;ogDataOverride=null;};
window.__ogBaselineFrom=function(d){return ogBuildBaseline(d||{});};
window.__ogLeafPathsOf=function(plan){const out=[];ogCollectLeafPaths(plan,'',out);return out;};
window.__ogAllPathsOf=function(plan){const out=[];(function walk(n,pre){if(n.id!=='root'){const p=pre?pre+'/'+ogSanitizeSegment(n.name):ogSanitizeSegment(n.name);out.push(p);(n.children||[]).forEach(c=>walk(c,p));}else (n.children||[]).forEach(c=>walk(c,''));})(plan,'');return out;};
window.__ogSanitizeSeg=ogSanitizeSegment;
window.__ogMakeNode=function(name,origin){return ogNode(String(name||'').trim()||'Ordner',origin||'ai');};

function ordnergeneratorTriggerHTML(){
  return `<button type="button" class="service-accounts-btn no-print" data-ordnergenerator-menu onclick="window.openOrdnergeneratorModal()"><span style="display:flex;align-items:center;gap:9px"><span class="nav-icon-svg"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path></svg></span><span>Ordnergenerator</span></span></button>`;
}
function installOrdnergeneratorMenu(){
  document.querySelectorAll('.sidebar-bottom').forEach(box=>{
    if(box.querySelector('[data-ordnergenerator-menu]'))return;
    box.insertAdjacentHTML('beforeend',ordnergeneratorTriggerHTML());
  });
}
window.addEventListener('appLoginReady',()=>{
  installOrdnergeneratorMenu();
});

})();
