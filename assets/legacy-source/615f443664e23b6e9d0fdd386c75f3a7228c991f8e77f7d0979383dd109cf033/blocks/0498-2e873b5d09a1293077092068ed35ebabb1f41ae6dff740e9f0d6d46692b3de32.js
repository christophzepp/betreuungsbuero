(()=>{
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Production adapters: canonical tasks, linked originals and actual mailbox schedules.
let root=null,items=[],sources=[],cases=[['all','Alle Fälle']],busy=false,epoch=0,loadFailure='',mailFailure='';
function localDateKey(value){const d=new Date(value);return Number.isFinite(d.getTime())?`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`:''}
const $=s=>root?.querySelector(s),localToday=()=>localDateKey(new Date());let TODAY=localToday();
const active=()=>root?.isConnected&&!document.getElementById('modal')?.classList.contains('hidden');
const icons=()=>{};
const paths={'refresh-cw':'M20 7a9 9 0 0 0-15-1L2 9M2 3v6h6M4 17a9 9 0 0 0 15 1l3-3M16 15h6v6','rotate-ccw':'M3 10a9 9 0 1 1 1 8M3 3v7h7',history:'M3 12a9 9 0 1 0 3-7M3 3v6h6M12 7v5l3 2',plus:'M12 5v14M5 12h14',search:'M21 21l-5-5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0',x:'M6 6l12 12M18 6L6 18',check:'M5 12l4 4L19 6','chevron-down':'M6 9l6 6 6-6','chevron-right':'m9 5 7 7-7 7','arrow-left':'M20 12H4m6-6-6 6 6 6','arrow-up-right':'M6 18L18 6M6 6h12v12',flag:'M4 22V3m0 0c6-5 10 5 16 0v12c-6 5-10-5-16 0',mail:'M3 5h18v14H3zM3 6l9 7 9-7',inbox:'M3 3h18v18H3zM3 14h5l2 3h4l2-3h5',folder:'M3 7V4h6l3 3h9v13H3z','file-text':'M14 2H4v20h16V8zM14 2v6h6M8 12h8M8 16h6',pencil:'m4 16 12-12 4 4-12 12-5 1z','trash-2':'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7',link:'m10 14 4-4M8 16l-2 2a4 4 0 0 1-6-6l5-5a4 4 0 0 1 6 0M16 8l2-2a4 4 0 0 1 6 6l-5 5a4 4 0 0 1-6 0','calendar-days':'M3 5h18v16H3zM7 2v6M17 2v6M3 10h18M7 14h2m3 0h2m3 0h1','sliders-horizontal':'M3 6h5m4 0h9M3 12h11m4 0h3M3 18h3m4 0h11M8 3v6M14 9v6M6 15v6',layers:'m12 2 10 6-10 6L2 8zM2 12l10 6 10-6M2 16l10 6 10-6','circle-alert':'M12 8v5m0 3h.01M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0','circle-check':'m7 12 3 3 7-7M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',route:'M5 4h14v6H5v10h14','layout-dashboard':'M3 3h7v7H3zM14 3h7v11h-7zM3 14h7v7H3zM14 18h7v3h-7z','notebook-pen':'M5 3h14v18H5zM2 7h5M2 12h5M2 17h5M10 8h5M10 12h5'};
const icon=n=>`<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[n]||paths[n.includes('calendar')?'calendar-days':n.includes('folder')?'folder':n==='git-branch'?'route':'history']}"/></svg>`;
async function api(url,method='GET',body){const response=await fetch('/api/mailbox'+url,{method,credentials:'same-origin',...(body?{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||'E-Mail-Wiedervorlagen konnten nicht geladen werden.');return data}
function originFor(t){const key=String(t.sourceModule||'')+' '+String(t.sourceType||'');return /goalDecisionPlanning|planning|wish|goal/i.test(key)?'planning':/intake|fallbeginn/i.test(key)?'intake':/document|explorer/i.test(key)?'files':/inbox/i.test(key)?'inbox':/mail/i.test(key)?'email':'case'}
function sourceKey(t){return JSON.stringify([String(t.caseId||''),String(t.sourceType||''),String(t.sourceId||t.sourceRef||t.id)])}
function isFollowup(t,deadlineIds=[]){return window.__todoItemType(t)==='followup'&&!deadlineIds.includes(String(t.id))&&!/^(frist|deadline|deadlines)$/i.test(t.sourceType||'')&&!/^(deadlines|fristen)$/i.test(t.sourceModule||'')&&!/^Erinnerung vor Fristablauf\s*:/i.test(t.title||'')}
let loadPromise=null;
function load(){if(loadPromise)return loadPromise;loadPromise=loadData().finally(()=>{loadPromise=null});return loadPromise}
async function loadData(){
 TODAY=localToday();
 await window.__calLoadConnections?.();
 const data=await window.__caseOverview.workspaceData();
 cases=[['all','Alle Fälle'],...data.cases.map(c=>[String(c.id),c.label])];
 const candidates=data.sources.map(s=>({id:sourceKey({caseId:s.caseId,sourceType:s.kind,sourceId:s.raw?.id||s.id}),ref:s.id,nativeId:String(s.raw?.id||s.id),type:s.kind,caseId:String(s.caseId||''),origin:originFor({sourceType:s.kind,sourceModule:s.kind==='planning'?'goalDecisionPlanning':''}),kind:s.kind==='document'||s.kind==='inbox'?'document':s.kind==='planning'?'planning':s.kind==='mail'&&s.raw?.accountId&&s.raw?.uid&&window.__appMode==='online'&&!window.__demoModus?'email':'note',name:s.title,folder:String(s.body||'').slice(0,240),raw:s.raw||{},available:true}));
 for(const c of data.cases){for(const contact of window.__abContactsForCase?.(c.id)||[])candidates.push({id:sourceKey({caseId:c.id,sourceType:'contact',sourceId:contact.id}),ref:'contact:'+contact.id,nativeId:contact.id,type:'contact',caseId:String(c.id),origin:'case',kind:'note',name:contact.institution||[contact.firstName,contact.lastName].filter(Boolean).join(' '),folder:'Adressbuch',raw:contact,available:true});}
 if(candidates.some(s=>!s.caseId))cases.push(['','Ohne Fallzuordnung']);
 const byKey=new Map(candidates.map(s=>[s.id,s]));sources=[...byKey.values()];items=[];
 const seen=new Set();
 for(const t of data.todos.filter(t=>isFollowup(t,data.deadlineTodoIds)&&window.__calTodoSourceVisible?.(t)!==false)){
  if(seen.has(String(t.id)))continue;seen.add(String(t.id));
  const records=cases.filter(c=>c[0]&&c[0]!=='all').map(c=>({id:c[0],label:c[1]})),matches=t.caseId?[]:records.filter(c=>window.__caseRefMatches?.(t,c.id,c.label,records));
  const cid=String(t.caseId||(matches.length===1?matches[0].id:''));if(!cases.some(c=>c[0]===cid))cases.push([cid,t.caseLabel||'Ohne Fallzuordnung']);
  let s=sources.find(s=>s.caseId===cid&&(t.sourceRef&&s.ref===t.sourceRef||t.sourceId&&s.nativeId===String(t.sourceId)&&(s.type===t.sourceType||s.origin==='planning'&&originFor(t)==='planning')));
  if(!s){s={id:sourceKey({...t,caseId:cid}),caseId:cid,nativeId:String(t.sourceId||''),type:t.sourceType||'',ref:t.sourceRef||'',origin:originFor(t),kind:t.sourceType==='document'?'document':'note',name:String(t.title||'Wiedervorlage').replace(/^Wiedervorlage:\s*/i,''),folder:'Verknüpfter Ursprung',raw:t,available:false};if(!byKey.has(s.id)){sources.push(s);byKey.set(s.id,s)}}
  if(s.kind==='email'){s={...s,id:s.id+':task',kind:'note'};sources.push(s)}
  items.push({id:'todo:'+t.id,nativeId:String(t.id),sourceId:s.id,accountLabel:window.__calTodoSourceLabel?.(t)||'',title:String(t.title||'Wiedervorlage').replace(/^Wiedervorlage:\s*/i,''),date:String(t.dueAt||'').slice(0,10),priority:t.priority||'normal',note:t.description||'',status:t.done?'done':'open',raw:t});
 }
 mailFailure='';
 if(window.__appMode==='online'&&!window.__demoModus){try{
  const {snoozes=[]}=await api('/snoozes');
  for(const m of snoozes){const d=new Date(m.wakeAt),id='mail:'+m.id;const match=candidates.find(s=>s.raw.accountId===m.accountId&&s.raw.messageId===m.messageId);const cid=m.caseId||match?.caseId||'';if(!cases.some(c=>c[0]===cid))cases.push([cid,m.caseLabel||'Ohne Fallzuordnung']);
   sources.push({id,caseId:cid,kind:'email',origin:'email',name:m.subject||'E-Mail ohne Betreff',folder:'E-Mail · Zurückgestellt',raw:m,available:true});
   items.push({id,nativeId:m.id,sourceId:id,title:m.subject||'E-Mail ohne Betreff',date:localDateKey(d),time:Number.isFinite(d.getTime())?d.toTimeString().slice(0,5):'',priority:'normal',note:m.attempts?'Die letzte Rückholung ist fehlgeschlagen. Der Server versucht es erneut.':'',status:'open',raw:m,mail:true});
  }
 }catch(e){mailFailure=e.message}}
 loadFailure='';renderMini();
}
function hasChanged(a,b){return ['title','description','dueAt','done','priority','caseId','sourceId','sourceRef','sourceType','sourceModule','itemType','recurrenceRule'].some(k=>String(a?.[k]??'')!==String(b?.[k]??''))}
async function fresh(x){if(x.mail)return;const current=(await window.__todoItemsAll({strict:true})).find(t=>String(t.id)===x.nativeId);if(!current)throw new Error('Diese Wiedervorlage wurde inzwischen entfernt. Bitte die Liste aktualisieren.');if(hasChanged(current,x.raw))throw new Error('Diese Wiedervorlage wurde inzwischen geändert. Bitte erst aktualisieren.');return current}
async function run(work){if(busy)return;busy=true;root?.setAttribute('aria-busy','true');root?.querySelectorAll('button,input,select,textarea').forEach(b=>{if(!b.disabled){b.dataset.wvBusy='1';b.disabled=true}});try{await work()}catch(e){if(active()){const field=$('#wv-form-error');if(field)error(e.message);else notice(e.message,false,'error')}else window.toast?.(e.message)}finally{busy=false;root?.removeAttribute('aria-busy');root?.querySelectorAll('[data-wv-busy]').forEach(b=>{delete b.dataset.wvBusy;b.disabled=false});}}
function payload(d,s){return {title:'Wiedervorlage: '+d.title.trim(),description:d.note.trim(),dueAt:d.date+'T00:00:00',priority:d.priority,itemType:'followup',caseId:s.caseId,caseLabel:label(cases,s.caseId),...(d.id?{}:{done:false,source:'Wiedervorlagen · '+label(origins,s.origin),sourceModule:s.origin==='planning'?'goalDecisionPlanning':'case-overview',sourceType:s.type,sourceId:s.nativeId,sourceRef:s.ref,linkedActionKind:'followup',followupKind:'followup'})}}
function validDate(v){return /^\d{4}-\d{2}-\d{2}$/.test(v)&&!isNaN(new Date(v+'T12:00:00'))&&new Date(v+'T12:00:00').getDate()===Number(v.slice(-2))}
async function save(){const d=state.draft,s=sources.find(s=>s.id===d.sourceId&&s.caseId===d.caseId);if(!s)return error('Bitte ein Dokument oder einen bestehenden Vorgang auswählen.');if(!d.title.trim())return error('Bitte einen Titel eingeben.');if(!validDate(d.date))return error('Bitte ein gültiges Wiedervorlagedatum auswählen.');if(s.kind==='email')return d.id?postponeSave():createMail(d,s);
 const existing=items.find(x=>x.sourceId===s.id&&x.status==='open'&&x.id!==d.id);if(existing){error('Für dieses Original gibt es bereits eine offene Wiedervorlage.');$('#wv-form-error').insertAdjacentHTML('beforeend',btn('existing','Vorhandene Wiedervorlage öffnen'));return}
 return run(async()=>{const old=items.find(x=>x.id===d.id);if(old)await fresh(old);else{const current=await window.__todoItemsAll({strict:true});if(current.some(t=>!t.done&&isFollowup(t)&&sourceKey(t)===s.id))throw new Error('Für dieses Original wurde inzwischen eine Wiedervorlage angelegt. Bitte aktualisieren.')}
 const saved=old?await window.__todoUpdateItem(old.nativeId,payload(d,s)):await window.__todoCreateItem(payload(d,s));state.undo=old?{id:saved.id,before:old.raw,after:saved}:null;state.selected='todo:'+saved.id;state.dirty=false;await load();go('detail');notice('Wiedervorlage gespeichert.',!!state.undo);changed();});}
async function postponeSave(){const x=items.find(x=>x.id===state.selected),d=state.draft;if(!validDate(d.date)||d.date<TODAY)return error('Bitte heute oder ein späteres Datum wählen.');return run(async()=>{if(x.mail){const time=new Date(d.date+'T'+(d.time||'09:00')+':00');if(!Number.isFinite(+time)||time<=new Date())throw new Error('Bitte einen zukünftigen Zeitpunkt wählen.');await api('/snoozes/'+encodeURIComponent(x.nativeId),'PATCH',{wakeAt:time.toISOString()});state.undo=null;}else{await fresh(x);const saved=await window.__todoUpdateItem(x.nativeId,{dueAt:d.date+'T00:00:00',done:false});state.undo={id:x.nativeId,before:x.raw,after:saved};}state.dirty=false;await load();go('detail');notice('Wiedervorlage verschoben.',!!state.undo);changed()})}
async function complete(){const x=items.find(x=>x.id===state.selected);return run(async()=>{if(x.mail){await api('/snoozes/'+encodeURIComponent(x.nativeId)+'/wake','POST');state.undo=null;state.selected='';await load();go('list');notice('E-Mail in den Posteingang zurückgeholt.');}else{await fresh(x);const saved=await window.__todoSetDone(x.nativeId,x.status!=='done'),next=x.status!=='done'&&!saved.done?saved.dueAt:null;state.undo={id:x.nativeId,before:x.raw,after:saved};await load();go('detail');notice(next?'Nächste Wiedervorlage am '+date(next.slice(0,10))+'.':saved.done?'Wiedervorlage erledigt.':'Wiedervorlage wieder geöffnet.',true);}changed()})}
async function remove(){const x=items.find(x=>x.id===state.selected);return run(async()=>{if(x.mail)await api('/snoozes/'+encodeURIComponent(x.nativeId)+'/wake','POST');else{await fresh(x);await window.__todoRemoveItem(x.nativeId)}state.undo=null;state.selected='';await load();go('list');notice('Wiedervorlage entfernt. Das Original bleibt erhalten.');changed()})}
async function undo(){const u=state.undo;if(!u)return;return run(async()=>{const row=(await window.__todoItemsAll({strict:true})).find(t=>String(t.id)===String(u.id));if(!row||hasChanged(row,u.after))throw new Error('Der Eintrag wurde inzwischen geändert. Rückgängig ist nicht mehr möglich.');const patch={};for(const k of ['title','description','dueAt','done','priority','recurrenceRule'])patch[k]=u.before[k]??(k==='done'?false:k==='priority'?'normal':'');await window.__todoUpdateItem(u.id,patch);state.undo=null;await load();render();notice('Änderung rückgängig gemacht.');changed()})}
function changed(){document.dispatchEvent(new CustomEvent('betreuung:followups-changed'));window.__dokWvIndikator?.();window.__caseOverview?.refresh();}
async function openOriginal(){const x=items.find(x=>x.id===state.selected),s=src(x);return run(async()=>{if(x.mail){const m=await api('/snoozes/'+encodeURIComponent(x.nativeId)+'/source');await window.__mxOpenMsg(m.accountId,m.folder,m.uid)}else if(s.type==='contact'){let link;try{link=JSON.parse(x.raw.sourceRef||'{}').contactLink}catch(_){}await window.__abOpenContact(link?.contactId||s.nativeId,link?.scope==='office'?'':s.caseId);}else if(s.available)await window.__caseOverview.openSource(s.ref);else if(s.type==='document'&&s.nativeId)await window.__dokOpenCaseFile(s.caseId,s.nativeId);else throw new Error('Das Original ist nicht mehr verfügbar oder für diesen Fall nicht freigegeben. Die Wiedervorlage kann weiterhin bearbeitet werden.');})}
function moreOptions(){guarded(async()=>{const x=items.find(x=>x.id===state.selected);await window.openTodoFullView();await window.__todoShowEditForm(x.nativeId)})}

async function createMail(d,s){return run(async()=>{
 const m=s.raw,time=new Date(d.date+'T'+(d.time||'09:00')+':00');if(!Number.isFinite(+time)||time<=new Date())throw new Error('Bitte einen zukünftigen Zeitpunkt wählen.');
 let messageId=m.messageId;
 if(!messageId){const result=await api('/accounts/'+encodeURIComponent(m.accountId)+'/message?folder='+encodeURIComponent(m.folder||'INBOX')+'&uid='+encodeURIComponent(m.uid));messageId=result.message?.messageId;}
 if(!messageId)throw new Error('Diese E-Mail besitzt keine Message-ID und kann nicht zurückgestellt werden.');
 const result=await api('/accounts/'+encodeURIComponent(m.accountId)+'/snooze','POST',{folder:m.folder||'INBOX',uid:m.uid,messageId,subject:m.subject||s.name,wakeAt:time.toISOString()});
 state.dirty=false;state.undo=null;state.selected='mail:'+result.id;await load();go('detail');notice('E-Mail bis zum gewählten Zeitpunkt zurückgestellt.');changed();
})}

const origins=[['all','Alle Herkunftsorte','layers'],['files','Datei-Explorer','folder-open'],['inbox','Posteingang','inbox'],['email','E-Mail','mail'],['case','Fallübersicht','layout-dashboard'],['planning','Wünsche & Ziele','route'],['intake','Fallbeginn','folder-plus']];
const periods=[['all','Alle Zeiträume'],['overdue','Überfällig'],['today','Heute'],['week','Nächste 7 Tage'],['month','Nächste 30 Tage']];
const priorities=[['all','Alle Prioritäten'],['high','Hoch'],['normal','Normal'],['low','Niedrig']];

const workspaceShell=`<div class="wv-window">
    <header class="wv-header">
      <div class="wv-titlebar"><div><div class="wv-title"><span>${icon("history")}</span><h1>Wiedervorlagen</h1></div><p class="wv-subtitle">Dokumente und Vorgänge wieder aufgreifen.</p></div><div class="wv-header-actions"><button type="button" class="wv-primary" data-action="new" aria-label="Neue Wiedervorlage">${icon("plus")}<span class="wv-new-label">Neue Wiedervorlage</span><span class="wv-new-short" aria-hidden="true">Neu</span></button><button type="button" data-action="exit" class="wv-icon-button" title="Wiedervorlagen schließen" aria-label="Wiedervorlagen schließen">${icon("x")}</button></div></div>
      <div class="wv-searchbar"><label class="wv-search">${icon("search")}<input id="wv-search" type="search" aria-label="Wiedervorlagen durchsuchen" placeholder="Titel, Dokument, Notiz oder Fall suchen"></label><button type="button" class="wv-filter-button" data-action="filter" aria-label="Filter öffnen" aria-expanded="false" aria-controls="wv-detail-panel">${icon("sliders-horizontal")}<span class="wv-filter-label">Filter</span><span id="wv-filter-count"></span></button></div>
      <div id="wv-notice" class="wv-notice" role="status" aria-live="polite"></div>
    </header>
    <div class="wv-layout"><aside class="wv-sidebar" aria-label="Wiedervorlagen eingrenzen"></aside><main class="wv-list" aria-label="Wiedervorlagenliste"></main><section id="wv-detail-panel" class="wv-panel" aria-label="Wiedervorlage bearbeiten"></section></div>
    <footer class="wv-footer"><span id="wv-context">${icon("folder")}Alle Fälle</span><span>Mit dem Original verknüpft</span></footer>
  </div>`;
const defaults={scope:'all',origin:'all',period:'all',priority:'all'};
const state={...defaults,status:'open',query:'',sort:'date',page:'list',selected:'',draft:null,dirty:false,confirm:'',filter:null,sourceQuery:'',undo:null};
let pending=null;

const label=(a,k)=>a.find(x=>x[0]===k)?.[1]||k;
const src=x=>sources.find(s=>s.id===x.sourceId);
const kindName=s=>({document:'Dokument',email:'E-Mail',note:'Vorgang',planning:'Ziel'}[s.kind]);
const kindIcon=s=>({document:'file-text',email:'mail',note:'notebook-pen',planning:'route'}[s.kind]);
const date=v=>v?new Date(v+'T12:00:00').toLocaleDateString('de-DE',{day:'2-digit',month:'2-digit',year:'numeric'}):'Ohne Datum';
const plus=(v,n)=>{const d=new Date(v+'T12:00:00');d.setDate(d.getDate()+n);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`};
const delta=v=>Math.round((new Date(v+'T12:00:00')-new Date(TODAY+'T12:00:00'))/864e5);
const urgency=x=>!x.date?['next','Ohne Datum']:x.status==='done'?['done','Erledigt']:(!!x.date&&x.date<TODAY)?['overdue',`${Math.abs(delta(x.date))} ${delta(x.date)===-1?'Tag':'Tage'} überfällig`]:x.date===TODAY?['today','Heute']:['next',`In ${delta(x.date)} Tagen`];
const btn=(action,text,ico='',cls='',extra='')=>`<button type="button" data-action="${action}" class="${cls}" ${extra}>${ico?icon(ico):''}${text}</button>`;
const select=(name,title,options,value,mode='filter')=>`<label class="wv-field"><span>${title}</span><span class="wv-select-wrap"><select data-${mode}="${name}" aria-label="${title}">${options.map(([v,t])=>`<option value="${esc(v)}" ${v===value?'selected':''}>${esc(t)}</option>`).join('')}</select>${icon('chevron-down')}</span></label>`;
const input=(name,title,value,type='text',extra='')=>`<label class="wv-field"><span>${title}</span>${name==='title'?`<textarea class="wv-title-input" rows="2" data-draft="title" aria-label="${title}" ${extra}>${esc(value)}</textarea>`:`<input data-draft="${name}" aria-label="${title}" type="${type}" value="${esc(value)}" ${extra}>`}</label>`;
function matches(x,f=state){const s=src(x);if(!s)return false;return (f.scope==='all'||s.caseId===f.scope)&&(f.origin==='all'||s.origin===f.origin||s.also?.includes(f.origin))&&(f.priority==='all'||x.priority===f.priority)&&(f.status==='all'||x.status===f.status)&&(!f.query||[x.title,x.note,x.accountLabel,s.name,label(cases,s.caseId),label(origins,s.origin)].join(' ').toLocaleLowerCase('de').includes(f.query.toLocaleLowerCase('de')))&&(f.period==='all'||f.period==='overdue'&&(!!x.date&&x.date<TODAY)||f.period==='today'&&x.date===TODAY||f.period==='week'&&!!x.date&&x.date<=plus(TODAY,7)||f.period==='month'&&!!x.date&&x.date<=plus(TODAY,30))}
const filtered=(f=state)=>items.filter(x=>matches(x,f)).sort((a,b)=>state.sort==='title'?a.title.localeCompare(b.title,'de'):a.date.localeCompare(b.date)||(a.time||'').localeCompare(b.time||'')||a.title.localeCompare(b.title,'de'));
function notice(message,undo=false,kind='success'){$('#wv-notice').dataset.kind=kind;$('#wv-notice').innerHTML=`${icon(kind==='error'||kind==='warning'?'circle-alert':kind==='info'?'history':'circle-check')}<span>${esc(message)}</span>${undo?btn('undo','Rückgängig'):btn('dismiss','', 'x','wv-icon-button','aria-label="Meldung schließen"')}`;icons()}

function sidebar(){ $('.wv-sidebar').innerHTML=`<section><div class="wv-side-heading"><h3>Mein Überblick</h3>${btn('reset','','rotate-ccw','wv-icon-button wv-quiet','aria-label="Alle Filter zurücksetzen" title="Filter, Suche und Status zurücksetzen"')}</div>${select('scope','Fall auswählen',cases,state.scope,'side')}${select('period','Zeitraum',periods,state.period,'side')}${select('priority','Priorität',priorities,state.priority,'side')}</section><section><div class="wv-side-heading"><h3>Herkunft</h3></div><nav class="wv-sources" aria-label="Nach Herkunft filtern">${origins.map(([v,t,i])=>`<button type="button" data-origin="${v}" aria-pressed="${v===state.origin}">${icon(i)}<span>${t}</span><small>${items.filter(x=>matches(x,{...state,origin:v})).length}</small></button>`).join('')}</nav></section><section><div class="wv-side-note">${icon('link')}<span>Jede Wiedervorlage bleibt mit ihrem Original verknüpft.</span></div></section>` }
function chips(){return Object.entries(defaults).filter(([k,v])=>state[k]!==v).map(([k])=>`<button type="button" class="wv-chip" data-reset="${k}"><span>${esc(label({scope:cases,origin:origins,period:periods,priority:priorities}[k],state[k]))}</span>${icon('x')}</button>`).join('')}
function row(x){const s=src(x),[u,t]=urgency(x),expanded=state.page==='detail'&&state.selected===x.id;return `<article class="wv-row ${expanded?'wv-selected':''}" data-id="${esc(x.id)}"><span class="wv-row-icon ${u}">${icon(x.status==='done'?'check':kindIcon(s))}</span><div class="wv-row-main"><button type="button" class="wv-row-title" data-open="${esc(x.id)}" aria-expanded="${expanded}" aria-controls="wv-detail-panel">${esc(x.title)}</button><div><span class="wv-case">${esc(label(cases,s.caseId))}</span></div><div class="wv-origin">${icon(kindIcon(s))}<span>${esc(s.kind==='email'?'E-Mail · Zurück im Posteingang':label(origins,s.origin))}</span>${x.priority==='high'?'<span class="wv-badge high">Hohe Priorität</span>':''}</div>${x.accountLabel?`<div class="wv-origin"><span>${esc(x.accountLabel)}</span></div>`:''}</div><div class="wv-row-right"><time datetime="${x.date}">${x.date===TODAY?'Heute':date(x.date)}${x.time?' · '+x.time:''}</time>${u==='today'?'':`<span class="wv-badge ${u}">${t}</span>`}<button type="button" class="wv-icon-button wv-quiet" data-open="${esc(x.id)}" aria-expanded="${expanded}" aria-controls="wv-detail-panel" aria-label="Details ${expanded?'schließen':'öffnen'}: ${esc(x.title)}">${icon(expanded?'x':'chevron-right')}</button></div></article>`}
function drawList(){const list=filtered(),groups=state.sort==='title'?[['alphabet','Alphabetisch',list]]:[['overdue','Überfällig',list.filter(x=>x.status!=='done'&&(!!x.date&&x.date<TODAY))],['today','Heute',list.filter(x=>x.status!=='done'&&x.date===TODAY)],['next','In den nächsten 7 Tagen',list.filter(x=>x.status!=='done'&&x.date>TODAY&&x.date<=plus(TODAY,7))],['later','Später / ohne Datum',list.filter(x=>x.status!=='done'&&(!x.date||x.date>plus(TODAY,7)))],['done','Erledigt',list.filter(x=>x.status==='done')]];
$('.wv-list').innerHTML=`<div class="wv-list-tools"><div class="wv-tabs" role="group" aria-label="Status filtern">${[['open','Offen'],['done','Erledigt'],['all','Alle']].map(([v,t])=>`<button type="button" data-status="${v}" aria-pressed="${state.status===v}">${t} <b>${items.filter(x=>matches(x,{...state,status:v})).length}</b></button>`).join('')}</div><div class="wv-list-actions"><label class="wv-sort"><span>Sortieren</span><span class="wv-select-wrap"><select id="wv-sort" aria-label="Sortieren nach"><option value="date" ${state.sort==='date'?'selected':''}>Datum</option><option value="title" ${state.sort==='title'?'selected':''}>Titel A–Z</option></select>${icon('chevron-down')}</span></label>${btn('reload','Aktualisieren','refresh-cw','wv-refresh','aria-label="Wiedervorlagen aktualisieren" title="Wiedervorlagen neu laden"')}</div></div><div class="wv-chips">${chips()}</div><div class="wv-countline" aria-live="polite"><span>${list.length} ${list.length===1?'Wiedervorlage':'Wiedervorlagen'}</span><span>${new Date().toLocaleDateString('de-DE',{weekday:'short',day:'numeric',month:'long'})}</span></div>${list.length?groups.filter(g=>g[2].length).map(([key,title,entries])=>`<section class="wv-group"><h3 class="wv-group-title ${key}">${icon(key==='overdue'?'circle-alert':key==='done'?'circle-check':'calendar-days')}${title}<span>${entries.length}</span></h3>${entries.map(row).join('')}</section>`).join(''):`<div class="wv-empty">${icon('search')}<h3>Keine passenden Wiedervorlagen</h3><p>Ändern Sie Ihre Suche oder die Filter.</p>${btn('reset','Filter zurücksetzen','rotate-ccw')}</div>`}`;
$('#wv-filter-count').textContent=Object.keys(defaults).filter(k=>state[k]!==defaults[k]).length||'';
$('#wv-context').innerHTML=icon('folder')+`<span class="wv-context-label" title="${esc(label(cases,state.scope))}">${esc(label(cases,state.scope))}</span>`; }
function shell(title,sub,body,actions=''){return `<div class="wv-panel-heading">${btn('back','','arrow-left','wv-icon-button wv-quiet','aria-label="Zurück"')}<div><h2>${title}</h2><small title="${esc(sub)}">${esc(sub)}</small></div>${btn('close','','x','wv-icon-button wv-quiet','aria-label="Ansicht schließen"')}</div><div class="wv-panel-content">${body}</div>${actions?`<div class="wv-actions wv-form-actions">${actions}</div>`:''}`}
function original(s,withButton=true){return `<div class="wv-original">${icon(kindIcon(s))}<div><strong>${esc(s.name)}</strong><small>${esc(s.folder)}</small>${withButton?btn('source',s.type==='contact'?'Kontakt öffnen':s.kind==='email'?'E-Mail öffnen':s.kind==='document'?'Dokument öffnen':'Vorgang öffnen','arrow-up-right'):''}</div></div>`}
function detail(){const x=items.find(x=>x.id===state.selected);if(!x){state.page='list';return ''}const s=src(x),[u,t]=urgency(x);return shell('Wiedervorlage',label(cases,s.caseId),`<span class="wv-badge ${u}">${icon(x.status==='done'?'circle-check':'history')}${t}</span><h2>${esc(x.title)}</h2><span class="wv-case">${esc(label(cases,s.caseId))}</span><dl class="wv-meta-grid"><div><dt>${icon('calendar-days')}Wiedervorlage am</dt><dd>${date(x.date)}${x.time?' · '+x.time+' Uhr':''}</dd></div><div><dt>${icon('flag')}Priorität</dt><dd>${label(priorities,x.priority)}</dd></div><div class="wv-wide"><dt>${icon(origins.find(([id])=>id===s.origin)?.[2]||'folder')}Herkunft</dt><dd>${label(origins,s.origin)}${s.also?.length?' · Auch im '+s.also.map(v=>label(origins,v)).join(', ')+' erreichbar':''}</dd></div></dl><h3>Verknüpftes Original</h3>${original(s)}${s.kind==='email'?`<div class="wv-info">${icon('inbox')}<span>${x.status==='done'?'Diese E-Mail wurde bereits in den Posteingang zurückgeholt.':`Die E-Mail erscheint am ${date(x.date)} um ${x.time||'09:00'} Uhr wieder im Posteingang.`}</span></div>`:''}<h3>Notiz</h3><p class="wv-note">${esc(x.note||'Keine Notiz hinterlegt.')}</p><div class="wv-actions">${btn('complete',x.status==='done'?'Wieder öffnen':s.kind==='email'?'Jetzt zurückholen':'Erledigen',x.status==='done'?'rotate-ccw':s.kind==='email'?'inbox':'check','wv-primary')}${btn('postpone','Verschieben','calendar-clock')}${btn('edit','Bearbeiten','pencil')}${btn('delete','Löschen','trash-2','wv-danger')}${!x.mail?btn('more','Serie, Anlagen & weitere Optionen','sliders-horizontal'):''}</div>${state.confirm==='delete'?`<div class="wv-confirm"><p>Wiedervorlage löschen? Das Original bleibt erhalten.${s.kind==='email'?' Die E-Mail kehrt sofort in den Posteingang zurück.':''}</p><div>${btn('cancel-confirm','Behalten')}${btn('confirm-delete','Wiedervorlage löschen','trash-2','wv-danger')}</div></div>`:''}`)}
function form(){
 const d=state.draft,s=sources.find(x=>x.id===d.sourceId);
 const choices=sources.filter(s=>s.caseId===d.caseId&&(!state.sourceQuery||[s.name,s.folder].join(' ').toLowerCase().includes(state.sourceQuery.toLowerCase())));
 return shell(d.id?'Wiedervorlage bearbeiten':'Neue Wiedervorlage',d.id?'Mit dem Original verknüpft':'Dokument oder bestehenden Vorgang auswählen',`
 <div class="wv-error" id="wv-form-error" role="alert"></div>
 <form id="wv-editor" class="wv-editor-grid${d.id?' wv-editor-existing':''}" novalidate>
  <section class="wv-form-section wv-source-section"><h3>1 · Fall &amp; Original</h3>
   ${d.id?`<div class="wv-info">Fall: ${esc(label(cases,d.caseId))}</div>`:select('caseId','Fall',cases.filter(c=>c[0]!=='all'),d.caseId,'draft')}
   ${d.id&&s?original(s,false):`<label class="wv-field"><span>Original suchen</span><input id="wv-source-search" type="search" value="${esc(state.sourceQuery)}" placeholder="Dokument, E-Mail oder Vorgang"></label><div class="wv-source-choices" id="wv-source-choices">${sourceChoices(choices,d.sourceId)}</div>`}
  </section>
  <section class="wv-form-section wv-settings-section"><h3>2 · Wiedervorlage</h3>
   ${input('title','Titel',d.title,'text','required maxlength="200"')}
   <div class="wv-form-grid">${input('date','Wiedervorlage am',d.date,'date','required')}${s?.kind==='email'?input('time','Uhrzeit',d.time||'09:00','time','required'):select('priority','Priorität',priorities.filter(x=>x[0]!=='all'),d.priority,'draft')}</div>
   ${s?.kind==='email'?select('priority','Priorität',priorities.filter(x=>x[0]!=='all'),d.priority,'draft'):''}
   <p class="wv-form-help">${s?.kind==='email'?'Die E-Mail wird bis zu diesem Zeitpunkt zurückgestellt.':'An diesem Datum erscheint der Vorgang als fällige Wiedervorlage.'}</p>
   <label class="wv-field wv-note-field"><span>Notiz</span><textarea data-draft="note" aria-label="Notiz" placeholder="Was soll erneut geprüft oder besprochen werden?">${esc(d.note)}</textarea></label>
  </section>
 </form>`,`${btn('close','Abbrechen','','wv-cancel')}${btn('save',d.id?'Änderungen speichern':'Wiedervorlage anlegen','check','wv-primary')}`)
}
function sourceChoices(choices,selected){return choices.length?choices.map(s=>{const exists=items.some(x=>x.sourceId===s.id&&x.status==='open'&&x.id!==state.draft?.id);return `<button type="button" class="wv-source-option" data-source="${esc(s.id)}" aria-pressed="${selected===s.id}">${icon(kindIcon(s))}<span><strong>${esc(s.name)}</strong><small>${esc(label(origins,s.origin))}${exists?' · Bereits vorgemerkt':''}</small></span><span class="wv-check">${selected===s.id?icon('check'):''}</span></button>`}).join(''):'<div class="wv-info">Keine passenden Originale in diesem Fall.</div>'}
// Keep the close decision outside scrolling form content and preserve the exact draft/focus.
let discardFocus=null;
function drawDiscard(){
 const visible=state.confirm==='discard';
 $('.wv-discard-layer')?.remove();
 for(const el of root.querySelectorAll('.wv-header,.wv-layout,.wv-footer'))el.inert=visible;
 if(visible)$('.wv-window').insertAdjacentHTML('beforeend',`<div class="wv-discard-layer"><div class="wv-confirm" role="alertdialog" aria-modal="true" aria-labelledby="wv-discard-title" aria-describedby="wv-discard-description"><h2 id="wv-discard-title">Änderungen verwerfen?</h2><p id="wv-discard-description">Ihre Änderungen sind noch nicht gespeichert.</p><div>${btn('cancel-confirm','Weiter bearbeiten')}${btn('discard','Verwerfen','','wv-danger')}</div></div></div>`);
}
function cancelDiscard(){
 state.confirm='';pending=null;drawDiscard();
 if(discardFocus?.isConnected)discardFocus.focus({preventScroll:true});
 discardFocus=null;
}

function filters(){const f=state.filter;return shell('Filter','Wiedervorlagen gezielt eingrenzen',`
 <div class="wv-filter-fields">
  ${select('scope','Fall',cases,f.scope)}
  <div class="wv-form-grid">${select('period','Zeitraum',periods,f.period)}${select('priority','Priorität',priorities,f.priority)}</div>
  ${select('origin','Herkunft',origins,f.origin)}
 </div><p class="wv-form-help">Bei 7 und 30 Tagen sind überfällige Wiedervorlagen eingeschlossen.</p>`,
 `${btn('apply-filter','Anwenden','check','wv-primary')}${btn('reset-filter','Zurücksetzen','rotate-ccw')}`)}
function postpone(){const x=items.find(x=>x.id===state.selected),d=state.draft,s=src(x);return shell('Wiedervorlage verschieben',x.title,`<div class="wv-error" id="wv-form-error" role="alert"></div><div class="wv-info">${icon('calendar-clock')}<span>Bisher: ${date(x.date)}${x.time?' · '+x.time+' Uhr':''}</span></div><div class="wv-presets">${[1,7,14].map(n=>`<button type="button" data-days="${n}">+ ${n} ${n===1?'Tag':'Tage'}</button>`).join('')}</div>${input('date','Neues Wiedervorlagedatum',d.date,'date',`required min="${TODAY}"`)}${s.kind==='email'?input('time','Uhrzeit',d.time||'09:00','time','required'):''}<p class="wv-form-help">Bei überfälligen Vorgängen rechnen die Schnellaktionen ab heute.</p>`,`${btn('back','Abbrechen')}${btn('save-postpone','Verschieben','calendar-clock','wv-primary')}`)}
function fitTitles(){root.querySelectorAll('.wv-title-input').forEach(el=>{if(!el.getClientRects().length)return;el.style.height='0px';el.style.height=Math.max(parseFloat(getComputedStyle(el).minHeight)||0,el.scrollHeight+2)+'px'})}
// Keep a user's chosen note height with the draft, never in the saved record.
const noteSizes=new WeakMap();
function rememberNoteSize(){
 const el=$('textarea[data-draft=note]'),size=state.draft&&noteSizes.get(state.draft);
 if(el&&size?.element===el){const height=parseFloat(el.style.height);if(Number.isFinite(height)&&Math.abs(height-size.written)>1)size.manual=height;}
}
function fitNote(){
 const el=$('textarea[data-draft=note]');if(!el||!state.draft||!el.getClientRects().length)return;
 rememberNoteSize();
 const size=noteSizes.get(state.draft)||{manual:null},style=getComputedStyle(el),content=$('.wv-panel-content');
 // Measure a hidden copy so typing does not move the caret or jump the scroll position.
 const copy=el.cloneNode(false);copy.removeAttribute('data-draft');copy.removeAttribute('aria-label');copy.tabIndex=-1;copy.setAttribute('aria-hidden','true');copy.value=el.value;
 copy.style.cssText=`position:fixed;visibility:hidden;pointer-events:none;flex:none;width:${el.getBoundingClientRect().width}px;height:0;min-height:0;max-height:none;overflow:hidden;resize:none`;
 el.after(copy);const textHeight=copy.scrollHeight+(parseFloat(style.borderTopWidth)||0)+(parseFloat(style.borderBottomWidth)||0);copy.remove();
 const available=root.clientWidth>=800?content.getBoundingClientRect().top+content.clientHeight-parseFloat(getComputedStyle(content).paddingBottom)-el.getBoundingClientRect().top-content.scrollTop:90;
 const height=Math.ceil(Math.max(90,textHeight,size.manual??available));
 el.style.height=height+'px';size.written=height;size.element=el;noteSizes.set(state.draft,size);
}
function drawPanel(){rememberNoteSize();const panel=$('.wv-panel'),scrollTop=panel.scrollTop,contentScroll=$('.wv-panel-content')?.scrollTop||0,sourceScroll=$('#wv-source-choices')?.scrollTop,active=document.activeElement;let restore='';if(panel.contains(active)){for(const key of ['source','days'])if(active.dataset[key]){restore=`[data-${key}="${CSS.escape(active.dataset[key])}"]`;break}}let content='';if(state.page==='detail')content=detail();else if(state.page==='form')content=form();else if(state.page==='filter')content=filters();else if(state.page==='postpone')content=postpone();$('.wv-panel').innerHTML=content;root.dataset.page=state.page;panel.setAttribute('aria-label',state.page==='filter'?'Wiedervorlagen filtern':'Wiedervorlage bearbeiten');const filterButton=$('[data-action=filter]');filterButton.setAttribute('aria-expanded',String(state.page==='filter'));filterButton.setAttribute('aria-label',state.page==='filter'?'Filter schließen':'Filter öffnen');if(state.page==='form'&&sources.find(s=>s.id===state.draft?.sourceId)?.kind==='email'){for(const k of ['title','note','priority']){const el=$('[data-draft='+k+']');if(el)el.disabled=true}$('.wv-form-help').textContent='Die E-Mail kehrt zum gewählten Zeitpunkt in den Posteingang zurück. Betreff und Inhalt werden aus dem Original übernommen.'}fitTitles();fitNote();panel.scrollTop=scrollTop;if($('.wv-panel-content'))$('.wv-panel-content').scrollTop=contentScroll;drawDiscard();if(sourceScroll!=null&&$('#wv-source-choices'))$('#wv-source-choices').scrollTop=sourceScroll;if(restore)panel.querySelector(restore)?.focus({preventScroll:true})}
function keepFocus(draw){const active=document.activeElement;let selector='';if(root.contains(active)){if(active.id)selector='#'+CSS.escape(active.id);else for(const key of ['status','origin','side'])if(active.dataset[key]){selector=`[data-${key}="${CSS.escape(active.dataset[key])}"]`;break}}draw();if(selector)root.querySelector(selector)?.focus({preventScroll:true})}
function render(){keepFocus(()=>{sidebar();drawList();drawPanel();icons()})}
function go(page){const wasFilter=state.page==='filter';$('#wv-notice')?.replaceChildren();state.page=page;state.confirm='';render();if(page!=='list'){ $('.wv-panel').scrollTop=0;if($('.wv-panel-content'))$('.wv-panel-content').scrollTop=0;}const focus=page==='filter'?$('.wv-panel [data-filter]'):page==='list'?(wasFilter?$('[data-action=filter]'):state.selected?root.querySelector(`[data-open="${CSS.escape(state.selected)}"]`):$('#wv-search')):$('.wv-panel [data-action=back]');focus?.focus({preventScroll:true})}
function guarded(next){if(busy)return;if(state.dirty&&['form','postpone'].includes(state.page)){if(state.confirm==='discard')return;pending=next;discardFocus=root.contains(document.activeElement)?document.activeElement:$('.wv-panel-heading [data-action=close]');state.confirm='discard';drawDiscard();$('.wv-discard-layer button')?.focus({preventScroll:true});return}pending=null;next()}
function close(back=false){const destination=back&&['source','postpone'].includes(state.page)?'detail':'list';guarded(()=>{state.dirty=false;go(destination)})}
function newDraft(){state.draft={id:'',caseId:state.scope==='all'?(window.__activeServerCaseId||cases[1]?.[0]||''):state.scope,sourceId:'',title:'',date:plus(TODAY,7),time:'09:00',priority:'normal',note:''};state.dirty=false;state.sourceQuery='';go('form')}
function error(msg){if($('#wv-form-error')){const el=$('#wv-form-error');el.textContent=msg;el.tabIndex=-1;el.focus()}else notice(msg)}

function toggleRowDetails(id){
 if(busy)return;
 guarded(()=>{const expanded=state.page==='detail'&&state.selected===id;state.selected=id;go(expanded?'list':'detail')});
}
function bind(){
root.addEventListener('click',e=>{
 if(!root.contains(e.target)||busy)return;
 const entry=e.target.closest('.wv-row[data-id]');
 if(entry&&!e.target.closest('button,a,input,select,textarea,label,[role=button],[contenteditable]:not([contenteditable=false])')){
  // Text selection must not navigate away when the pointer is released.
  const selection=window.getSelection();
  if(selection&&!selection.isCollapsed&&entry.contains(selection.anchorNode))return;
  toggleRowDetails(entry.dataset.id);return;
 }
 const b=e.target.closest('button');if(!b||!root.contains(b))return;
 const a=b.dataset.action;if(b.dataset.open){toggleRowDetails(b.dataset.open);return}if(b.dataset.status){state.status=b.dataset.status;render();return}if(b.dataset.origin){state.origin=b.dataset.origin;render();return}if(b.dataset.reset){state[b.dataset.reset]=defaults[b.dataset.reset];render();return}if(b.dataset.source){const s=sources.find(s=>s.id===b.dataset.source),previous=sources.find(s=>s.id===state.draft.sourceId),autoTitle=s=>s.kind==='email'?s.name:s.name.replace(/\.[a-z0-9]+$/i,'')+' erneut prüfen';if(!state.draft.title||previous&&state.draft.title===autoTitle(previous))state.draft.title=autoTitle(s);state.draft.sourceId=s.id;state.dirty=true;drawPanel();icons();root.querySelector(`[data-source="${CSS.escape(s.id)}"]`)?.focus({preventScroll:true});return}if(b.dataset.days){const x=items.find(x=>x.id===state.selected);state.draft.date=plus(x.date>TODAY?x.date:TODAY,Number(b.dataset.days));state.dirty=true;drawPanel();icons();return}
 if(a==='exit')window.closeModal();
 else if(a==='reload')open().then(()=>{if(active())$('[data-action=reload]')?.focus({preventScroll:true})});
 else if(a==='more')moreOptions();
 else if(a==='new')guarded(newDraft);
 else if(a==='back'||a==='close')close(a==='back');
 else if(a==='filter'){if(state.page==='filter')close();else guarded(()=>{state.filter={...state};go('filter')})}
 else if(a==='reset'){Object.assign(state,defaults,{query:'',status:'open'});$('#wv-search').value='';render()}
 else if(a==='reset-filter'){Object.assign(state.filter,defaults);drawPanel();icons();$('[data-action=reset-filter]')?.focus({preventScroll:true})}
 else if(a==='apply-filter'){for(const k of Object.keys(defaults))state[k]=state.filter[k];go('list')}
 else if(a==='edit'&&items.find(x=>x.id===state.selected)?.mail){const x=items.find(x=>x.id===state.selected);state.draft={date:x.date,time:x.time};state.dirty=false;go('postpone')}
 else if(a==='edit'){const x=items.find(x=>x.id===state.selected);state.draft={...x,caseId:src(x).caseId};state.dirty=false;go('form')}
 else if(a==='postpone'){const x=items.find(x=>x.id===state.selected);state.draft={date:plus(x.date>TODAY?x.date:TODAY,7),time:x.time||'09:00'};state.dirty=false;go('postpone')}
 else if(a==='source')openOriginal();
 else if(a==='save')save();
 else if(a==='existing'){const x=items.find(x=>x.sourceId===state.draft.sourceId&&x.status==='open');state.dirty=false;state.selected=x.id;go('detail')}
 else if(a==='save-postpone')postponeSave();
 else if(a==='complete')complete();
 else if(a==='delete'){state.confirm='delete';drawPanel();icons();$('[data-action=cancel-confirm]')?.focus()}
 else if(a==='confirm-delete')remove();
 else if(a==='cancel-confirm'){if(state.confirm==='discard')cancelDiscard();else{state.confirm='';pending=null;drawPanel();icons()}}
 else if(a==='discard'){state.dirty=false;state.confirm='';const next=pending;pending=null;discardFocus=null;drawDiscard();if(next)next();else go('list')}
 else if(a==='undo')undo();
 else if(a==='dismiss')$('#wv-notice').replaceChildren();
});
root.addEventListener('input',e=>{const t=e.target;if(t.id==='wv-search'){state.query=t.value;sidebar();drawList();icons()}else if(t.id==='wv-source-search'){state.sourceQuery=t.value;const d=state.draft;$('#wv-source-choices').innerHTML=sourceChoices(sources.filter(s=>s.caseId===d.caseId&&[s.name,s.folder].join(' ').toLowerCase().includes(state.sourceQuery.toLowerCase())),d.sourceId);icons()}else if(t.dataset.draft){state.draft[t.dataset.draft]=t.value;state.dirty=true;if(t.dataset.draft==='title')fitTitles();if(t.dataset.draft==='note'||t.dataset.draft==='title')fitNote()}});
root.addEventListener('change',e=>{const t=e.target;if(t.dataset.side){state[t.dataset.side]=t.value;render()}else if(t.dataset.filter){state.filter[t.dataset.filter]=t.value}else if(t.id==='wv-sort'){state.sort=t.value;keepFocus(()=>{drawList();icons()})}else if(t.dataset.draft){state.draft[t.dataset.draft]=t.value;state.dirty=true;if(t.dataset.draft==='caseId'){state.draft.sourceId='';state.sourceQuery='';drawPanel();icons()}}});
root.addEventListener('submit',e=>e.preventDefault());
root.addEventListener('keydown',e=>{
 if(state.confirm==='discard'){
  if(e.key==='Escape'){e.preventDefault();e.stopPropagation();cancelDiscard()}
  else if(e.key==='Tab'){
   const buttons=[...root.querySelectorAll('.wv-discard-layer button')],index=buttons.indexOf(document.activeElement);
   e.preventDefault();buttons[(index+(e.shiftKey?-1:1)+buttons.length)%buttons.length]?.focus();
  }
  return;
 }
 if(e.key==='Escape'&&state.page!=='list'){e.preventDefault();e.stopPropagation();close(true)}if(e.key==='Enter'&&e.target.matches('input[data-draft],textarea[data-draft=title]')&&state.page==='form'){e.preventDefault();save()}});

}
function renderMini(list=items){
 const open=list.filter(x=>x.status==='open'),over=open.filter(x=>x.date&&x.date<TODAY);
 const preview=open.slice().sort((a,b)=>(a.date||'9999-99-99').localeCompare(b.date||'9999-99-99')||a.title.localeCompare(b.title,'de')).slice(0,5);
 const rows=preview.map(x=>{
  const caseLabel=x.caseLabel||label(cases,src(x)?.caseId)||'Ohne Fallzuordnung',due=x.date?date(x.date):'Ohne Datum';
  const tooltip=`Wiedervorlage öffnen: ${x.title} · ${caseLabel} · ${due}`;
  return `<button type="button" class="wv-mini-entry${x.date&&x.date<TODAY?' todomini-overdue':''}" data-wv-entry="${esc(x.id)}" title="${esc(tooltip)}" aria-label="${esc(tooltip)}"><span class="todomini-title">${esc(x.title)}</span><time class="todomini-due"${x.date?` datetime="${esc(x.date)}"`:''}>${esc(due)}</time><span class="case-ref-line"><strong>${esc(caseLabel)}</strong></span></button>`;
 }).join('');
 const summary=loadFailure?'':`<div class="todomini-summary">${over.length?`<span class="todomini-badge todomini-badge-overdue">${over.length} überfällig</span>`:''}<span class="todomini-badge">${open.length} offen</span></div>`;
 const content=loadFailure?`<div class="calmini-agenda-empty" role="status">${esc(loadFailure)}</div>`:rows||'<div class="calmini-agenda-empty">Keine offenen Wiedervorlagen.</div>';
 document.querySelectorAll('[data-wiedervorlagen-menu]').forEach(menu=>{
  const count=menu.querySelector('[data-wv-count]');count.textContent=String(over.length||open.length||'');count.classList.toggle('error',!!over.length);count.title=over.length?`${over.length} überfällige Wiedervorlagen`:`${open.length} offene Wiedervorlagen`;
  menu.querySelector('[data-wv-mini]').innerHTML=`${summary}<div class="todomini-list-wrap wv-mini-list" role="group" aria-label="Offene Wiedervorlagen">${content}</div><div class="button-row wv-mini-footer"><button type="button" class="calmini-open-btn" data-wv-open>Alle Wiedervorlagen öffnen</button></div>`;
 });
}
function installNav(){document.querySelectorAll('[data-fristen-menu]').forEach(fr=>{if(fr.nextElementSibling?.matches('[data-wiedervorlagen-menu]'))return;const box=fr.closest('.sidebar-bottom')||fr.parentElement;const existing=box.querySelector('[data-wiedervorlagen-menu]');if(existing){fr.after(existing);return}const menu=document.createElement('details');menu.className='ai-direct-menu no-print';menu.dataset.wiedervorlagenMenu='';menu.innerHTML=`<summary title="Wiedervorlagen: Dokumente und Vorgänge erneut aufgreifen. Fällige Einträge anzeigen, anlegen oder verschieben."><span class="nav-icon-svg">${icon('history')}</span><span>Wiedervorlagen</span><span class="disclosure-arrow">▸</span><span class="wv-nav-actions" style="margin-left:auto;display:flex;align-items:center;gap:5px"><span class="mx-nav-mini" role="button" tabindex="0" data-wv-new title="Neue Wiedervorlage anlegen" aria-label="Neue Wiedervorlage anlegen"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg></span><span class="ai-status-indicator" data-wv-count></span></span></summary><div class="ai-direct-body" data-wv-mini></div>`;fr.after(menu);menu.addEventListener('toggle',()=>{if(menu.open)refreshMini()});menu.addEventListener('click',navAction);menu.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.matches('[role=button]'))navAction(e)})});window.__soloEnhanceNav?.()}
function navAction(e){const b=e.target.closest('[data-wv-open],[data-wv-new],[data-wv-entry]');if(!b)return;e.preventDefault();e.stopPropagation();if(b.hasAttribute('data-wv-new'))create();else open(b.dataset.wvEntry||'')}
let miniLoading=false;
async function refreshMini(){TODAY=localToday();if(miniLoading||active()||busy)return;miniLoading=true;try{
 await window.__calLoadConnections?.();
 const summary=window.__caseOverview.workspaceContext(),todos=await window.__todoItemsAll({strict:true});
 const list=todos.filter(t=>isFollowup(t,summary.deadlineTodoIds)&&window.__calTodoSourceVisible?.(t)!==false).map(t=>({id:'todo:'+t.id,accountLabel:window.__calTodoSourceLabel?.(t)||'',title:String(t.title||'Wiedervorlage').replace(/^Wiedervorlage:\s*/i,''),date:String(t.dueAt||'').slice(0,10),status:t.done?'done':'open',caseLabel:t.caseLabel||summary.cases.find(c=>c.id===t.caseId)?.label||'Ohne Fallzuordnung'}));
 if(window.__appMode==='online'&&!window.__demoModus){try{const {snoozes=[]}=await api('/snoozes');snoozes.forEach(m=>list.push({id:'mail:'+m.id,title:m.subject||'E-Mail',date:localDateKey(m.wakeAt),status:'open',caseLabel:'E-Mail'}))}catch(_){}}
 loadFailure='';renderMini(list);
 }catch(e){loadFailure=e.message;renderMini([])}finally{miniLoading=false}}
function mount(){root=document.createElement('div');root.id='wiedervorlagenWorkspace';root.className='mobile-module-view';root.dataset.mobileModule='followups';root.lang='de';root.dataset.details='side';root.dataset.density='comfortable';root.innerHTML=workspaceShell;const modal=document.getElementById('modal'),body=document.getElementById('modalBody');body.classList.remove('mobile-top-view-body-v171');body.replaceChildren(root);modal.dataset.mobileView='followups';modal.dataset.mobileViewProfile='bespoke';modal.classList.remove('hidden');document.getElementById('modalTitle').textContent='Wiedervorlagen';bind();render();let lastWidth=0,lastHeight=0;const resize=new ResizeObserver(()=>{if(!root?.isConnected){resize.disconnect();return}const width=root.clientWidth,height=root.clientHeight;if(lastWidth===width&&lastHeight===height)return;lastWidth=width;lastHeight=height;$('#wv-search').placeholder=width<=540?'Titel oder Fall suchen':'Titel, Dokument, Notiz oder Fall suchen';fitTitles();fitNote()});resize.observe(root);}
async function open(id=''){if(busy)return;if(active()&&state.dirty){guarded(()=>open(id));return}if(!active()){state.page='list';state.selected='';state.dirty=false;state.confirm='';mount()}const generation=++epoch;notice('Wiedervorlagen werden geladen …',false,'info');await run(async()=>{try{await load()}catch(e){loadFailure=e.message;throw e}if(!active()||generation!==epoch)return;if(id)state.selected=items.some(x=>x.id===id)?id:'';else if(!items.some(x=>x.id===state.selected))state.selected='';if(id||!['list','filter'].includes(state.page))state.page=state.selected?'detail':'list';render();$('#wv-notice').replaceChildren();if(mailFailure)notice('E-Mail-Wiedervorlagen sind gerade nicht verfügbar: '+mailFailure,false,'warning');});}
async function create(context){if(busy)return;if(active()&&state.dirty){guarded(()=>create(context));return}await open();if(!active()||loadFailure)return;newDraft();if(context?.id&&cases.some(c=>c[0]===String(context.id)))state.draft.caseId=String(context.id);drawPanel();$('[data-draft=caseId]')?.focus();}
window.__followupWorkspace={open,create,refresh:()=>active()?open():refreshMini(),isFollowup};
window.openFollowupsWorkspace=open;
const originalClose=window.closeModal;window.closeModal=function(){if(active()){if(busy)return;return guarded(()=>{state.dirty=false;epoch++;originalClose.apply(this,arguments)})}return originalClose.apply(this,arguments)};
window.addEventListener('beforeunload',e=>{if(active()&&(state.dirty||busy)){e.preventDefault();e.returnValue=''}});
window.addEventListener('mobileBeforeNavigate',e=>{if(!active()||(!state.dirty&&!busy))return;e.preventDefault();if(!busy)guarded(()=>{state.dirty=false;e.detail.proceed()})});
window.addEventListener('focus',()=>{if(!active())refreshMini()});
document.addEventListener('betreuung:remote-change',e=>{if(!active())refreshMini();else if(!state.dirty&&!busy&&state.page==='list')open()});
installNav();let scheduled=false;new MutationObserver(()=>{if(scheduled)return;scheduled=true;queueMicrotask(()=>{scheduled=false;installNav()})}).observe(document.body,{subtree:true,childList:true});
setTimeout(refreshMini,2000);

})();/* ADDRESSBOOK-MODERN-JS-START */
/* Reine Zuordnungsvorschläge: gemeinsame Kontaktangaben und fallbezogene Referenzen trennen. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.__abAssignmentData=factory()})(typeof window!=='undefined'?window:globalThis,function(){
 'use strict';
 const fields=['role','fileNumber','processNumber','customerNumber'];
 const text=v=>String(v||'').trim();
 const norm=v=>text(v).normalize('NFKC').toLocaleLowerCase('de-DE').replace(/[\s.,–—-]+/g,' ').trim();
 function matches(source,contacts){
  return (contacts||[]).filter(c=>{
   if(c.__merged)return false;
   if(norm(source.institution)){if(norm(source.institution)!==norm(c.institution))return false;if(norm(source.firstName)||norm(source.lastName))return norm(source.firstName)===norm(c.firstName)&&norm(source.lastName)===norm(c.lastName);return !norm(c.firstName)&&!norm(c.lastName)}
   return !!norm(source.lastName)&&norm(source.firstName)===norm(c.firstName)&&norm(source.lastName)===norm(c.lastName)&&!!text(source.email)&&text(source.email).toLowerCase()===text(c.email).toLowerCase();
  });
 }
 function suggest(source,context,target){
  const values={role:text(target?.role||source.role),fileNumber:text(target?.fileNumber),processNumber:text(target?.processNumber),customerNumber:text(target?.customerNumber)},origins={};
  for(const k of fields)if(target&&text(target[k]))origins[k]='Kontakt im Zielfall';
  if(!origins.role&&values.role)origins.role='Rolle des Ausgangskontakts';
  const data=context.caseData||{},care=data.care||{},court=norm(care.courtName),role=norm(values.role);
  // Das Betreuungsaktenzeichen gehört nur zum tatsächlich zuständigen Betreuungsgericht.
  if(!values.fileNumber&&court&&court===norm(source.institution)&&role.includes('betreuungsgericht')){
   values.fileNumber=text(care.fileNumber||context.fileNumber);if(values.fileNumber)origins.fileNumber='Betreuungsdaten des Zielfalls';
  }
  const providerRefs=[...new Set((data.benefits||[]).filter(b=>norm(b.provider)===norm(source.institution)&&source.institution).map(b=>text(b.fileNumber)).filter(Boolean))];
  if(!values.fileNumber&&providerRefs.length===1){values.fileNumber=providerRefs[0];origins.fileNumber='Leistungsträger im Zielfall'}
  return {values,origins};
 }
 function standards(target,shared){
  const result={};for(const [purpose,pid] of Object.entries(target._standardRecipients||{})){
   if(!pid||shared.people?.some(p=>p.id===pid)){result[purpose]=pid;continue}
   const old=target.people?.find(p=>p.id===pid),same=(shared.people||[]).filter(p=>old&&p.name===old.name&&p.email===old.email);
   if(same.length!==1){const e=Error('Ein Standardempfänger verwendet einen anderen Ansprechpartner im Zielfall. Bitte die Ansprechpartner vor dem Verknüpfen abgleichen.');e.status=409;throw e}result[purpose]=same[0].id;
  }return result;
 }
 return {fields,matches,suggest,standards};
});

/* Gemeinsame Validierung der Adressbuch-Erweiterungen im Browser und auf dem Server. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.__abExtrasData=api})(typeof window==='object'?window:globalThis,function(){
'use strict';
const fail=m=>{throw Error(m)},arrayFields=['tags','groups','customFields'];
function labels(value){if(!Array.isArray(value)||value.length>100)fail('Höchstens 100 Schlagwörter oder Gruppen sind möglich.');const seen=new Set();return value.map(v=>{if(typeof v!=='string'||!v.trim()||v.length>100)fail('Bitte kurze, nicht leere Bezeichnungen verwenden.');return v.trim()}).filter(v=>{const key=v.toLocaleLowerCase('de');if(seen.has(key))return false;seen.add(key);return true})}
function customFields(value){if(!Array.isArray(value)||value.length>100)fail('Höchstens 100 Zusatzfelder sind möglich.');const seen=new Set();return value.map(f=>{
 if(!f||typeof f!=='object'||Array.isArray(f)||typeof f.id!=='string'||!f.id||f.id.length>128||seen.has(f.id))fail('Jedes Zusatzfeld benötigt eine eindeutige Kennung.');seen.add(f.id);
 if(typeof f.label!=='string'||!f.label.trim()||f.label.length>100||!['text','number','date','select'].includes(f.type)||typeof f.value!=='string'||f.value.length>2000)fail('Bitte Name, Art und Wert des Zusatzfelds prüfen.');
 const options=f.type==='select'?labels(f.options||[]):[],v=f.value.trim();
 if(v&&f.type==='date'&&(!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(Date.parse(v))||new Date(v).toISOString().slice(0,10)!==v))fail('Bitte ein gültiges Datum angeben.');
 if(v&&f.type==='number'&&!/^[+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(v))fail('Bitte eine gültige Zahl angeben.');
 if(f.type==='select'&&(!options.length||v&&!options.includes(v)))fail('Bitte Auswahlmöglichkeiten und gewählten Wert prüfen.');
 return {id:f.id,label:f.label.trim(),type:f.type,value:v,options};
})}
function imageData(v){if(v==='')return v;if(typeof v!=='string'||v.length>28000||!/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(v))fail('Bitte ein kompaktes PNG- oder JPEG-Kontaktbild verwenden.');const [header,payload]=v.split(',');if(payload.length%4||!(header.includes('png')?payload.startsWith('iVBORw0KGgo'):payload.startsWith('/9j/')))fail('Ungültiges Kontaktbild.');return v}
function clean(c){const out={};for(const k of ['tags','groups'])if(Object.hasOwn(c,k))out[k]=labels(c[k]);if(Object.hasOwn(c,'customFields'))out.customFields=customFields(c.customFields);if(Object.hasOwn(c,'imageData'))out.imageData=imageData(c.imageData);if(Object.hasOwn(c,'imageKind')){if(!['','photo','logo'].includes(c.imageKind))fail('Ungültige Bildart.');out.imageKind=c.imageKind}return out}
function quality(c){const issues=[];const add=(code,label)=>{if(!issues.some(i=>i.code===code))issues.push({code,label})};
 if(![c.institution,c.lastName,c.firstName].some(v=>String(v||'').trim()))add('name','Name oder Institution fehlt');
 const profiles=[c,...(c.people||[])];
 if(!profiles.some(p=>[p.email,p.phone,p.mobile,p.fax,p.phoneNumber,p.mobileNumber,p.faxNumber,...(p.contactWays||[]).map(w=>w.value)].some(Boolean)))add('channels','Kein Kontaktweg hinterlegt');
 for(const p of profiles){for(const email of [p.email,...(p.contactWays||[]).filter(w=>w.type==='email').map(w=>w.value)].filter(Boolean))if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))add('email','E-Mail-Adresse prüfen');
  for(const tel of [p.phone,p.mobile,p.fax,...(p.contactWays||[]).filter(w=>['phone','mobile','fax'].includes(w.type)).map(w=>w.value)].filter(Boolean))if(String(tel).replace(/\D/g,'').length<3)add('phone','Rufnummer prüfen');
  if(p.preferredChannel&&p.preferredChannel!=='post'&&!p[p.preferredChannel]&&!p[p.preferredChannel+'Number']&&!(p.contactWays||[]).some(w=>w.type===p.preferredChannel))add('preferred','Bevorzugter Kontaktweg fehlt');
 }
 const addresses=[c,...(c.addresses||[])];for(const a of addresses)if([a.street,a.house,a.postbox,a.postal,a.city].some(Boolean)){
  if(!((a.street&&a.house)||a.postbox)||!a.postal||!a.city)add('address','Postanschrift unvollständig');
  if(a.postal&&(!a.country||/^(de|deutschland|germany)$/i.test(a.country))&&!/^\d{5}$/.test(a.postal))add('postal','Deutsche Postleitzahl prüfen');
 }
 if(c.preferredChannel==='post'&&!addresses.some(a=>((a.street&&a.house)||a.postbox)&&a.city&&a.postal))add('address','Postanschrift unvollständig');
 if(c.preferredAddressId&&!(c.addresses||[]).some(a=>a.id===c.preferredAddressId))add('preferredAddress','Bevorzugte Anschrift fehlt');
 return issues;
}
return {arrayFields,labels,customFields,imageData,clean,quality};
});

/* Gemeinsame Kontaktprüfung für Browser, Server und Austausch. Texte sind Daten, niemals HTML. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.__abContactTools=api})(typeof window==='object'?window:globalThis,function(){
'use strict';
const TYPES={email:'E-Mail',phone:'Telefon',mobile:'Mobiltelefon',fax:'Fax',website:'Webseite',portal:'Serviceportal',messenger:'Messenger',other:'Sonstiger Kontaktweg'};
const PHONE_TYPES=['phone','mobile','fax'];
const norm=v=>String(v||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('de').replace(/ß/g,'ss').replace(/[^a-z0-9]+/g,' ').trim();
const phone=v=>String(v||'').replace(/^\+49|^0049/,'0').replace(/\D/g,'');
function ways(value){if(!Array.isArray(value))throw Error('Kontaktwege müssen eine Liste sein.');const ids=new Set(),preferred=new Set();return value.map(w=>{
 if(!w||typeof w!=='object'||Array.isArray(w)||typeof w.id!=='string'||!w.id||w.id.length>128||ids.has(w.id))throw Error('Jeder Kontaktweg benötigt eine eindeutige Kennung.');ids.add(w.id);
 if(!Object.hasOwn(TYPES,w.type)||typeof w.label!=='string'||!w.label.trim()||w.label.length>200||typeof w.value!=='string'||!w.value.trim()||w.value.length>1000||w.preferred!=null&&typeof w.preferred!=='boolean')throw Error('Bitte Art, Bezeichnung und Wert des Kontaktwegs prüfen.');
 const out={id:w.id,type:w.type,label:w.label.trim(),value:w.value.trim(),preferred:!!w.preferred};if(out.type==='email'&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(out.value))throw Error('Bitte eine gültige E-Mail-Adresse angeben.');if(PHONE_TYPES.includes(out.type)&&phone(out.value).length<3)throw Error('Bitte eine gültige Rufnummer angeben.');
 if(['website','portal'].includes(out.type)&&!safeUrl(out.value))throw Error('Bitte eine vollständige http- oder https-Adresse angeben.');
 if(out.preferred){if(preferred.has(out.type))throw Error('Je Kontaktart ist nur ein bevorzugter Kontaktweg möglich.');preferred.add(out.type)}return out;
})}
// Die bevorzugten benannten Wege speisen auch alle bestehenden Empfänger- und Exportfunktionen.
function withWays(next,before={}){const out={...next};if(!Object.hasOwn(next,'contactWays'))return out;out.contactWays=ways(next.contactWays);const sameWays=Array.isArray(before.contactWays)&&JSON.stringify(out.contactWays)===JSON.stringify(ways(before.contactWays));for(const type of ['email',...PHONE_TYPES]){
 let chosen=out.contactWays.find(w=>w.type===type&&w.preferred);const old=(before.contactWays||[]).find(w=>w.type===type&&w.preferred);
 if(chosen&&Object.hasOwn(next,type)&&out[type]!==before[type]&&sameWays){if(out[type])chosen.value=out[type];else{out.contactWays=out.contactWays.filter(w=>w.id!==chosen.id);chosen=null}}
 if(chosen)out[type]=chosen.value;else if(old&&out[type]===old.value)out[type]='';
 if(chosen||old&&out[type]!==before[type])if(type!=='email'){out[type+'Area']='';out[type+'Number']=out[type]||''}
}out.contactWays=ways(out.contactWays);return out}
function safeUrl(value){try{const u=new URL(value);return ['http:','https:'].includes(u.protocol)&&!!u.hostname&&!u.username&&!u.password?u.href:null}catch(_){return null}}
// Explicitly selected main fields win; retain previous named ways as alternatives.
function signaturePatch(before,patch,additions=[]){
 const original=ways(before.contactWays||[]),combined=original.map(w=>({...w}));
 for(const w of ways(additions))if(!combined.some(x=>x.type===w.type&&x.value===w.value))combined.push({...w,preferred:w.preferred&&!combined.some(x=>x.type===w.type&&x.preferred)});
 for(const type of ['email',...PHONE_TYPES])if(Object.hasOwn(patch,type)){
  let chosen=combined.find(w=>w.type===type&&w.value===patch[type]);
  if(patch[type]&&!chosen){chosen={id:globalThis.crypto.randomUUID(),type,label:TYPES[type],value:patch[type],preferred:true};combined.push(chosen)}
  for(const w of combined)if(w.type===type)w.preferred=w===chosen;
 }
 const result={...patch,...(JSON.stringify(combined)!==JSON.stringify(original)?{contactWays:ways(combined)}:{})};
 for(const type of PHONE_TYPES)if(Object.hasOwn(patch,type)){result[type+'Area']='';result[type+'Number']=patch[type]||''}
 return result;
}
const title=c=>[c.institution,[c.title,c.firstName,c.lastName].filter(Boolean).join(' ')].filter(Boolean).join(' – ')||'Kontakt';
function tokensim(a,b){if(!a||!b)return 0;if(a===b)return 1;const aa=new Set(a.split(' ')),bb=new Set(b.split(' '));return [...aa].filter(x=>bb.has(x)).length/Math.max(aa.size,bb.size)}
function duplicates(proposal,records){
 const p=proposal||{},pn=norm([p.firstName,p.lastName].filter(Boolean).join(' ')),pi=norm(p.institution),pe=new Set([p.email,...(p.contactWays||[]).filter(w=>w.type==='email').map(w=>w.value)].filter(Boolean).map(v=>String(v).trim().toLowerCase())),pt=new Set([p.phone,p.mobile,p.fax,...(p.contactWays||[]).filter(w=>PHONE_TYPES.includes(w.type)).map(w=>w.value)].map(phone).filter(v=>v.length>=6));
 const matches=[];for(const r of records){const c=r.contact||r,pname=norm([c.firstName,c.lastName].filter(Boolean).join(' ')),institution=norm(c.institution),emails=[c.email,...(c.contactWays||[]).filter(w=>w.type==='email').map(w=>w.value),...(c.people||[]).flatMap(p=>[p.email,...(p.contactWays||[]).filter(w=>w.type==='email').map(w=>w.value)])].filter(Boolean).map(v=>String(v).trim().toLowerCase()),phones=[c.phone,c.mobile,c.fax,...(c.contactWays||[]).filter(w=>PHONE_TYPES.includes(w.type)).map(w=>w.value),...(c.people||[]).flatMap(p=>[p.phone,p.fax,...(p.contactWays||[]).filter(w=>PHONE_TYPES.includes(w.type)).map(w=>w.value)])].map(phone),reasons=[];let score=0;
 if(emails.some(x=>pe.has(x))){score+=6;reasons.push('Gleiche E-Mail-Adresse')}
 if(phones.some(x=>x.length>=6&&pt.has(x))){score+=5;reasons.push('Gleiche Rufnummer')}
 if(pn.length>=5&&tokensim(pn,pname)>=.8){score+=5;reasons.push('Ähnlicher Personenname')}
 if(pi.length>=5&&tokensim(pi,institution)>=.8){score+=5;reasons.push('Ähnliche Institution')}
 if(score&&norm(p.city)&&norm(p.city)===norm(c.city)){score++;reasons.push('Gleicher Ort')}
 if(score>=5)matches.push({...r,label:title(c),score,reasons});
 }return matches.sort((a,b)=>b.score-a.score||a.label.localeCompare(b.label,'de'));
}
function signature(raw){
 if(typeof raw!=='string'||raw.length>50000)throw Error('Bitte höchstens 50.000 Zeichen Signaturtext einfügen.');
 const text=raw.replace(/\r\n?/g,'\n'),all=text.split('\n').map(x=>x.trim()).filter(Boolean);let start=all.findIndex(x=>/^(mit (freundlichen|besten|herzlichen) grüßen|freundliche grüße|viele grüße|best regards|kind regards|--$)/i.test(x));const lines=(start>=0?all.slice(start+1):all).slice(0,60),c={},contactWays=[];
 const emails=[...new Set(lines.join('\n').match(/[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi)||[])];emails.forEach((email,i)=>contactWays.push({id:'signature-email-'+i,type:'email',label:i?'Weitere E-Mail':'E-Mail',value:email,preferred:i===0}));if(emails[0])c.email=emails[0];
 for(const [i,line] of lines.entries()){
  const m=/^(telefon|tel\.?|fon|durchwahl|mobil(?:telefon)?|mobile|handy|fax|telefax)\s*[:.]?\s*(\+?[\d(][\d\s()+/.-]{4,})/i.exec(line);if(m){const type=/fax/i.test(m[1])?'fax':/mobil|handy/i.test(m[1])?'mobile':'phone',value=m[2].trim();if(phone(value).length>=6){contactWays.push({id:'signature-phone-'+i,type,label:m[1].replace(/\.$/,''),value,preferred:!c[type]});if(!c[type])c[type]=value}}
  const address=/^(?:D[- ]?)?(\d{5})\s+([\p{L}][\p{L}\s().-]+)$/u.exec(line);if(address&&!c.postal){c.postal=address[1];c.city=address[2].trim();const previous=lines[i-1]||'',st=/^(.+?)\s+(\d+(?:[-/]\d+)?)\s*([a-z]?)$/i.exec(previous);if(st&&!/@|tel|fax|mobil/i.test(previous)){c.street=st[1];c.house=st[2];c.houseLetter=st[3]}}
  if(!c.institution&&/\b(GmbH|gGmbH|AG|e\.?\s?V\.?|Amtsgericht|Landgericht|Kanzlei|Praxis|Klinik|Pflegedienst|Krankenkasse|Stadtverwaltung|Stiftung)\b/i.test(line)&&!/@|https?:|\d{5}/i.test(line))c.institution=line;
 }
 const urls=[...new Set(lines.join(' ').match(/https?:\/\/[^\s<>]+|www\.[^\s<>]+/gi)||[])];for(const [i,raw] of urls.entries()){const value=raw.replace(/[.,;)]$/,'');const url=safeUrl(value.startsWith('www.')?'https://'+value:value);if(url)contactWays.push({id:'signature-url-'+i,type:'website',label:'Webseite',value:url,preferred:i===0})}
 const candidate=lines.find(line=>/^(?:(?:Dr\.|Prof\.)\s+)*[\p{L}][\p{L}'’-]+(?:\s+[\p{L}][\p{L}'’-]+){1,3}$/u.test(line)&&line!==c.institution&&!/grüße|regards|geschäftsführung|abteilung|telefon|postfach|straße|strasse|team|service|datenschutz/i.test(line));
 if(candidate){const m=/^((?:(?:Dr\.|Prof\.)\s+)*)(.*)$/.exec(candidate);c.title=m[1].trim();const parts=m[2].split(/\s+/);c.lastName=parts.pop();c.firstName=parts.join(' ')}
 if(contactWays.length)c.contactWays=contactWays;return c;
}
return {TYPES,PHONE_TYPES,safeUrl,ways,withWays,duplicates,signature,signaturePatch,title,norm,phone};
});

/* vCard 3.0 (RFC 2426): standard properties plus a versioned, lossless application extension. */
(function(root,factory){const codec=factory();if(typeof module==='object'&&module.exports)module.exports=codec;else root.__abVcardCodec=codec})(typeof window==='object'?window:globalThis,function(){
 'use strict';
 const T=typeof module==='object'&&module.exports?require('./addressbook-contact-tools'):globalThis.__abContactTools;
 const D=typeof module==='object'&&module.exports?require('./addressbook-extras-data'):globalThis.__abExtrasData;
 const scalar=['country','salutation','title','firstName','lastName','institution','role','street','house','houseLetter','postal','city','postbox','phone','phoneArea','phoneNumber','mobile','mobileArea','mobileNumber','fax','faxArea','faxNumber','email','status','fileNumber','processNumber','customerNumber','iban','bic','bankName','note','_category','preferredAddressId','preferredChannel','phoneHours','absentFrom','absentUntil','absenceNote','substituteContactId','centralContactId'];
 const addressFields=['id','label','street','house','houseLetter','postal','city','postbox','country'];
 const personFields=['id','name','department','role','email','phone','fax','salutation','preferredChannel','phoneHours','absentFrom','absentUntil','absenceNote','substitutePersonId'];
 const object=v=>v&&typeof v==='object'&&!Array.isArray(v),fail=m=>{throw Error('vCard: '+m)};
 const esc=v=>String(v??'').replace(/\\/g,'\\\\').replace(/\r\n|\r|\n/g,'\\n').replace(/;/g,'\\;').replace(/,/g,'\\,');
 const unesc=v=>String(v||'').replace(/\\([nN\\,;:])/g,(_,c)=>/[nN]/.test(c)?'\n':c);
 function split(value,separator=';',parameters=false){const parts=[''];let escaped=false,quoted=false;for(const c of value){if(c===separator&&!escaped&&!quoted)parts.push('');else parts[parts.length-1]+=c;if(parameters&&c==='"'&&!escaped)quoted=!quoted;escaped=c==='\\'&&!escaped}return parts}
 function texts(source,fields,max=2000){if(!object(source))fail('Ungültige Zusatzdaten.');const out={};for(const key of fields)if(Object.hasOwn(source,key)){if(typeof source[key]!=='string'||source[key].length>(key==='note'?20000:max))fail('Ungültiges Feld '+key+'.');out[key]=source[key]}return out}
 function dates(v){if(v.preferredChannel&&!['email','phone','mobile','fax','post','website','portal','messenger','other'].includes(v.preferredChannel))fail('Ungültiger Kontaktweg.');for(const key of ['absentFrom','absentUntil'])if(v[key]&&(!/^\d{4}-\d{2}-\d{2}$/.test(v[key])||!Number.isFinite(Date.parse(v[key]))||new Date(v[key]).toISOString().slice(0,10)!==v[key]))fail('Ungültiges Abwesenheitsdatum.');if(v.absentFrom&&v.absentUntil&&v.absentFrom>v.absentUntil)fail('Abwesenheitsende liegt vor dem Beginn.')}
 function clean(source){
  const out={...texts(source,scalar),...D.clean(source)};dates(out);if(Object.hasOwn(source,'contactWays'))out.contactWays=T.ways(source.contactWays);
  for(const [key,fields,max,required] of [['addresses',addressFields,30,'label'],['people',personFields,100,'name']])if(Object.hasOwn(source,key)){
   if(!Array.isArray(source[key])||source[key].length>max)fail('Zu viele oder ungültige '+key+'.');const ids=new Set();
   out[key]=source[key].map(v=>{const row=texts(v,fields,1000);if(!row.id||row.id.length>128||ids.has(row.id)||!row[required]?.trim())fail('Fehlende oder doppelte Kennung in '+key+'.');ids.add(row.id);dates(row);if(key==='people'&&Object.hasOwn(v,'contactWays'))row.contactWays=T.ways(v.contactWays);return row});
  }
  if(out.preferredAddressId&&!(out.addresses||[]).some(a=>a.id===out.preferredAddressId))fail('Bevorzugte Anschrift fehlt.');
  for(const p of out.people||[])if(p.substitutePersonId&&(p.substitutePersonId===p.id||!out.people.some(x=>x.id===p.substitutePersonId)))fail('Vertretung beim Ansprechpartner fehlt.');
  if(Object.hasOwn(source,'_standardRecipients')){if(!object(source._standardRecipients))fail('Ungültige Standardempfänger.');out._standardRecipients={};for(const [purpose,id] of Object.entries(source._standardRecipients)){if(!/^(document|mail|role:(court|doctor|insurance)|report:[a-zA-Z0-9_.-]{1,150})$/.test(purpose)||typeof id!=='string'||(id&&!(out.people||[]).some(p=>p.id===id)))fail('Ungültiger Standardempfänger.');out._standardRecipients[purpose]=id}}
  return out;
 }
 // Fold at 75 UTF-8 octets, including the continuation space; never split a code point.
 function fold(line){let result='',width=0;for(const c of line){const point=c.codePointAt(0),n=point<128?1:point<2048?2:point<65536?3:4;if(width+n>75){result+='\r\n ';width=1}result+=c;width+=n}return result}
 const street=a=>[a.street,[a.house,a.houseLetter].filter(Boolean).join('')].filter(Boolean).join(' ');
 function stringify(source){
  const c=clean(source),name=[c.institution,[c.title,c.firstName,c.lastName].filter(Boolean).join(' ')].filter(Boolean).join(' – ')||c.role||'Kontakt';
  const lines=['BEGIN:VCARD','VERSION:3.0','FN:'+esc(name),'N:'+esc(c.lastName)+';'+esc(c.firstName)+';;'+esc(c.title)+';'];
  if(source.id)lines.push('UID:'+esc(source.id));
  if(c.institution)lines.push('ORG:'+esc(c.institution));if(c.role)lines.push('TITLE:'+esc(c.role));
  const pref=channel=>c.preferredChannel===channel?',PREF':'';
  function channels(profile,target,prefix){
   const used=new Set();for(const [i,w] of (profile.contactWays||[]).entries()){const group=prefix+(i+1)+'.';if(!['email','phone','mobile','fax'].includes(w.type)){target.push(group+(['website','portal'].includes(w.type)?'URL':'X-BB-CONTACTWAY')+';X-ABKIND='+w.type+(w.preferred?';TYPE=PREF':'')+':'+esc(w.value),group+'X-ABLABEL:'+esc(w.label));continue}const type=w.type==='email'?'INTERNET':w.type==='mobile'?'CELL':w.type==='fax'?'FAX':'WORK,VOICE';target.push(group+(w.type==='email'?'EMAIL':'TEL')+';TYPE='+type+(w.preferred?',PREF':'')+':'+esc(w.value));target.push(group+'X-ABLABEL:'+esc(w.label));used.add(w.type+'|'+w.value)}
   for(const [field,type] of [['email','INTERNET'],['phone','WORK,VOICE'],['mobile','CELL'],['fax','FAX']]){const value=profile[field]||[profile[field+'Area'],profile[field+'Number']].filter(Boolean).join('/');if(value&&!used.has(field+'|'+value))target.push((field==='email'?'EMAIL':'TEL')+';TYPE='+type+(profile.preferredChannel===field?',PREF':'')+':'+esc(value))}
  }
  channels(c,lines,'contactway');
  if(c.tags?.length)lines.push('CATEGORIES:'+c.tags.map(esc).join(','));
  if(c.imageData){const [mime,data]=c.imageData.split(',');lines.push((c.imageKind==='logo'?'LOGO':'PHOTO')+';ENCODING=b;TYPE='+(mime.includes('png')?'PNG':'JPEG')+':'+data)}
  const addresses=[...([c.street,c.postbox,c.city,c.postal].some(Boolean)?[{...c,label:'Hauptanschrift',id:''}]:[]),...(c.addresses||[])];
  addresses.forEach((a,i)=>{const group='item'+(i+1)+'.',preferred=c.preferredAddressId?c.preferredAddressId===a.id:!a.id;lines.push(group+'ADR;TYPE=WORK'+(preferred?',PREF':'')+':'+[a.postbox,'',street(a),a.city,'',a.postal,a.country].map(esc).join(';'));lines.push(group+'X-ABLABEL:'+esc(a.label||'Anschrift'));lines.push(group+'LABEL;TYPE=WORK:'+esc([a.label,a.postbox?'Postfach '+a.postbox:street(a),[a.postal,a.city].filter(Boolean).join(' '),a.country].filter(Boolean).join('\n')))});
  for(const p of c.people||[]){const agent=['BEGIN:VCARD','VERSION:3.0','UID:'+esc(p.id),'FN:'+esc(p.name),'N:'+esc(p.name)+';;;;'];if(c.institution||p.department)agent.push('ORG:'+esc(c.institution)+';'+esc(p.department));if(p.role)agent.push('TITLE:'+esc(p.role));channels(p,agent,'personway');agent.push('END:VCARD');lines.push('AGENT:'+esc(agent.join('\n')))}
  const notes=[c.note,c.fileNumber&&'Az.: '+c.fileNumber,c.processNumber&&'Vorgangsnummer: '+c.processNumber,c.customerNumber&&'Kundennummer: '+c.customerNumber,c.status&&'Status: '+c.status].filter(Boolean);if(notes.length)lines.push('NOTE:'+esc(notes.join(' | ')));
  lines.push('X-BETREUUNGSBUERO-DATA:'+esc(JSON.stringify({version:1,sourceId:String(source.id||''),contact:c})),'END:VCARD');
  return lines.map(fold).join('\r\n');
 }
 function property(line){let colon=-1,quoted=false,escaped=false;for(let i=0;i<line.length;i++){const c=line[i];if(c===':'&&!quoted&&!escaped){colon=i;break}if(c==='"'&&!escaped)quoted=!quoted;escaped=c==='\\'&&!escaped}if(colon<0)return null;const [head,...params]=split(line.slice(0,colon),';',true),dot=head.lastIndexOf('.');return {name:head.slice(dot+1).toUpperCase(),group:dot<0?'':head.slice(0,dot).toLowerCase(),params:params.join(';'),value:line.slice(colon+1)}}
 function parse(text,depth=0){
  if(depth>1)fail('Verschachtelte Ansprechpartner werden nicht unterstützt.');if(typeof text!=='string'||text.length>16*1024*1024)fail('Die Datei ist zu groß.');
  const lines=text.replace(/^\uFEFF/,'').replace(/\r\n|\r/g,'\n').replace(/\n[ \t]/g,'').split('\n'),cards=[];let current=null;
  for(const line of lines){if(/^BEGIN:VCARD$/i.test(line.trim())){if(current)fail('Unvollständiger Kontakt.');current=[]}else if(/^END:VCARD$/i.test(line.trim())){if(!current)fail('Ungültiges Kontaktende.');cards.push(current);current=null;if(cards.length>5000)fail('Zu viele Kontakte.')}else if(current&&line)current.push(property(line));else if(line.trim())fail('Ungültiger Inhalt außerhalb eines Kontakts.')}
  if(current)fail('Unvollständiger Kontakt.');
  return cards.map(props=>{
   props=props.filter(Boolean);const extension=props.filter(p=>p.name==='X-BETREUUNGSBUERO-DATA');
   if(extension.length){if(extension.length!==1)fail('Doppelte Zusatzdaten.');let data;try{data=JSON.parse(unesc(extension[0].value))}catch(_){fail('Zusatzdaten sind beschädigt.')}if(!object(data)||data.version!==1)fail('Unbekannte Version der Zusatzdaten.');const c=clean(data.contact);if(typeof data.sourceId!=='string'||data.sourceId.length>128)fail('Ungültige Herkunftskennung.');if(data.sourceId)c._vcardSourceId=data.sourceId;return c}
   const c={},addresses=[],people=[],contactWays=[],rank={};let fn='',preferredChannel='';
   for(const p of props){const value=unesc(p.value),params=p.params.toUpperCase().replace(/"/g,''),preferred=/(?:^|[=;,])PREF(?:[;,]|$)|(?:^|;)PREF=1(?:;|$)/.test(params),put=(field,v)=>{if(c[field]==null||preferred&&!rank[field]){c[field]=v;rank[field]=preferred}};
    if(['TEL','EMAIL'].includes(p.name)){const type=p.name==='EMAIL'?'email':/FAX/.test(params)?'fax':/CELL|MOBILE/.test(params)?'mobile':'phone',label=props.find(x=>x.group===p.group&&x.name==='X-ABLABEL');contactWays.push({id:'way-'+contactWays.length,type,label:label?unesc(label.value):T.TYPES[type],value:value.replace(/^(mailto|tel):/i,''),preferred:preferred&&!contactWays.some(w=>w.type===type&&w.preferred)})}
    if(p.name==='URL'||p.name==='X-BB-CONTACTWAY'){const kind=/X-ABKIND=([a-z]+)/i.exec(p.params)?.[1]?.toLowerCase(),type=kind&&Object.hasOwn(T.TYPES,kind)?kind:p.name==='URL'?'website':'other',label=props.find(x=>x.group===p.group&&x.name==='X-ABLABEL');contactWays.push({id:'way-'+contactWays.length,type,label:label?unesc(label.value):T.TYPES[type],value,preferred:preferred&&!contactWays.some(w=>w.type===type&&w.preferred)})}
    if(p.name==='CATEGORIES')c.tags=split(p.value,',').map(unesc).filter(Boolean);
    if(['PHOTO','LOGO'].includes(p.name)&&/ENCODING=(B|BASE64)(;|$)/.test(params)&&/TYPE=(PNG|JPEG)(;|$)/.test(params)){c.imageData='data:image/'+(/TYPE=PNG/.test(params)?'png':'jpeg')+';base64,'+value;c.imageKind=p.name==='LOGO'?'logo':'photo'}
    if(p.name==='FN')fn=value;
    else if(p.name==='N'){const n=split(p.value).map(unesc);c.lastName=n[0]||'';c.firstName=n[1]||'';c.title=n[3]||''}
    else if(p.name==='ORG')c.institution=unesc(split(p.value)[0]);
    else if(p.name==='TITLE'||p.name==='ROLE'){if(!c.role)c.role=value}
    else if(p.name==='EMAIL'){put('email',value.replace(/^mailto:/i,''));if(preferred)preferredChannel='email'}
    else if(p.name==='TEL'){const field=/FAX/.test(params)?'fax':/CELL|MOBILE/.test(params)?'mobile':'phone';put(field,value.replace(/^tel:/i,''));if(preferred)preferredChannel=field}
    else if(p.name==='ADR'){const a=split(p.value).map(unesc),label=props.find(x=>x.group===p.group&&x.name==='X-ABLABEL');addresses.push({id:'address-'+(p.group?p.group.replace(/[^a-z0-9_-]/gi,'-').slice(0,100):addresses.length),label:label?unesc(label.value):/HOME/.test(params)?'Privatanschrift':/WORK/.test(params)?'Geschäftsanschrift':'Anschrift',postbox:a[0]||'',street:a[2]||'',city:a[3]||'',postal:a[5]||'',country:a[6]||'',preferred})}
    else if(p.name==='NOTE'){c.note=value;const az=/Az\.:\s*([^|]+)/.exec(value);if(az)c.fileNumber=az[1].trim();const status=/Status:\s*([^|]+)/.exec(value);if(status)c.status=status[1].trim()}
    else if(p.name==='AGENT'&&!/VALUE\s*=\s*"?(URI|TEXT)/i.test(params)){const agent=parse(value,depth+1)[0];if(agent){const org=value.split(/\r?\n/).map(property).find(x=>x?.name==='ORG');people.push({id:unesc(value.split(/\r?\n/).map(property).find(x=>x?.name==='UID')?.value||'')||'person-'+people.length,name:[agent.title,agent.firstName,agent.lastName].filter(Boolean).join(' ')||agent.institution||'Ansprechpartner',department:org?unesc(split(org.value)[1]||''):'',role:agent.role||'',email:agent.email||'',phone:agent.phone||'',fax:agent.fax||'',...(agent.contactWays?{contactWays:agent.contactWays}:{})})}}
   }
   if(!c.institution&&!c.firstName&&!c.lastName)c.institution=fn;
   if(addresses.length){c.addresses=addresses.map(({preferred,...a})=>a);const chosen=addresses.find(a=>a.preferred)||addresses[0];c.preferredAddressId=chosen.id;for(const key of ['street','city','postal','postbox','country'])c[key]=chosen[key]}
   if(contactWays.length)c.contactWays=contactWays;if(people.length)c.people=people;if(preferredChannel)c.preferredChannel=preferredChannel;
   return clean(c);
  }).filter(c=>c.firstName||c.lastName||c.institution||c.email);
 }
 return {clean,parse,stringify,fold,scalar};
});

/* Produktives Adressbuch. Die bestehenden Import-/Export-/Merge-Wege bleiben über ihre Original-
   Bedienelemente angebunden. Kein Demodatensatz und kein paralleler Browser-Speicher im Online-Modus. */
(function(){
'use strict';
const PAGE_SIZE=200;
const M={page:0,viewKey:'',view:null,root:null,rows:[],selected:'',tab:'data',editor:null,small:null,bundle:null,load:0,editRequest:0,width:42,personIds:new Map()};
const $=s=>M.root?.querySelector(s),E=(t,cls,text)=>{const e=document.createElement(t);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e};
const B=(label,action,cls='',skipFlush=false)=>{const b=E('button','am-btn '+cls,label);b.type='button';b.onclick=async()=>{if(b.disabled)return;b.disabled=true;try{if(skipFlush||await flush()){if(b.closest('.am-menu-body'))closeMenus();await action()}}catch(e){message(e.message,true)}finally{b.disabled=false;if(b.closest('.am-selection'))selectionCount()}};return b};
const api=()=>window.__abModernLegacy;
const online=()=>window.__appMode==='online';
const activeCase=()=>String((online()?window.__activeServerCaseId:'')||window.caseIdentityOf?.(state)||'');
const ref=c=>({scope:c.__buero?'office':'case',caseId:c.__buero?'':String(c.__caseId||activeCase()),id:String(c.id||''),localKey:c.id?'':api().key(c)});
const identity=c=>JSON.stringify([ref(c).scope,ref(c).caseId,c.id||api().key(c)]);
const name=c=>[c.institution,[c.title,c.firstName,c.lastName].filter(Boolean).join(' ')].filter(Boolean).join(' – ')||c.role||'Unbenannter Kontakt';
const isEnded=c=>String(c.status||'').toLowerCase()==='beendet';
const selected=()=>M.rows.find(c=>identity(c)===M.selected);
async function request(path,body,method){if(DC.enabled())return DC.request(path,body,method||(body?'POST':'GET'));const r=await fetch('/api/addressbook/'+path,{method:method||(body?'POST':'GET'),credentials:'same-origin',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined});const j=await r.json().catch(()=>({}));if(!r.ok){const e=new Error(j.error||'Das Adressbuch ist momentan nicht erreichbar.');e.status=r.status;e.code=j.code;e.candidates=j.candidates;throw e}return j}
function message(text,error=false){const el=$('.am-save');if(el){el.textContent=text;el.classList.toggle('error',error)}M.errorToast?.remove?.();M.errorToast=error?window.toast?.(text):null}
function status(){message(online()?'Online · Änderungen werden automatisch gespeichert':window.__demoModus?'Vorführung · Änderungen nur in dieser Sitzung':'Lokal · Excel zusätzlich zur Sicherung exportieren')}
const dateLabel=value=>{if(!value)return '';const text=String(value);if(/^\d{4}-\d{2}-\d{2}/.test(text)){const date=new Date(text.length===10?text+'T12:00:00':text);if(Number.isFinite(+date))return date.toLocaleDateString('de-DE')+(text.length>10?' · '+date.toLocaleTimeString('de-DE',{hour:'2-digit',minute:'2-digit'}):'')}return text};
function section(title){const e=E('section','am-section');e.append(E('h3','',title));return e}
function buttonSet(parent,buttons){for(const b of buttons)parent.append(b)}
function currentLink(c,person){const r=ref(c),p=person||null;return {...r,contactId:r.id,personId:p?.id||'',contactKey:c.key||window.phase5ContactKey?.(c)||api().key(c),snapshot:{label:p?[c.institution,p.name].filter(Boolean).join(' – '):name(c),institution:c.institution||'',person:p?.name||[c.title,c.firstName,c.lastName].filter(Boolean).join(' '),role:c.role||'',fileNumber:c.fileNumber||'',processNumber:c.processNumber||'',customerNumber:c.customerNumber||'',email:p?.email||c.email||'',phone:p?.phone||c.phone||''}}}
function person(){const id=$('#amPerson')?.value;return (M.bundle?.contact.people||selected()?.people||[]).find(p=>p.id===id)||null}
function positionMenus(){
 if(!M.root?.isConnected)return;const r=M.root.getBoundingClientRect(),vv=window.visualViewport,left=Math.max(r.left+4,vv?.offsetLeft||0),right=Math.min(r.right-4,(vv?.offsetLeft||0)+(vv?.width||innerWidth)),top=Math.max(r.top+4,vv?.offsetTop||0),bottom=Math.min(r.bottom-4,(vv?.offsetTop||0)+(vv?.height||innerHeight));
 for(const menu of M.root.querySelectorAll('.am-menu[open],.am-filters[open]')){const popup=menu.lastElementChild,a=menu.firstElementChild.getBoundingClientRect(),width=Math.max(0,Math.min(menu.classList.contains('am-filters')?680:300,right-left)),below=bottom-a.bottom-8,above=a.top-top-8,up=below<160&&above>below,height=Math.max(60,up?above:below);
  for(const [key,value] of Object.entries({position:'fixed',width:width+'px','max-width':width+'px',left:Math.max(left,Math.min(a.right-width,right-width))+'px',right:'auto','max-height':height+'px',top:(up?Math.max(top,a.top-8-Math.min(popup.scrollHeight,height)):a.bottom+8)+'px'}))popup.style.setProperty(key,value,'important');
 }
}
function closeMenus(except){for(const menu of M.root?.querySelectorAll('.am-menu[open],.am-filters[open]')||[])if(menu!==except)menu.open=false}
function personal(c,p){const a=(c.addresses||[]).find(a=>a.id===c.preferredAddressId);if(a)c={...c,...Object.fromEntries(['street','house','houseLetter','postal','city','postbox','country'].map(k=>[k,a[k]||'']))};return p?{...c,key:c.key||window.phase5ContactKey?.(c)||api().key(c),salutation:p.salutation||c.salutation,_personId:p.id,firstName:p.name,lastName:'',title:'',email:p.email||c.email,phone:p.phone||c.phone,mobile:p.mobile||c.mobile,fax:p.fax||c.fax,preferredChannel:p.preferredChannel||c.preferredChannel,phoneHours:p.phoneHours||c.phoneHours,absentFrom:p.absentFrom||'',absentUntil:p.absentUntil||'',absenceNote:p.absenceNote||''}:c}
function mount(){
 const host=document.getElementById('modalBody');if(!host||!api())return;
 M.page=0;M.viewKey='';
 const action=host.querySelector('.addressbook-action-row'),toolbar=host.querySelector('.addressbook-toolbar-v154'),scope=host.querySelector('.ab-case-switcher'),bulk=host.querySelector('.addressbook-select-row'),letters=host.querySelector('#abLetterBar'),list=host.querySelector('#phase5AddressListV154');
 if(!action||!toolbar||!list)return;
 M.root=E('div','am addressbook-view mobile-module-view');M.root.id='addressbookModern';M.utility=false;M.root.dataset.mobileModule='contacts';M.root.setAttribute('aria-label','Adressbuch');M.editor=null;M.small=null;M.bundle=null;M.mailSync=null;M.load++;M.editRequest++;
 const head=E('header','am-head'),title=E('div','am-heading');title.append(B('← Kontakte',()=>{M.editor=null;M.utility=false;window.showImportedAddressbook()},'am-back quiet'),E('h2','','Adressbuch'));head.append(title);
 const tools=E('div','am-actions');
 const create=B('+ Neuer Kontakt',()=>edit(null),'primary');create.setAttribute('aria-label','+ Neuer Kontakt');create.replaceChildren(E('span','am-desktop-label','+ Neuer Kontakt'),E('span','am-mobile-label','+ Kontakt'));tools.append(create);
 const more=E('details','am-menu');const moreSummary=E('summary','am-btn');moreSummary.setAttribute('aria-label','Weitere Aktionen');moreSummary.title='Weitere Aktionen';moreSummary.append(E('span','am-desktop-label','Weitere Aktionen'),E('span','am-mobile-label','•••'));more.append(moreSummary);
 const menubody=E('div','am-menu-body');for(const node of [...action.children]){
  if(node.matches('button')&&/Neuer.*Kontakt/.test(node.textContent))continue;
  menubody.append(node);
 }
 // Excel bleibt auch in der Büroansicht über die bestehende Datenadministration erreichbar.
 if(!menubody.textContent.includes('Excel'))menubody.append(B('Excel-Sicherung des aktuellen Falls',()=>window.addressbookDownloadUpdated()));
 menubody.append(B('Kontakt aus Signatur',()=>signatureForm()),B('Papierkorb',showTrash));more.append(menubody);tools.append(more);head.append(tools);
 const save=E('div','am-save');save.setAttribute('role','status');save.setAttribute('aria-live','polite');head.append(save);M.root.append(head);
 const search=toolbar.querySelector('#phase5AddressSearchV154').parentElement;search.className='am-search';
 const top=E('div','am-tools');
 if(scope){
  top.append(scope);const label=scope.querySelector('label'),select=scope.querySelector('select');
  if(label){label.textContent='Fall / Adressbuch';if(select)label.htmlFor=select.id}
 }else top.append(E('strong','am-current-case',window.fullName?.()||'Aktueller Fall'));
 search.querySelector('label')?.setAttribute('for','phase5AddressSearchV154');top.append(search);
 const filter=E('details','am-filters'),summary=E('summary','am-btn');
 summary.append(E('span','','Filter'),E('span','am-filter-count'),E('span','am-filter-chevron','⌄'));
 summary.setAttribute('aria-label','Filter & Sortierung');filter.append(summary,toolbar);top.append(filter,viewMenu());
 const missing=E('label','am-missing'),check=E('input');check.type='checkbox';check.id='amMissingEmail';
 check.checked=state.ui?.addressbookViewV154?.missingEmail==='yes';check.onchange=()=>window.phase5RenderAddressbookV154();
 missing.append(check,document.createTextNode('Ohne E-Mail'));toolbar.append(missing);
 const filterFooter=E('div','am-filter-footer');
 filterFooter.append(B('Filter schließen',()=>{filter.open=false;summary.focus()},'primary',true));toolbar.append(filterFooter);M.root.append(top);
 const board=E('div','am-board'),left=E('section','am-list-pane'),right=E('section','am-detail');right.setAttribute('aria-label','Kontaktdetails');
 const tabs=E('div','am-status-tabs');for(const [v,label] of [['active','Aktive'],['all','Alle'],['ended','Beendete']]){
  const b=B(label,()=>{document.getElementById('phase5AddressStatusV154').value=v;window.phase5RenderAddressbookV154()});b.dataset.status=v;tabs.append(b);
 }
 left.append(tabs);const listmeta=E('div','am-list-meta');const count=toolbar.querySelector('#phase5AddressCountV154');if(count)listmeta.append(count);left.append(listmeta);
 const selection=E('div','am-selection');selection.append(B('Alle auswählen',()=>window.__abCsvSelectAll(true)),B('Auswahl aufheben',()=>window.__abCsvSelectAll(false)),B('Als aktiv markieren',()=>bulkStatus('Aktiv')),B('Als beendet markieren',()=>bulkStatus('Beendet')));left.append(selection);if(letters)left.append(letters);left.append(list,E('nav','am-pages'));left.lastElementChild.setAttribute('aria-label','Kontaktseiten');
 const listTools=E('div','am-list-tools');tabs.after(listTools);listTools.append(listmeta,selection);
 const grip=E('div','am-resizer');grip.tabIndex=0;grip.setAttribute('role','separator');grip.setAttribute('aria-orientation','vertical');grip.setAttribute('aria-label','Breite der Kontaktliste');
 board.append(left,grip,right);M.root.append(board);host.classList.remove('mobile-top-view-body-v171');host.replaceChildren(M.root);
 document.getElementById('modal').classList.remove('addressbook-mobile-filters-collapsed');
 document.getElementById('modal').classList.add('am-modal');
 try{M.width=Math.max(28,Math.min(65,Number(localStorage.getItem('addressbook.split.v1'))||42))}catch(_e){}
 const resize=v=>{M.width=Math.max(28,Math.min(65,v));board.style.setProperty('--am-split',M.width+'%');grip.setAttribute('aria-valuenow',Math.round(M.width));grip.setAttribute('aria-valuemin','28');grip.setAttribute('aria-valuemax','65')};resize(M.width);
 const saveWidth=()=>{try{localStorage.setItem('addressbook.split.v1',String(M.width))}catch(_e){}};
 grip.onpointerdown=e=>{if(e.button!==0)return;e.preventDefault();grip.setPointerCapture(e.pointerId);grip.classList.add('dragging')};
 grip.onpointermove=e=>{if(grip.hasPointerCapture(e.pointerId)){const r=board.getBoundingClientRect();resize((e.clientX-r.left)/r.width*100)}};
 grip.onpointerup=e=>{if(grip.hasPointerCapture(e.pointerId))grip.releasePointerCapture(e.pointerId);grip.classList.remove('dragging');saveWidth()};
 grip.onkeydown=e=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();resize(e.key==='Home'?28:e.key==='End'?65:M.width+(e.key==='ArrowLeft'?-2:2));saveWidth()}};
 grip.ondblclick=()=>{resize(42);saveWidth()};
 // Original-Menüaktionen vor dem Verlassen des Autosave-Formulars abwarten.
 M.root.addEventListener('click',async e=>{const b=e.target.closest('.am-menu-body button,.am-menu-body label');if(!b||(!M.editor&&!M.small)||b.__amReplay)return;e.preventDefault();e.stopImmediatePropagation();if(await flush()){M.editor=null;b.__amReplay=true;b.click();b.__amReplay=false}},true);
 for(const menu of M.root.querySelectorAll('.am-menu,.am-filters'))menu.addEventListener('toggle',()=>{if(menu.open){closeMenus(menu);positionMenus()}});
 M.root.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();M.root.classList.remove('am-show-detail');$('#phase5AddressSearchV154')?.focus()}if(e.key==='Escape'&&M.root.querySelector('.am-menu[open],.am-filters[open]')){e.stopPropagation();closeMenus()}},false);
 const scopeValue=scope?.querySelector('select')?.value;
 M.root.addEventListener('change',async e=>{const el=e.target;if((!M.editor&&!M.small)||!el.closest('.ab-case-switcher')||el.__amReplay)return;e.stopImmediatePropagation();if(await flush()){M.editor=null;el.__amReplay=true;el.dispatchEvent(new Event('change',{bubbles:true}));el.__amReplay=false}else el.value=scopeValue},true);
 status();X.mount(menubody,toolbar);
 const root=M.root;if(online())Promise.resolve(window.__baLoadServerBuero?.()).then(()=>{if(M.root===root&&root.isConnected&&!M.editor&&!M.small)window.phase5RenderAddressbookV154()}).catch(e=>{if(M.root===root&&root.isConnected)message(e.message,true)});
}
function filterSummary(v){
 const summary=$('.am-filters>summary');if(!summary)return;
 const active=[];
 for(const [key,label,empty] of [['quick','Schnellzugriff',''],['tag','Schlagwort',''],['group','Gruppe',''],['role','Rolle',''],['city','Ort',''],['institution','Institution',''],['kind','Kontaktart','all']])if(v[key]&&v[key]!==empty){const control=$('#'+VIEW_IDS[key]);active.push(label+': '+(control?.selectedOptions?.[0]?.textContent||v[key]))}
 if(v.missingEmail==='yes')active.push('Ohne E-Mail');
 const count=summary.querySelector('.am-filter-count');count.textContent=String(active.length);count.hidden=!active.length;summary.classList.toggle('has-filters',!!active.length);
 summary.setAttribute('aria-label','Filter & Sortierung'+(active.length?' · '+active.length+' aktive Filter':''));
 summary.title=active.length?active.join('\n'):'Filter und Sortierung öffnen';
}
function render(rows,v){
 if(!M.root?.isConnected)return;const viewKey=JSON.stringify(v);if(M.viewKey!==viewKey){M.page=0;M.viewKey=viewKey}M.view=v;filterSummary(v);M.rows=rows;M.page=Math.max(0,Math.min(M.page,Math.ceil(rows.length/PAGE_SIZE)-1));
 const pages=$('.am-pages');pages.replaceChildren();pages.hidden=rows.length<=PAGE_SIZE;
 if(!pages.hidden){const prev=B('Zurück',()=>{M.page--;render(M.rows,M.view);$('#phase5AddressListV154').scrollTop=0}),next=B('Weiter',()=>{M.page++;render(M.rows,M.view);$('#phase5AddressListV154').scrollTop=0});prev.disabled=M.page===0;next.disabled=(M.page+1)*PAGE_SIZE>=rows.length;pages.append(prev,E('span','',`${M.page*PAGE_SIZE+1}–${Math.min((M.page+1)*PAGE_SIZE,rows.length)} von ${rows.length}`),next)}
 const list=$('#phase5AddressListV154'),scroll=list.scrollTop;list.replaceChildren();
 for(const b of M.root.querySelectorAll('[data-status]'))b.setAttribute('aria-pressed',String(b.dataset.status===v.status));selectionCount();
 if(!rows.length){list.append(E('p','am-empty','Keine Kontakte für diese Filter.'));M.selected='';if(!M.editor&&!M.small&&!M.utility){M.bundle=null;M.load++;M.root.classList.remove('am-show-detail');$('.am-detail').classList.remove('am-editing');$('.am-detail').replaceChildren(E('p','am-empty','Filter anpassen oder einen neuen Kontakt anlegen.'))}return}
 if(!rows.some(c=>identity(c)===M.selected))M.selected=identity(rows[0]);
 const fragment=document.createDocumentFragment();for(const c of rows.slice(M.page*PAGE_SIZE,(M.page+1)*PAGE_SIZE)){const row=E('article','addressbook-card am-row');row.dataset.abLetter=api().letter(c,v);row.classList.toggle('selected',identity(c)===M.selected);
  const check=E('input');check.type='checkbox';check.checked=api().selected().has(api().key(c));check.setAttribute('aria-label',name(c)+' auswählen');check.onchange=()=>{window.__abCsvToggle(api().key(c),check.checked);selectionCount()};row.append(check);
  const open=B('',()=>choose(c));open.className='am-row-open';const icon=X.photo(c,'am-avatar am-row-picture')||E('span','am-avatar',c.institution?'▤':([c.firstName?.[0],c.lastName?.[0]].filter(Boolean).join('')||'○'));
  const text=E('span','am-row-copy');text.append(E('strong','',api().title(c,v.nameOrder)),E('span','am-sub',[c.role,api().person(c,v.nameOrder),c.__cases||'',isEnded(c)?'Beendet':''].filter(Boolean).join(' · ')));open.append(icon,text);row.append(open);const favorite=X.star(c);if(favorite)row.append(favorite);fragment.append(row);
 }
 list.append(fragment);list.scrollTop=scroll;for(const b of M.root.querySelectorAll('[data-status]'))b.setAttribute('aria-pressed',String(b.dataset.status===v.status));selectionCount();
 if(!M.editor&&!M.small&&!M.utility)drawDetail(selected());
}
function jumpToLetter(letter){const index=M.rows.findIndex(c=>api().letter(c,M.view)===letter);if(index<0)return;M.page=Math.floor(index/PAGE_SIZE);render(M.rows,M.view);M.root.classList.remove('am-show-detail');const list=$('#phase5AddressListV154'),card=list.querySelector('[data-ab-letter="'+letter+'"]');if(!card)return;const scroller=getComputedStyle(list).overflowY==='visible'?list.closest('.am-list-pane'):list;scroller.scrollTo({top:scroller.scrollTop+card.getBoundingClientRect().top-scroller.getBoundingClientRect().top,behavior:'smooth'})}
function selectionCount(){const n=api().selected().size;let el=$('#amSelectionCount');if(!el){el=E('span');el.id='amSelectionCount';$('.am-list-meta')?.append(el)}el.textContent=n?n+' ausgewählt':'';$('.am-selection')?.classList.toggle('has-selection',!!n);for(const b of M.root.querySelectorAll('.am-selection button'))if(!b.textContent.startsWith('Alle'))b.disabled=!n}
async function bulkStatus(status){M.editor=null;const rows=api().contacts().filter(c=>api().selected().has(api().key(c)));let saved=0,errors=[];for(const c of rows){const key=api().key(c);try{await savePatch(c,{status});api().selected().delete(key);saved++}catch(e){errors.push(e.message)}}window.phase5RenderAddressbookV154();message(saved+' Kontakt(e) geändert.'+(errors.length?' '+errors.length+' nicht gespeichert: '+errors[0]:''),!!errors.length)}
async function choose(c){if(!await flush())return;closeMenus();M.editRequest++;M.editor=null;M.utility=false;M.selected=identity(c);M.tab='data';M.root.classList.add('am-show-detail');await X.used(c);window.phase5RenderAddressbookV154()}
async function loadDetails(c){
 const token=++M.load;const r=ref(c);if(DC.enabled()){M.bundle=DC.details(r);return M.bundle}if(!online()||!r.id){M.bundle={contact:c,history:c._addressHistory||[],associations:[],communications:localCommunications(c)};return M.bundle}
 const result=await request('contact?'+new URLSearchParams(r));if(token!==M.load||M.selected!==identity(c)||M.editor||M.small||M.utility)return null;M.bundle=result;await cacheBundle(result,r,false);return token===M.load?result:null;
}
function localCommunications(c){const r=ref(c),caseId=r.scope==='case'?r.caseId:activeCase(),cd=caseId===activeCase()?state.caseData:window.__onlineCaseCache?.get(caseId)?.data||(window.caseRegistry||[]).find(e=>e.id===caseId)?.state?.caseData;return (cd?.documentationEntries||[]).filter(e=>{const l=e.contactLink;return l&&(l.scope||'case')===r.scope&&(r.scope==='office'||!l.caseId||l.caseId===caseId)&&(c.id?l.contactId===c.id:!!l.contactKey&&l.contactKey===(c.key||window.phase5ContactKey?.(c)||api().key(c)))}).map(e=>({id:e.id,caseId,title:e.detail||e.type,date:e.date,text:e.freeDetail||e.note,contactType:e.contactType}))}
function localAssociations(c){
 const r=ref(c),current=activeCase(),cases=new Map((window.caseRegistry||[]).filter(e=>e?.state?.caseData).map(e=>[String(e.id),{label:e.label||window.caseLabelOf?.(e.state),data:e.state.caseData}]));
 // Der offene Fall enthält die neuesten Eingaben; sein Registry-Schnappschuss kann älter sein.
 cases.set(current,{label:window.caseLabelOf?.(state)||window.fullName?.()||'Aktueller Fall',data:state.caseData});
 const associations=[],add=(caseId,contact)=>{const source=cases.get(caseId);associations.push({caseId,contactId:contact.id||'',localKey:contact.id?'':api().key(contact),label:source?.label||contact.__cases||'Geladener Fall',role:contact.role,fileNumber:contact.fileNumber,processNumber:contact.processNumber,customerNumber:contact.customerNumber,status:contact.status,standards:contact._standardRecipients||{},people:contact.people||[]})};
 if(r.scope==='case')add(r.caseId,c);
 // Nur ausdrückliche zentrale Verknüpfungen übernehmen, keine Gleichheit von Namen oder Kontakt-IDs unterstellen.
 const central=r.scope==='office'?r.id:c.centralContactId;if(central)for(const [caseId,entry] of cases)for(const contact of entry.data.contacts||[]){if(!contact||contact.__merged||contact.centralContactId!==central)continue;if(r.scope==='case'&&caseId===r.caseId&&(c.id?contact.id===c.id:api().key(contact)===api().key(c)))continue;add(caseId,contact)}
 return associations;
}
function contactIcon(kind){
 const paths={email:'M3 5h18v14H3z M3 5l9 7 9-7',phone:'M8 3H4a1 1 0 0 0-1 1c0 9.4 7.6 17 17 17a1 1 0 0 0 1-1v-4l-5-2-2 2a14 14 0 0 1-6-6l2-2z',fax:'M7 8V3h10v5 M7 16v5h10v-5 M6 18H3V8h18v10h-3 M7 12h1 M12 12h1 M17 12h1 M7 16h10',file:'M14 2H5v20h14V7z M14 2v5h5 M8 12h8 M8 16h6',data:'M3 4h18v16H3z M7 8h3v4H7z M6 16h5 M14 8h4 M14 12h4 M14 16h3',cases:'M3 6h7l2 2h9v12H3z M3 6V4h7l2 2h7v2',people:'M9 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6 M3 21v-5a6 6 0 0 1 12 0v5 M16 3a3 3 0 0 1 0 6 M18 12a5 5 0 0 1 3 4v5',addresses:'M12 22S4 14 4 9a8 8 0 0 1 16 0c0 5-8 13-8 13 M12 6a3 3 0 1 0 0 6 3 3 0 0 0 0-6',ways:'M5 3a2 2 0 1 0 0 4 2 2 0 0 0 0-4 M19 17a2 2 0 1 0 0 4 2 2 0 0 0 0-4 M5 7v9a3 3 0 0 0 6 0V8a4 4 0 0 1 8 0v9',extras:'M3 3h8l10 10-8 8L3 11z M7 7h.01',sync:'M20 7a9 9 0 0 0-15-2L2 8 M2 2v6h6 M4 17a9 9 0 0 0 15 2l3-3 M22 22v-6h-6',availability:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18 M12 7v5l3 2',history:'M3 11a9 9 0 1 1 2 7 M3 4v7h7 M12 7v5l4 2',communication:'M3 3h15v12H8l-5 4z M18 7h3v14l-5-3h-5v-3'};
 paths.star='m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9z';
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),path=document.createElementNS(svg.namespaceURI,'path');svg.setAttribute('class','am-icon');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.7');svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');path.setAttribute('d',paths[kind]||paths.file);svg.append(path);return svg;
}
function emailLink(value){const link=E('a','am-contact-link',value);link.href='mailto:'+encodeURIComponent(String(value));link.title='E-Mail intern verfassen';link.onclick=event=>{event.preventDefault();const c=selected();if(c)mail(c,person(),true,value).catch(e=>message(e.message,true))};return link}
function faxLink(value){
 const url=()=>window.__abContactTools.safeUrl(window.getExportGlobal?.()?.simpleFaxComposeUrl||''),link=E('a','am-contact-link',value);
 link.href=url()||'#';link.target='_blank';link.rel='noopener noreferrer';link.title='Neues Fax im Faxdienst öffnen · Nummer zum Einfügen kopieren';link.setAttribute('aria-label','Fax an '+value+' vorbereiten');
 // Den Link direkt öffnen lassen: Ein vorheriges await blockiert Pop-ups in Safari.
 link.onclick=event=>{const target=url();if(!target){event.preventDefault();message('Bitte unter Einstellungen → Versandwege eine gültige Adresse für „Neues Fax“ hinterlegen.',true);return}link.href=target;
  const copied=()=>message('Faxnummer '+value+' kopiert. Bitte im Faxdienst als Empfänger einfügen.'),failed=()=>message('Faxnummer konnte nicht kopiert werden. Bitte '+value+' im Faxdienst als Empfänger eintragen.',true);
  try{navigator.clipboard.writeText(String(value)).then(copied,failed)}catch(_){failed()}if(selected())X.used(selected());
 };return link;
}
function info(parent,label,value,kind){
 if(!value)return;const wrap=E('div','am-info'),copy=B('Kopieren',()=>navigator.clipboard.writeText(String(value)),'quiet');copy.setAttribute('aria-label',label+' kopieren');const symbol=E('span','am-info-symbol'),content=E('div','am-info-content'),line=E('div','am-info-value');symbol.setAttribute('aria-hidden','true');content.append(E('span','am-sub',label),line);
 if(['address','email','phone','fax','file'].includes(kind))symbol.append(contactIcon(kind==='address'?'addresses':kind));
 if(kind==='address'&&window.__mapAddressLinkHTML){const d=E('div');d.innerHTML=window.__mapAddressLinkHTML(String(value));const link=d.querySelector('a');if(link){link.textContent=String(value);link.classList.add('am-contact-link');line.append(link)}else line.textContent=String(value)}
 else if(kind==='email')line.append(emailLink(value));else if(kind==='fax')line.append(faxLink(value));else if(kind==='phone'){const a=E('a','am-contact-link',value);a.href='tel:'+String(value).replace(/[^+\d]/g,'');a.onclick=()=>{if(selected())X.used(selected())};line.append(a)}else line.textContent=String(value);
 wrap.append(symbol,content,copy);parent.append(wrap);
}
function drawDetail(c){
 if(!c||M.utility)return;const pane=$('.am-detail');pane.classList.remove('am-editing');const scroll=pane.dataset.contact===identity(c)?pane.scrollTop:0;pane.dataset.contact=identity(c);pane.replaceChildren();
 const header=E('header','am-contact-header'),top=E('div','am-detail-top'),identityBlock=E('div','am-contact-identity'),summary=E('div','am-contact-summary'),meta=E('div','am-contact-meta');
 meta.append(E('span','am-sub',c.role||'Ohne Rolle'),E('span','am-badge'+(isEnded(c)?' ended':''),c.status||'Aktiv'));summary.append(E('h2','',name(c)),meta);identityBlock.append(summary);const controls=E('div','am-contact-controls');controls.append(B(c.__viewMergeId?'Fallkontakte öffnen':'Bearbeiten',()=>edit(c),'am-contact-edit'));top.append(identityBlock,controls);header.append(top);pane.append(header);
 X.heading(c,top,identityBlock);if(!c.__viewMergeId){const sync=E('div','am-contact-sync');header.append(sync);syncStatus(sync,c)}
 const people=E('div','am-person');if(c.people?.length){const label=E('label','','Ansprechpartner für Dokument, Dokumentation und E-Mail'),select=E('select');select.id='amPerson';select.append(new Option('Institution / allgemeiner Kontakt',''));for(const p of c.people)select.append(new Option([p.name,p.department].filter(Boolean).join(' · '),p.id));const chosen=M.personIds.get(identity(c));select.value=c.people.some(p=>p.id===chosen)?chosen:'';select.onchange=()=>{M.personIds.set(identity(c),select.value);drawTab(c)};label.append(select);people.append(label)}header.append(people);
 const actions=E('div','am-detail-actions am-contact-actions');
 const k=api().key(c),r=ref(c);
 if(!c.__viewMergeId&&r.scope==='case'&&r.caseId===activeCase())actions.append(B('Für aktuelles Dokument verwenden',()=>useDocument(c,person()),'primary'));
 if(!c.__viewMergeId)actions.append(B('Dokumentation anlegen',()=>documentContact(c,person())));actions.append(B('E-Mail intern',()=>mail(c,person(),true)),B('E-Mail extern',()=>mail(c,person(),false)));
 if(!c.email&&!c.people?.some(p=>p.email)){actions.querySelectorAll('button').forEach(b=>{if(b.textContent.startsWith('E-Mail'))b.disabled=true})}
 actions.style.setProperty('--am-action-columns',actions.children.length===4?'1.7fr 1.3fr 1fr 1fr':`repeat(${actions.children.length},minmax(0,1fr))`);header.append(actions);
 if(c.__viewMergeId){M.tab='data';pane.append(E('p','am-sub','Zusammengeführte Ansicht. Die ursprünglichen Fallkontakte bleiben erhalten.'),B('Zusammenführung verwalten',()=>window.openBueroAddressModal()))}
 if(!['data','people','cases','communication','history'].includes(M.tab))M.tab='data';
 const tabs=E('nav','am-tabs');tabs.setAttribute('aria-label','Kontaktdetails');for(const [key,label,short] of [['data','Kontaktdaten','Kontakt'],['people','Ansprechpartner','Ansprechpartner'],['cases','Fälle & Standard','Fälle'],['communication','Kommunikation','Kommunikation'],['history','Änderungen','Änderungen']]){if(c.__viewMergeId&&key!=='data')continue;const b=B('',()=>{M.tab=key;drawTab(c);if(innerWidth<=680)requestAnimationFrame(()=>{const pane=$('.am-detail'),tabs=$('.am-tabs');if(pane&&tabs)pane.scrollTop+=tabs.getBoundingClientRect().top-pane.getBoundingClientRect().top})});b.dataset.tab=key;b.setAttribute('aria-label',label);b.title=label;b.append(contactIcon(key),E('span','am-tab-label',short));tabs.append(b)}const caption=E('p','am-tab-caption');caption.setAttribute('aria-hidden','true');pane.append(tabs,caption,E('div','am-tab-body'));
 const more=E('details','am-more');more.append(E('summary','am-btn','Weitere Kontaktaktionen'));const other=E('div','am-detail-actions');
 other.append(B('Daten kopieren',()=>copyContact(c)));if(!c.__viewMergeId)other.append(B(isEnded(c)?'Aktivieren':'Beenden',()=>saveStatus(c,!isEnded(c)),isEnded(c)?'':'warning'),B('Löschen',()=>removeContact(c),'danger'));
 if(r.scope==='case'&&r.caseId!==activeCase())other.append(B('Fall öffnen & bearbeiten',()=>window.__abSwitchCase(r.caseId)));
 more.append(other);pane.append(more);
 M.bundle=null;drawTab(c);pane.scrollTop=scroll;const root=M.root;loadDetails(c).then(x=>{if(x&&M.root===root&&root.isConnected&&!M.editor&&!M.small&&M.selected===identity(c))drawTab(c)}).catch(e=>{const body=$('.am-tab-body');if(body&&M.root===root&&!M.editor&&!M.small&&M.selected===identity(c)){body.append(E('p','am-error',e.message),B('Erneut laden',()=>drawDetail(c)))}});
}
function drawTab(c){
 const body=$('.am-tab-body');if(!body||M.editor||M.small||M.utility)return;body.replaceChildren();for(const b of M.root.querySelectorAll('[data-tab]')){const active=b.dataset.tab===M.tab;b.setAttribute('aria-pressed',String(active));if(active&&$('.am-tab-caption'))$('.am-tab-caption').textContent=b.getAttribute('aria-label')}
 const more=$('.am-more');if(more){more.hidden=M.tab!=='data';if(more.hidden)more.open=false}
 const data=M.tab==='data'?personal(M.bundle?.contact||c,person()):M.bundle?.contact||c;
 if(M.tab==='data'){
  const s=section(person()?.name||'Kontaktinformationen');info(s,'Anschrift',api().address(data),'address');info(s,'E-Mail',data.email,'email');info(s,'Telefon',data.phone,'phone');info(s,'Mobil',data.mobile,'phone');info(s,'Fax',data.fax,'fax');info(s,'Aktenzeichen',data.fileNumber,'file');info(s,'Vorgangsnummer',data.processNumber);info(s,'Kundennummer',data.customerNumber);info(s,'IBAN',data.iban);info(s,'BIC',data.bic);info(s,'Bank',data.bankName);if(data.note)s.append(E('p','am-note',data.note));if(s.childElementCount>1)body.append(s);if(!c.__viewMergeId)CE.overview(body,c,M.bundle?.contact||c);return;
 }
 if(!M.bundle){body.append(E('p','am-empty','Kontaktinformationen werden geladen …'));return}
 if(M.tab==='people'){
  body.append(E('p','am-sub','Bei Dokumenten, E-Mail und Dokumentation kann gezielt ein Ansprechpartner ausgewählt werden.'));
  for(const p of data.people||[]){const s=section(p.name);s.append(E('p','am-sub',[p.department,p.role,p.email,p.phone].filter(Boolean).join(' · ')),B('Auswählen',()=>{$('#amPerson').value=p.id;M.personIds.set(identity(c),p.id);M.tab='data';drawTab(c)}),B('Bearbeiten',()=>editPerson(c,p)),B('Entfernen',()=>deletePerson(c,p),'danger'));body.append(s)}
  body.append(B('+ Ansprechpartner',()=>editPerson(c,null),'primary'));
 }else if(M.tab==='cases'){
  const editable=online()||DC.enabled(),associations=editable?M.bundle.associations:localAssociations(c);
  body.append(E('p','am-sub',online()?'Gemeinsame Stammdaten werden in allen zugeordneten Fällen aktualisiert. Aktenzeichen, Vorgangsnummer, Kundennummer und Rolle bleiben je Fall getrennt.':'Dieser Kontakt ist in den folgenden geladenen Fällen hinterlegt. Aktenzeichen, Vorgangsnummer, Kundennummer und Rolle gehören zum jeweiligen Fall.'));
  for(const a of associations){const s=section(a.label);s.append(E('p','am-sub',[a.role,a.fileNumber||'Ohne Aktenzeichen',a.customerNumber?'Kunde '+a.customerNumber:'',a.processNumber,a.status].filter(Boolean).join(' · ')));
   if(!editable){for(const [purpose,pid] of Object.entries(a.standards||{}))s.append(E('p','am-sub','Standard für '+purposeLabel(purpose)+' · '+(pid?(a.people.find(p=>p.id===pid)?.name||'Ansprechpartner'):'Institution')));body.append(s);continue}
   for(const [purpose,label] of [['document','Dokumente'],['mail','E-Mail']]){const marked=Object.hasOwn(a.standards||{},purpose)&&a.standards[purpose]===(person()?.id||'');s.append(B((marked?'✓ Standard für ':'Als Standard für ')+label,()=>setStandard(c,a,purpose,marked)))}
   s.append(B('Fallangaben bearbeiten',()=>editAssociation(c,a)),B('Weitere Standardempfänger',()=>editStandards(c,a)));for(const [purpose,pid] of Object.entries(a.standards||{}))if(!['document','mail'].includes(purpose))s.append(E('p','am-sub',purposeLabel(purpose)+' · '+((data.people||[]).find(p=>p.id===pid)?.name||'Institution')));
   if(M.bundle.centralId&&editable)s.append(B('Zentrale Zuordnung lösen',()=>detach(c,a),'quiet'));body.append(s)}
  if(editable)body.append(B('+ Weiterem Fall zuordnen',()=>assign(c),'primary'));else{if(!associations.length)emptyView(body,'Keine Fallzuordnung in den geladenen Fällen','Dieser Bürokontakt ist in den aktuell geladenen Fällen nicht verknüpft.');body.append(E('p','am-sub','Weitere Fälle zentral zuordnen und Standardempfänger festlegen ist im Online-Modus möglich.'))}
 }else if(M.tab==='history')drawHistory(body,c);else drawCommunication(body,c);
}
function detailView(parent,title,description,cls){const view=E('section','am-detail-view '+cls),head=E('header','am-view-head');view.setAttribute('aria-label',title);head.append(E('h3','',title),E('p','am-sub',description));view.append(head);parent.append(view);return view}
function emptyView(parent,title,description){const empty=E('div','am-view-empty');empty.append(E('h3','',title),E('p','am-sub',description));parent.append(empty)}
function historyValue(key,value){if(key==='preferredChannel')return CHANNELS[value]||displayValue(value);if(['absentFrom','absentUntil'].includes(key))return dateLabel(value)||'—';return displayValue(value)}
function drawHistory(body,c){
 const view=detailView(body,'Änderungsverlauf','Nachvollziehen, wann und von wem Kontaktdaten geändert wurden.','am-history');
 if(!M.bundle.history.length)emptyView(view,'Noch keine protokollierten Änderungen','Sobald Sie Kontaktdaten ändern, erscheinen hier der Zeitpunkt, der Bearbeiter sowie die bisherigen und neuen Werte.');
 for(const h of M.bundle.history){
  const card=section(dateLabel(h.at)+' · '+h.actor);card.classList.add('am-view-card');
  for(const [key,value] of Object.entries(h.changes)){
   const change=E('div','am-history-change'),values=E('div','am-history-values');change.append(E('strong','am-history-field',LABELS[key]||key));
   for(const [label,field] of [['Bisher','before'],['Neu','after']]){const cell=E('div','am-history-value');cell.append(E('span','am-sub',label),E('div','am-note',historyValue(key,value[field])));values.append(cell)}
   change.append(values);card.append(change);
  }
  if(Object.keys(h.changes).some(k=>Object.hasOwn(LABELS,k)&&k!=='_standardRecipients')){const actions=E('div','am-view-actions');actions.append(B('Diese Änderung rückgängig machen',()=>restore(c,h)));card.append(actions)}else card.append(E('p','am-sub','Fallzuordnungen und Standardempfänger lassen sich unter „Fälle & Standard“ anpassen.'));
  view.append(card);
 }
 if(M.bundle.historyCursor)view.append(B('Weitere Änderungen laden',()=>loadMore(c,'history')));
}
function drawCommunication(body,c){
 const view=E('section','am-communication'),head=E('header','am-communication-head'),actions=E('div','am-communication-actions');view.setAttribute('aria-label','Kommunikationsverlauf');
 head.append(E('h3','','Kommunikationsverlauf'),E('p','am-sub','E-Mails, Schreiben, Gesprächsnotizen und vereinbarte Rückmeldungen.'));
 actions.append(B('+ Kommunikation dokumentieren',()=>documentContact(c,person()),'primary'),B('Rückmeldung vereinbaren',()=>followup(c)));view.append(head,actions);body.append(view);
 if(online()){
  const bar=E('div','am-communication-sync'),sync=E('p','am-sub');sync.id='amMailSync';sync.setAttribute('role','status');sync.textContent=(M.mailSync?.key===identity(c)?M.mailSync.text:'')||'Nachrichten werden abgeglichen …';bar.append(sync,B('Nachrichten aktualisieren',()=>syncMail(c,true),'quiet'));view.append(bar);syncMail(c).catch(e=>message(e.message,true));
 }
 const items=M.bundle.communications;
 if(!items.length){const empty=E('div','am-communication-empty');empty.append(E('h3','','Noch keine verknüpfte Kommunikation'),E('p','am-sub','Dokumentieren Sie ein Gespräch oder vereinbaren Sie eine Rückmeldung. Verknüpfte Einträge aus der Falldokumentation erscheinen hier automatisch.'));view.append(empty);return}
 const list=E('div','am-communication-list');view.append(list);
 for(const item of items){
  const card=E('section','am-section am-communication-entry'),meta=E('div','am-communication-meta'),kind=({mail:'E-Mail',document:'Schreiben',followup:'Rückmeldung'})[item.kind]||'Dokumentation';
  meta.append(E('span','am-communication-kind',kind),E('span','am-sub',dateLabel(item.date)));card.append(meta,E('h3','',item.title||kind));
  const context=[item.caseLabel,item.contactType,item.person,item.accountLabel].filter(Boolean);if(context.length)card.append(E('p','am-sub',context.join(' · ')));if(item.text)card.append(E('p','am-note',item.text));
  const links=E('div','am-communication-actions');links.append(B(({mail:'E-Mail öffnen',document:'Versandeintrag öffnen',followup:'Wiedervorlage öffnen'})[item.kind]||'In Falldokumentation öffnen',()=>openCommunication(item)));
  if(item.mail&&item.kind!=='mail')links.append(B('E-Mail öffnen',()=>window.__mxOpenMsg(item.mail.accountId,item.mail.folder,item.mail.uid)));card.append(links);list.append(card);
 }
 if(M.bundle.communicationCursor)view.append(B('Weitere Kommunikation laden',()=>loadMore(c,'communications')));
}
async function loadMore(c,kind){const bundle=M.bundle,key=kind==='history'?'historyCursor':'communicationCursor',cursor=bundle?.[key];if(!cursor)return;const result=await request(kind+'?'+new URLSearchParams({...ref(c),cursor}));if(M.bundle!==bundle||M.selected!==identity(c))return;const field=kind==='history'?'history':'communications',existing=new Set(bundle[field].map(x=>x.id));bundle[field].push(...result.items.filter(x=>!existing.has(x.id)));bundle[key]=result.nextCursor;drawTab(c)}
function displayValue(v){if(typeof v==='string'&&v.startsWith('data:image/'))return 'Kontaktbild';if(Array.isArray(v)&&v.every(x=>typeof x==='string'))return v.join(', ')||'—';return v==null||v===''?'—':Array.isArray(v)?v.map(x=>[x.label||x.name,...Object.entries(x).filter(([k])=>!['id','label','name'].includes(k)).map(([k,v])=>v?(LABELS[k]||k)+': '+v:'')].filter(Boolean).join(' · ')).join('; '):typeof v==='object'?JSON.stringify(v):String(v)}
function localHistory(before,after){const changes={};for(const k of Object.keys(LABELS))if(JSON.stringify(before?.[k]??null)!==JSON.stringify(after[k]??null))changes[k]={before:before?.[k]??null,after:after[k]??null};return Object.keys(changes).length?[{id:crypto.randomUUID(),at:new Date().toISOString(),actor:'Lokal',changes},...(before?._addressHistory||[])]:before?._addressHistory||[]}
async function refreshCase(id){if(!online())return;const response=await fetch('/api/cases/'+encodeURIComponent(id)+'/contacts',{credentials:'same-origin'});if(!response.ok)throw Error('Fallkontakte konnten nicht aktualisiert werden. Bitte das Adressbuch erneut öffnen.');const j=await response.json(),list=(j.contacts||[]).map(x=>({...x.data,id:x.id}));const cached=window.__onlineCaseCache?.get(id);if(cached?.data)cached.data.contacts=list;if(id===activeCase())state.caseData.contacts=list}
async function cacheBundle(bundle,r,related=true){
 const row={...bundle.contact};if(row.institution||row.lastName)row.key=window.phase5ContactKey?.(row)||row.key;
 if(r.scope==='office')window.__baModernApply?.(row);
 else for(const cd of [r.caseId===activeCase()?state.caseData:null,window.__onlineCaseCache?.get(r.caseId)?.data,...(window.caseRegistry||[]).filter(e=>e.id===r.caseId).map(e=>e.state?.caseData)].filter(Boolean)){
  const list=cd.contacts=cd.contacts||[];const i=list.findIndex(x=>x.id===row.id||(r.localKey&&api().key(x)===r.localKey));if(i>=0)list[i]={...row};else list.push({...row});
 }
 const local=M.rows.findIndex(x=>(String(x.id||'')===String(row.id)||!r.id&&r.localKey&&api().key(x)===r.localKey)&&ref(x).scope===r.scope&&ref(x).caseId===r.caseId);if(local>=0){const current=M.rows[local],wasSelected=M.selected===identity(current);M.rows[local]={...current,...row};const oldIdentity=identity(current),newIdentity=identity(M.rows[local]);if(oldIdentity!==newIdentity&&M.personIds.has(oldIdentity)){M.personIds.set(newIdentity,M.personIds.get(oldIdentity));M.personIds.delete(oldIdentity)}if(wasSelected)M.selected=newIdentity}
 if(!online()){X.migrateLocal(r,row);saveState();return}
 // Nach einer zentralen Änderung auch alle sichtbaren Fallprojektionen nachladen (Excel und Empfänger).
 for(const a of related?bundle.associations||[]:[]){if(a.caseId===r.caseId)continue;try{const response=await fetch('/api/cases/'+encodeURIComponent(a.caseId)+'/contacts',{credentials:'same-origin'});if(!response.ok)continue;const j=await response.json(),list=(j.contacts||[]).map(x=>({...x.data,id:x.id}));const cached=window.__onlineCaseCache?.get(a.caseId);if(cached?.data)cached.data.contacts=list;if(a.caseId===activeCase())state.caseData.contacts=list}catch(_e){}}
}
const GROUPS=[['Grunddaten',['_category','status','role','salutation','title','firstName','lastName','institution']],['Anschrift',['street','house','houseLetter','postal','city','postbox','country']],['Kontakt',['phoneArea','phoneNumber','mobileArea','mobileNumber','email','faxArea','faxNumber']],['Referenzen & Bank',['fileNumber','processNumber','customerNumber','iban','bic','bankName']],['Notizen',['note']]];
const LABELS={tags:'Schlagwörter',groups:'Gruppen',customFields:'Eigene Zusatzfelder',imageData:'Kontaktbild',imageKind:'Bildart',_category:'Kategorie',status:'Status',role:'Rolle',salutation:'Anrede',title:'Titel',firstName:'Vorname',lastName:'Nachname',institution:'Institution',street:'Straße',house:'Hausnummer',houseLetter:'Zusatz',postal:'PLZ',city:'Ort',country:'Land',postbox:'Postfach',phone:'Telefon',mobile:'Mobil',fax:'Fax',phoneArea:'Vorwahl Telefon',phoneNumber:'Telefon',mobileArea:'Vorwahl Mobil',mobileNumber:'Mobil',email:'E-Mail',faxArea:'Vorwahl Fax',faxNumber:'Fax',fileNumber:'Aktenzeichen',processNumber:'Vorgangsnummer',customerNumber:'Kundennummer je Fall',contactWays:'Benannte Kontaktwege',addresses:'Benannte Anschriften',preferredAddressId:'Bevorzugte Anschrift',preferredChannel:'Bevorzugter Kontaktweg',phoneHours:'Telefonzeiten',absentFrom:'Abwesend ab',absentUntil:'Abwesend bis',absenceNote:'Hinweis zur Abwesenheit',substituteContactId:'Vertretung',iban:'IBAN',bic:'BIC',bankName:'Bankname',note:'Notizen',people:'Ansprechpartner',_standardRecipients:'Standardempfänger'};
function autoSizeNote(input){
 let appliedHeight=0,manualHeight=0,width=0,frame=0;
 const fit=()=>{frame=0;if(!input.isConnected||!input.clientWidth)return;const current=input.getBoundingClientRect().height;
  // Eine mit dem nativen Ziehgriff gewählte Höhe bleibt beim Weiterschreiben erhalten.
  if(appliedHeight&&Math.abs(current-appliedHeight)>1)manualHeight=current;
  const scroller=input.closest('.am-edit'),scroll=scroller?.scrollTop||0,style=getComputedStyle(input),border=parseFloat(style.borderTopWidth)+parseFloat(style.borderBottomWidth);
  input.style.height='auto';input.style.height=Math.max(Math.ceil(input.scrollHeight+border),manualHeight)+'px';appliedHeight=input.getBoundingClientRect().height;if(scroller)scroller.scrollTop=scroll;
 };
 const schedule=()=>{if(!frame)frame=requestAnimationFrame(fit)};input.addEventListener('input',schedule);
 const observer=new ResizeObserver(()=>{if(!input.isConnected){observer.disconnect();cancelAnimationFrame(frame);return}if(input.clientWidth&&input.clientWidth!==width){width=input.clientWidth;schedule()}});observer.observe(input);fit();
}
async function edit(c,initial={},focusSection=''){M.utility=false;
 if(c?.__viewMergeId){window.__abSwitchCase(ref(c).caseId);return}
 if(!await flush())return;const root=M.root,token=++M.editRequest,r=c?ref(c):{scope:window.__abScope==='case'?'case':'office',caseId:window.__abScope==='case'?activeCase():'',id:''};if(!c)M.load++;
 let bundle=c?await loadDetails(c):{contact:{status:'Aktiv',_category:'soziales'},version:''};if(!bundle||M.root!==root||!root.isConnected||token!==M.editRequest)return;
 if(online())await window.__baLoadServerBuero?.();if(M.root!==root||!root.isConnected||token!==M.editRequest)return;
 const draft={...structuredClone(bundle.contact),...initial};for(const k of ['phone','mobile','fax'])if(!draft[k+'Number']&&draft[k]){const parts=String(draft[k]).split('/');draft[k+'Area']=parts.length>1?parts.shift():'';draft[k+'Number']=parts.join('/')}
 window.__abModernSetupCombos?.(draft._category);
 M.editor={ref:r,c,bundle,draft,creationId:crypto.randomUUID(),pending:{...initial},saving:null,timer:null,error:false,new:!c};M.root.classList.add('am-show-detail');
 const pane=$('.am-detail');pane.classList.add('am-editing');pane.scrollTop=0;pane.replaceChildren();pane.append(E('h2','',c?'Kontakt bearbeiten':'Neuer Kontakt'),E('p','am-sub',online()?(c?'Änderungen werden automatisch gespeichert.':'Neue Kontakte werden vor der Anlage auf Dubletten geprüft. Danach werden Änderungen automatisch gespeichert.'):'Lokaler Kontakt · Änderungen mit „Fertig“ übernehmen.'));
 const form=E('form','am-edit');form.onsubmit=e=>{e.preventDefault();finishEdit()};
 const duplicates=E('section','am-duplicates');duplicates.hidden=true;pane.append(duplicates);const footer=E('div','am-edit-footer');const conflict=B('Änderungskonflikt auflösen',resolveConflict,'am-conflict',true),retry=B('Speichern erneut versuchen',()=>savePending(),'am-retry',true);conflict.hidden=true;retry.hidden=true;footer.append(B(c?'Fertig':'Kontakt anlegen',finishEdit,'primary'),retry,conflict,B('Ungespeicherte Eingaben verwerfen',discard,'quiet',true));pane.append(form,footer);CE.render(form,M.editor,focusSection);status();if(!c)checkDuplicates(M.editor);
}
function changed(k,v){const e=M.editor;if(!e)return;if(k==='_category')window.__abModernSetupCombos?.(v);e.draft[k]=v;e.pending[k]=v;e.error=false;e.allowDuplicates='';
 for(const field of ['phone','mobile','fax'])if(k===field+'Area'||k===field+'Number'){e.pending[field]=[e.draft[field+'Area'],e.draft[field+'Number']].filter(Boolean).join('/');e.draft[field]=e.pending[field]}
 clearTimeout(e.timer);message(online()?'Änderungen noch nicht gespeichert …':'Lokale Änderungen noch nicht übernommen …');if(e.new){message('Neuer Kontakt · Angaben prüfen und Kontakt anlegen');e.timer=setTimeout(()=>checkDuplicates(e),300)}else if(online())e.timer=setTimeout(()=>savePending(true),650);
}
async function savePending(automatic=false){
 const e=M.editor;if(!e)return true;if(e.processing)await e.processing;if(M.editor!==e)return true;clearTimeout(e.timer);if(e.saving){await e.saving;if(M.editor!==e)return true;return e.error?false:savePending(automatic)}
 try{CE.validate(e,!automatic)}catch(err){e.error=true;message(err.message,true);return false}
 if(!Object.keys(e.pending).length)return !e.error;
 if(!String(e.draft.institution||'').trim()&&!String(e.draft.lastName||'').trim()){message('Bitte Institution oder Nachname angeben.',true);return false}
 const email=e.draft.email||'';if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){message('Bitte eine gültige E-Mail-Adresse angeben.',true);return false}
 if(e.new&&!online()&&e.allowDuplicates!==draftStamp(e)){await checkDuplicates(e);if(e.duplicates?.length){showDuplicates(e);message('Ähnliche Kontakte vorhanden. Bitte die Vorschläge prüfen.',true);return false}}
 // Bevorzugte Wege und Standardfelder vor dem Speichern in beiden Betriebsarten angleichen.
 try{const normalized=window.__abContactTools.withWays(e.draft,e.bundle.contact);for(const [k,v] of Object.entries(normalized))if(JSON.stringify(v)!==JSON.stringify(e.draft[k])){e.draft[k]=v;e.pending[k]=v}}catch(err){e.error=true;message(err.message,true);return false}
 const sent=structuredClone(e.new?Object.fromEntries(Object.entries(e.draft).filter(([k])=>Object.hasOwn(LABELS,k)||['phone','mobile','fax'].includes(k))):{...e.pending});e.pending={};message('Wird gespeichert …');
 e.saving=(async()=>{
 try{
  let bundle;
  if(online())bundle=await request('contact',{...e.ref,patch:sent,creationId:e.creationId,version:e.bundle.version,allowDuplicates:e.allowDuplicates===draftStamp(e)},e.new?'POST':'PATCH');
  else if(DC.enabled())bundle=await DC.save(e.ref,{...e.draft,id:e.ref.id||crypto.randomUUID()});
  else{const value={...e.draft,id:e.ref.id||crypto.randomUUID(),key:window.phase5ContactKey?.(e.draft),_pendingWrite:true};value._addressHistory=localHistory(e.bundle.contact,value);bundle={contact:value,version:'',associations:[],history:value._addressHistory,communications:[]};if(e.ref.scope==='office')await window.__baModernSaveLocal?.(value);}
  const wasNew=e.new;e.new=false;e.bundle=bundle;e.error=false;if($('.am-retry'))$('.am-retry').hidden=true;if($('.am-conflict'))$('.am-conflict').hidden=true;
  await cacheBundle(bundle,e.ref);e.ref.id=bundle.contact.id;M.bundle=bundle;const beforeSaveDraft=e.draft;e.draft={...structuredClone(bundle.contact),...e.pending};for(const [key,refresh] of Object.entries(e.refreshCollections||{}))if(!Object.hasOwn(e.pending,key)&&JSON.stringify(beforeSaveDraft[key])!==JSON.stringify(e.draft[key]))refresh();for(const input of M.root.querySelectorAll('.am-edit [id^=amEdit_]')){const key=input.name;if(!Object.hasOwn(e.pending,key)&&input.tagName!=='TEXTAREA')input.value=e.draft[key]||''}
  if(wasNew){const row={...bundle.contact,__buero:e.ref.scope==='office',__caseId:e.ref.caseId};M.rows.push(row);M.selected=identity(row);e.c=row}
  if(!Object.keys(e.pending).length)message(online()?'Gespeichert · '+new Date().toLocaleTimeString('de-DE',{hour:'2-digit',minute:'2-digit'}):DC.enabled()?'In der Demo-Sitzung übernommen':'Lokal übernommen · Excel zur zusätzlichen Sicherung exportieren');return true;
 }catch(err){e.pending={...sent,...e.pending};e.error=true;if(err.code==='duplicates'){e.duplicates=err.candidates;showDuplicates(e)}const conflict=$('.am-conflict');if(conflict)conflict.hidden=err.status!==409||err.code==='duplicates';const retry=$('.am-retry');if(retry)retry.hidden=err.status===409;message(err.message,true);return false}
 finally{e.saving=null}
 })();const ok=await e.saving;if(ok&&Object.keys(e.pending).length)return savePending(automatic);return ok;
}
function smallDirty(){return !!M.small&&JSON.stringify(Object.fromEntries(new FormData(M.small.form)))!==M.small.initial}
async function flush(){if(M.small){if(M.small.manual&&!M.small.everSaved){if(M.small.form.elements.targetCaseId?.value){message('Bitte die neue Fallverknüpfung mit „Fertig“ anlegen oder die Eingaben verwerfen.',true);return false}M.small=null}else if(!await saveSmall())return false;if(!M.small)return !M.editor||await savePending();clearTimeout(M.small.timer);M.small=null}return !M.editor||await savePending()}
async function resolveConflict(){const e=M.editor;if(!e||e.new)return;const fresh=await request('contact?'+new URLSearchParams(e.ref));const differences=Object.keys(e.pending).filter(k=>JSON.stringify(e.bundle.contact[k])!==JSON.stringify(fresh.contact[k])).map(k=>(LABELS[k]||k)+': gespeichert „'+displayValue(fresh.contact[k])+'“ / Ihre Eingabe „'+displayValue(e.pending[k])+'“');if(!confirm('Aktuellen Stand laden und Ihre noch offenen Eingaben darauf anwenden?'+(differences.length?'\n\nDiese Felder würden überschrieben:\n'+differences.join('\n'):' Andere zwischenzeitliche Änderungen bleiben erhalten.')))return;for(const key of Object.keys(e.pending))e.pending[key]=CE.merge(e.bundle.contact[key],e.pending[key],fresh.contact[key]);e.bundle=fresh;e.draft={...fresh.contact,...e.pending};e.render();e.error=false;$('.am-conflict').hidden=true;await savePending()}
async function finishEdit(){if(!await flush())return;M.editor=null;M.tab='data';window.showImportedAddressbook();if(M.rows.length)M.root?.classList.add('am-show-detail')}
async function discard(){const e=M.editor;if(!e)return;if(e.processing)await e.processing;if(e.saving)await e.saving;if((Object.keys(e.pending).length||Object.values(e.unfinishedLabels||{}).some(v=>v.trim()))&&!confirm('Noch nicht gespeicherte Eingaben verwerfen? Bereits automatisch gespeicherte Änderungen bleiben erhalten.'))return;clearTimeout(e.timer);M.editor=null;window.showImportedAddressbook()}
async function savePatch(c,patch){if(c.__viewMergeId)throw Error('Zusammengeführte Ansichten bitte in den zugehörigen Fallkontakten bearbeiten.');const r=ref(c);let bundle;if(online()){const fresh=await request('contact?'+new URLSearchParams(r));bundle=await request('contact',{...r,patch,version:fresh.version},'PATCH')}else if(DC.enabled())bundle=await DC.save(r,{...DC.find(r),...patch});else{const next={...c,...patch,id:c.id||crypto.randomUUID(),_pendingWrite:true};next._addressHistory=localHistory(c,next);bundle={contact:next,associations:[],history:next._addressHistory,communications:localCommunications(c)};if(r.scope==='office')await window.__baModernSaveLocal?.(next)}await cacheBundle(bundle,r);M.bundle=bundle;window.phase5RenderAddressbookV154();return bundle}
async function saveStatus(c,end){if(end&&!confirm('Kontakt „'+name(c)+'“ als beendet markieren? Er wird unter „Beendete“ geführt und kann jederzeit wieder aktiviert werden.'))return;await savePatch(c,{status:end?'Beendet':'Aktiv'})}
async function removeContact(c){if(!confirm('Kontakt „'+name(c)+'“ in den Papierkorb verschieben?'+(c.__buero?' Seine Fallzuordnungen werden ebenfalls in den Papierkorb verschoben.':'')))return;const r=ref(c);
 if(online()){await request('trash',{...r,version:M.bundle?.version});if(r.scope==='office'){for(const a of M.bundle?.associations||[])await refreshCase(a.caseId);await window.__baLoadServerBuero?.()}}
 else{state.ui.addressbookTrash=state.ui.addressbookTrash||[];state.ui.addressbookTrash.unshift({id:crypto.randomUUID(),label:name(c),ref:r,contact:{...structuredClone(c),id:c.id||crypto.randomUUID()},deletedAt:new Date().toISOString(),actor:'Lokal'});saveState()}
 if(r.scope==='office'){if(!online())await window.__baModernDelete?.(r.id)}else{for(const cd of [r.caseId===activeCase()?state.caseData:null,window.__onlineCaseCache?.get(r.caseId)?.data].filter(Boolean))cd.contacts=(cd.contacts||[]).filter(x=>r.id?x.id!==r.id:api().key(x)!==api().key(c));if(!online())saveState()}
 M.selected='';window.showImportedAddressbook();
}
async function copyContact(c){c=personal(c,person());await navigator.clipboard.writeText([name(c),api().address(c),c.email,c.phone,c.mobile,c.fax,c.fileNumber,c.processNumber,c.customerNumber].filter(Boolean).join('\n'));message('Kontaktdaten kopiert')}
async function useDocument(c,p){X.used(c);const k=c.key||window.phase5ContactKey?.(c)||api().key(c);window.phase5ApplyContact(k);{const eo=window.getExportOptions?.(currentReport);if(eo){state.ui.exportOptions[currentReport]={...(state.ui.exportOptions[currentReport]||{}),recipientPersonId:p?.id||'',recipientEmail:p?.email||c.email||''};saveState();window.renderReport?.()}}}
async function mail(c,p,internal,emailOverride){X.used(c);const email=emailOverride||p?.email||c.email;if(!email)throw Error('Für diesen Kontakt ist keine E-Mail-Adresse hinterlegt.');const target={name:p?.name||name(c),email,subject:['Betreuungsangelegenheit',c.fileNumber].filter(Boolean).join(' '),contactLink:currentLink(c,p)};target.contactLink.snapshot.email=email;
 if(internal)await window.__mxComposeTo(target);else window.location.href='mailto:'+encodeURIComponent(email)+'?subject='+encodeURIComponent(target.subject);
}
async function documentContact(c,p){X.used(c);const r=ref(c),id=r.scope==='case'?r.caseId:activeCase();if(!id)throw Error('Bitte zuerst einen Fall öffnen.');M.editor=null;window.openDokuEntryForm(id,-1);window.__fdKontaktUebernehmen?.(personal(c,p),r.scope,id)}
async function openDoku(item){let cd=item.caseId===activeCase()?state.caseData:window.__onlineCaseCache?.get(item.caseId)?.data;if(online()){const r=await fetch('/api/cases/'+encodeURIComponent(item.caseId)+'/doku-entries',{credentials:'same-origin'});if(!r.ok)throw Error('Dokumentation nicht verfügbar.');const j=await r.json();if(cd)cd.documentationEntries=j.entries.map(x=>({...x.data,id:x.id}))}const index=(cd?.documentationEntries||[]).findIndex(x=>x.id===item.id);if(index<0)throw Error('Eintrag nicht gefunden.');window.openDokuEntryForm(item.caseId,index)}
function smallValues(s){return Object.fromEntries(new FormData(s.form))}
async function saveSmall(){
 const s=M.small;if(!s)return true;if(s.processing)await s.processing;if(M.small!==s)return true;clearTimeout(s.timer);if(s.saving){await s.saving;return s.error?false:saveSmall()}
 if(s.conflict)return false;if(!smallDirty())return true;
 try{s.validate?.()}catch(err){s.error=true;s.errorNode.textContent=err.message;message('Noch nicht gespeichert · '+err.message,true);return false}
 if(!s.form.checkValidity()){s.error=true;s.errorNode.textContent='Bitte die markierten Felder vollständig und gültig ausfüllen.';message('Noch nicht gespeichert · Angaben prüfen',true);return false}
 const sent=smallValues(s);s.error=false;s.errorNode.textContent='';message('Wird gespeichert …');
 s.saving=(async()=>{try{await s.submit(sent,s);s.initial=JSON.stringify(sent);s.everSaved=true;s.error=false;s.retry.hidden=true;message(online()?'Gespeichert':'Lokal übernommen');return true}catch(e){s.error=true;s.conflict=e.status===409;s.errorNode.textContent=e.message;s.retry.hidden=s.conflict;s.resolveButton.hidden=!s.conflict;message('Noch nicht gespeichert · '+e.message,true);return false}finally{s.saving=null}})();
 const ok=await s.saving;if(ok&&smallDirty())return saveSmall();return ok;
}
function smallForm(title,fields,submit,resolve){
 const pane=$('.am-tab-body');pane.replaceChildren();const form=E('form','am-small-form');form.append(E('h3','',title),E('p','am-sub',online()?'Gültige Änderungen werden automatisch gespeichert.':'Änderungen mit „Fertig“ übernehmen.'));
 for(const [k,label,value,options,optional] of fields){const l=E('label','',label),input=E(options?'select':'input');input.name=k;if(k==='email')input.type='email';if(['absentFrom','absentUntil','dueAt'].includes(k))input.type='date';if(k==='dueAt')input.required=true;if(k==='name'||k==='label')input.required=true;if(options){input.append(new Option('Bitte wählen …',''));for(const [val,text] of options)input.append(new Option(text,val));input.required=!optional}input.value=value||'';l.append(input);form.append(l)}
 const error=E('p','am-error');error.setAttribute('role','status');form.append(error);const footer=E('div','am-small-footer'),save=E('button','am-btn primary','Fertig');save.type='submit';
 const s=M.small={form,initial:JSON.stringify(Object.fromEntries(new FormData(form))),saving:null,timer:null,error:false,conflict:false,everSaved:false,submit,errorNode:error};
 s.retry=B('Speichern erneut versuchen',saveSmall,'',true);s.retry.hidden=true;s.resolveButton=B('Aktuellen Stand prüfen',async()=>{if(resolve&&await resolve(s)){s.conflict=false;s.resolveButton.hidden=true;if(s.manual){s.errorNode.textContent='';message('Aktuelle Angaben geladen · bitte prüfen und mit „Fertig“ verknüpfen.')}else await saveSmall()}},'',true);s.resolveButton.hidden=true;
 footer.append(save,s.retry,s.resolveButton,B('Ungespeicherte Eingaben verwerfen',async()=>{clearTimeout(s.timer);if(s.saving)await s.saving;if(smallDirty()&&!confirm('Ungespeicherte Eingaben verwerfen? Bereits automatisch gespeicherte Änderungen bleiben erhalten.'))return;M.small=null;drawDetail(selected())},'quiet',true));form.append(footer);
 form.oninput=()=>{clearTimeout(s.timer);message('Änderungen noch nicht gespeichert …');if(online()&&!s.manual)s.timer=setTimeout(saveSmall,650)};form.onchange=form.oninput;
 form.onsubmit=async e=>{e.preventDefault();if(await saveSmall()){clearTimeout(s.timer);M.small=null;drawDetail(selected())}};pane.append(form);return s;
}
const CHANNELS={...window.__abContactTools.TYPES,post:'Post'};
// Erst den vollständigen Import prüfen; die bestehende Fallliste bleibt bis dahin erhalten.
window.__abValidateImport=function(c){
 const fail=m=>{throw Error(m)},object=x=>x&&typeof x==='object'&&!Array.isArray(x);
 const dates=x=>{if(x.preferredChannel&&!Object.hasOwn(CHANNELS,x.preferredChannel))fail('Ungültiger bevorzugter Kontaktweg.');for(const k of ['absentFrom','absentUntil'])if(x[k]&&(!/^\d{4}-\d{2}-\d{2}$/.test(x[k])||!Number.isFinite(Date.parse(x[k]))||new Date(x[k]).toISOString().slice(0,10)!==x[k]))fail('Ungültiges Abwesenheitsdatum.');if(x.absentFrom&&x.absentUntil&&x.absentFrom>x.absentUntil)fail('Abwesenheitsende liegt vor dem Beginn.')};
 for(const [key,max,fields,required] of [['addresses',30,['label','street','house','houseLetter','postal','city','postbox','country'],'label'],['people',100,['name','department','role','email','phone','fax','salutation','preferredChannel','phoneHours','absentFrom','absentUntil','absenceNote','substitutePersonId'],'name']]){
  if(c[key]==null)continue;if(!Array.isArray(c[key])||c[key].length>max)fail('Ungültige Zusatzdaten: '+key);const ids=new Set();for(const x of c[key]){if(!object(x)||typeof x.id!=='string'||!x.id||x.id.length>128||ids.has(x.id))fail('Fehlende oder doppelte ID in '+key);ids.add(x.id);if(fields.some(k=>x[k]!=null&&(typeof x[k]!=='string'||x[k].length>1000))||!x[required]?.trim())fail('Ungültige Angaben in '+key);if(key==='people')dates(x)}
 }
 if(c.preferredAddressId&&!(c.addresses||[]).some(a=>a.id===c.preferredAddressId))fail('Die bevorzugte Anschrift fehlt.');
 for(const p of c.people||[])if(p.substitutePersonId&&(p.substitutePersonId===p.id||!c.people.some(x=>x.id===p.substitutePersonId)))fail('Ungültige Vertretung beim Ansprechpartner.');
 if(c._standardRecipients!=null){if(!object(c._standardRecipients))fail('Ungültige Standardempfänger.');for(const [key,id] of Object.entries(c._standardRecipients))if(!/^(document|mail|role:(court|doctor|insurance)|report:[a-zA-Z0-9_.-]{1,150})$/.test(key)||typeof id!=='string'||(id&&!(c.people||[]).some(p=>p.id===id)))fail('Ungültiger Standardempfänger.')}
 if(c.contactWays!=null)window.__abContactTools.ways(c.contactWays);for(const p of c.people||[])if(p.contactWays!=null)window.__abContactTools.ways(p.contactWays);Object.assign(c,window.__abExtrasData.clean(c));dates(c);return c;
};
function draftStamp(e){return JSON.stringify(e.draft)}
async function checkDuplicates(e){
 if(!e||M.editor!==e||!e.new)return;const stamp=draftStamp(e);let candidates;
 try{candidates=online()?(await request('duplicates',{...e.ref,patch:e.draft})).candidates:window.__abContactTools.duplicates(e.draft,api().contacts().map(c=>({...ref(c),contact:c}))).slice(0,12)}catch(err){if(M.editor===e)message('Dublettenprüfung fehlgeschlagen: '+err.message,true);return}
 if(M.editor!==e||draftStamp(e)!==stamp)return;e.duplicates=candidates;showDuplicates(e);
}
function showDuplicates(e){const box=$('.am-duplicates');if(!box||M.editor!==e)return;box.replaceChildren();box.hidden=!e.duplicates?.length;if(box.hidden)return;box.append(E('h3','','Ähnliche Kontakte vorhanden'),E('p','am-sub','Bitte prüfen, ob einer dieser Kontakte gemeint ist. Eine gemeinsame Telefonnummer kann zu mehreren Ansprechpartnern gehören.'));
 for(const r of e.duplicates){const row=section(r.label||name(r.contact));row.append(E('p','am-sub',[r.caseLabel,...r.reasons].filter(Boolean).join(' · ')),B('Vorhandenen Kontakt verwenden',()=>useDuplicate(e,r),'',true));box.append(row)}
 box.append(B('Bewusst als neuen Kontakt anlegen',async()=>{e.allowDuplicates=draftStamp(e);if(await savePending())await finishEdit()},'quiet',true));
}
async function useDuplicate(e,r){if(M.editor!==e)return;let target=r;
 if(online()){
  if(e.ref.scope==='case'&&(r.scope!=='case'||r.caseId!==e.ref.caseId)){const b=await request('assign',{...r,targetCaseId:e.ref.caseId,role:e.draft.role||'',fileNumber:e.draft.fileNumber||'',processNumber:e.draft.processNumber||'',customerNumber:e.draft.customerNumber||''});target={scope:'case',caseId:e.ref.caseId,id:b.assignment.contactId};await refreshCase(target.caseId)}
  else if(e.ref.scope==='office'&&r.scope==='case'){const b=await request('assign',{...r,targetCaseId:r.caseId});target={scope:'office',caseId:'',id:b.centralId}}
 }
 clearTimeout(e.timer);e.pending={};M.editor=null;if(online())await window.__abOpenContact(target.id,target.scope==='office'?'':target.caseId);else{const existing=api().contacts().find(c=>identity(c)===JSON.stringify([r.scope,r.caseId,r.id||r.localKey]));if(!existing)throw Error('Kontakt nicht mehr verfügbar.');await choose(existing)};
}
async function showTrash(){M.utility=true;
 const root=M.root,pane=$('.am-detail'),token=++M.load;M.editor=null;M.small=null;M.root.classList.add('am-show-detail');pane.scrollTop=0;pane.classList.remove('am-editing');pane.replaceChildren(B('← Kontakte',()=>window.showImportedAddressbook(),'am-utility-back quiet'),E('h2','','Papierkorb'),E('p','am-sub','Gelöschte Kontakte lassen sich mit ihren ursprünglichen Verknüpfungen wiederherstellen. Synchronisationen bleiben anschließend pausiert.'));
 const result=online()?await request('trash'):{items:state.ui.addressbookTrash||[]};if(M.root!==root||token!==M.load||!M.utility)return;
 if(!result.items.length)pane.append(E('p','am-empty','Der Papierkorb ist leer.'));
 X.trash(pane,result.items);for(const item of result.items){const s=section(item.label);s.append(B('Endgültig löschen',()=>X.purge([item]),'danger'));s.append(E('p','am-sub',[dateLabel(item.deletedAt),item.actor,...(item.cases||[]).map(x=>x.label)].filter(Boolean).join(' · ')),B('Wiederherstellen',async()=>{
  if(online()){const r=await request('trash/restore',{id:item.id});await window.__baLoadServerBuero?.();for(const c of item.cases||[])await refreshCase(c.id);await window.__abOpenContact(r.target.id,r.target.scope==='office'?'':r.target.caseId);message(r.warnings?.length?r.warnings.join(' '):'Kontakt wiederhergestellt')}
  else{if(item.ref.scope==='office')await window.__baModernSaveLocal?.(item.contact);else{const cd=item.ref.caseId===activeCase()?state.caseData:window.__onlineCaseCache?.get(item.ref.caseId)?.data;if(!cd)throw Error('Bitte den ursprünglichen Fall öffnen.');if((cd.contacts||[]).some(x=>x.id===item.contact.id))throw Error('Diese Kontakt-ID ist bereits vorhanden.');(cd.contacts||=[]).push(item.contact)}X.migrateLocal(item.ref,item.contact);state.ui.addressbookTrash=state.ui.addressbookTrash.filter(x=>x.id!==item.id);saveState();window.showImportedAddressbook();message('Kontakt wiederhergestellt')}
 },'primary'));pane.append(s)}pane.append(B('Zurück zum Adressbuch',()=>window.showImportedAddressbook()));
}
function signatureForm(text=''){M.utility=true;
 const c=selected(),pane=$('.am-detail');M.editor=null;M.small=null;M.load++;M.root.classList.add('am-show-detail');pane.classList.remove('am-editing');pane.replaceChildren(E('h2','','Kontakt aus Signatur'),E('p','am-sub','Signaturtext einfügen oder aus einer geöffneten E-Mail übernehmen. Erkannte Angaben werden vor dem Speichern zur Prüfung angezeigt.'));
 const label=E('label','','Signaturtext'),input=E('textarea');input.id='amSignatureText';input.maxLength=50000;input.rows=9;input.value=text;label.append(input);pane.append(label,B('Vorschlag prüfen',()=>signaturePreview(window.__abContactTools.signature(input.value),c,input.value),'primary'),B('Abbrechen',()=>window.showImportedAddressbook()));
}
async function signaturePreview(proposal,c,text){
 const token=++M.load,pane=$('.am-detail');pane.scrollTop=0;pane.replaceChildren(E('h2','','Erkannte Angaben prüfen'),E('p','am-sub','Die Erkennung macht Vorschläge. Angaben können korrigiert oder abgewählt werden. Bei einem vorhandenen Kontakt sind nur leere Felder vorausgewählt.'));
 const base=c?(online()?(await request('contact?'+new URLSearchParams(ref(c)))):{contact:c}):null;if(token!==M.load||!pane.isConnected||!M.utility)return;const form=E('form','am-edit'),checks=new Map();
 for(const k of ['institution','title','firstName','lastName','email','phone','mobile','fax','street','house','houseLetter','postal','city']){const row=E('div','am-signature-row'),check=E('input');check.type='checkbox';check.checked=!!proposal[k]&&!base?.contact?.[k];check.setAttribute('aria-label',LABELS[k]+' übernehmen');const label=E('label','',LABELS[k]),input=E('input');input.value=proposal[k]||'';input.name=k;label.append(input);if(base?.contact?.[k])label.append(E('small','am-sub','Bisher: '+base.contact[k]));row.append(check,label);form.append(row);checks.set(k,{check,input})}
 const extraWays=[];for(const way of proposal.contactWays||[]){if(checks.has(way.type)&&proposal[way.type]===way.value)continue;const row=E('div','am-signature-row'),check=E('input'),label=E('label','',way.label+' · '+window.__abContactTools.TYPES[way.type]),input=E('input');check.type='checkbox';check.checked=!base?.contact.contactWays?.some(w=>w.type===way.type&&w.value===way.value);check.setAttribute('aria-label',way.label+' übernehmen');input.value=way.value;label.append(input);row.append(check,label);form.append(row);extraWays.push({way,check,input})}
 const selectedWays=patch=>window.__abContactTools.ways([...(proposal.contactWays||[]).filter(w=>checks.has(w.type)&&proposal[w.type]===w.value&&patch[w.type]).map(w=>({...w,value:patch[w.type],id:crypto.randomUUID()})),...extraWays.filter(x=>x.check.checked).map(x=>({...x.way,value:x.input.value.trim(),id:crypto.randomUUID()}))]);
 const values=all=>Object.fromEntries([...checks].filter(([,v])=>all?v.input.value:v.check.checked).map(([k,v])=>[k,v.input.value.trim()]));
 pane.append(form,B('Als neuen Kontakt prüfen',async()=>{const patch=values(false);if(!c)Object.assign(patch,values(false));patch.contactWays=selectedWays(patch);await edit(null,patch);await checkDuplicates(M.editor)},'primary'));
 if(c)pane.append(B('Ausgewählten Kontakt ergänzen',async()=>{const valuesPatch=values(false),patch=window.__abContactTools.signaturePatch(base.contact,valuesPatch,selectedWays(valuesPatch));if(!Object.keys(patch).length)throw Error('Bitte mindestens eine Angabe auswählen.');let bundle;if(online())bundle=await request('contact',{...ref(c),version:base.version,patch},'PATCH');else bundle=await savePatch(c,patch);await cacheBundle(bundle,ref(c));window.showImportedAddressbook();message('Ausgewählte Angaben übernommen')}));
 pane.append(B('Zurück zur Signatur',()=>signatureForm(text)),B('Abbrechen',()=>window.showImportedAddressbook()));
}
window.__abSignatureFromMessage=function(m){
 let text=String(m.text||'');if(!text&&m.html){const template=document.createElement('template');template.innerHTML=String(m.html).replace(/<br\s*\/?\s*>|<\/(?:p|div|tr)>/gi,'\n');template.content.querySelectorAll('script,style,iframe,object,blockquote,.gmail_quote').forEach(x=>x.remove());text=template.content.textContent||''}
 return window.__abImportSignature(text);
};
window.__abImportSignature=async function(text){if(!await flush())return;if(!visible())await window.__abSwitchCase(activeCase()||'__buero');signatureForm(String(text||''))};
async function syncStatus(box,c){
 if(!online())return;
 const text=E('span','am-sub','Synchronisation wird geprüft …');box.append(text,B('Synchronisation verwalten',()=>openSync(c),'quiet'));
 try{const result=await request('sync?'+new URLSearchParams(ref(c)));if(!box.isConnected)return;const bindings=result.bindings||[],issues=bindings.filter(b=>b.conflict||b.error||['missing','uncertain','error','conflict'].includes(b.status));text.textContent=issues.length?'Synchronisation: '+issues.length+' Verbindung(en) prüfen':bindings.length?bindings.some(b=>b.enabled)?'Synchronisation aktiv':'Synchronisation pausiert':'Keine Kontaktsynchronisation';text.classList.toggle('am-error',!!issues.length)}catch(e){if(box.isConnected){text.textContent='Synchronisation konnte nicht geprüft werden';text.classList.add('am-error')}}
}
async function openSync(c){
 if(!c||!await flush())return;closeMenus();M.syncDialog?.dialog.close();
 const dialog=E('dialog','am-sync-dialog'),head=E('header','am-sync-dialog-head'),body=E('div','am-sync-dialog-body');head.append(E('h2','','Synchronisation'),B('Schließen',()=>dialog.close()));dialog.append(head,E('p','am-sub',name(c)),body);M.root.append(dialog);M.syncDialog={dialog,body};
 dialog.addEventListener('close',()=>{if(M.syncDialog?.dialog===dialog)M.syncDialog=null;dialog.remove();const status=$('.am-contact-sync');if(status&&M.selected===identity(c)){status.replaceChildren();syncStatus(status,c)}});dialog.showModal();await drawSync(body,c);
}
async function drawSync(body,c){
 if(!online()){body.append(E('p','am-sub','Automatische Kontaktsynchronisation steht im Online-Modus zur Verfügung.'));return}
 const loading=E('p','am-sub','Verbindungen werden geladen …');body.append(loading);const key=identity(c),root=M.root;
 const fresh=()=>M.root===root&&M.selected===key&&M.syncDialog?.body===body&&body.isConnected;
 try{
  const data=await request('sync?'+new URLSearchParams(ref(c)));if(!fresh())return;body.replaceChildren(E('p','am-sub','Gemeinsame Kontaktdaten werden mit dem gewählten Online-Kontakt abgeglichen. Fallbezogene Referenzen und Notizen bleiben hier. Der automatische Abgleich läuft, solange der Server läuft; gleichzeitige Änderungen werden zur Entscheidung angezeigt.'));
  const labels={paused:'Abgleich pausiert',pending:'Bereit zum ersten Abgleich',synced:'Abgeglichen',conflict:'Entscheidung erforderlich',missing:'Online-Kontakt fehlt',uncertain:'Online-Anlage wird geprüft',creating:'Online-Kontakt wird angelegt',error:'Abgleich prüfen',trash:'Aus dem Papierkorb wiederhergestellt · Abgleich pausiert'};
  const reload=async()=>{if(fresh()){if(ref(c).caseId)await refreshCase(ref(c).caseId);if(c.__buero)await window.__baLoadServerBuero?.();M.bundle=await request('contact?'+new URLSearchParams(ref(c)));await cacheBundle(M.bundle,ref(c));await drawSync(body,c)}};
  for(const b of data.bindings){const box=section(b.label+' · '+b.book);box.append(E('p','am-sub',(b.enabled?'Automatisch aktiv':'Pausiert')+' · '+(labels[b.status]||b.status)),E('p','am-sub',b.lastSyncedAt?'Zuletzt: '+dateLabel(b.lastSyncedAt):'Noch kein vollständiger Abgleich'));if(b.error)box.append(E('p','am-sync-error',b.error));
   if(b.conflict){const choices={};for(const field of b.conflict.fields){const row=E('div','am-sync-choice');row.append(E('strong','',LABELS[field]||field));for(const side of ['local','remote']){const label=E('label'),radio=E('input');radio.type='radio';radio.name='sync-'+b.id+'-'+field;radio.value=side;radio.onchange=()=>choices[field]=side;const value=E('span','', (side==='local'?'Hier: ':'Online: ')+displayValue(b.conflict[side][field]));label.append(radio,value);row.append(label)}box.append(row)}if(b.canManage&&b.enabled)box.append(B('Auswahl übernehmen und abgleichen',async()=>{if(b.conflict.fields.some(f=>!choices[f]))throw Error('Bitte für jedes abweichende Feld einen Stand auswählen.');await request('sync/run',{bindingId:b.id,version:b.version,resolution:choices});await reload()},'primary'))}
   if(b.canManage){if(b.enabled)box.append(B('Jetzt abgleichen',async()=>{await request('sync/run',{bindingId:b.id,version:b.version});await reload()}));box.append(B(b.enabled?'Abgleich pausieren':'Automatik aktivieren',async()=>{await request('sync',{bindingId:b.id,version:b.version,enabled:!b.enabled},'PATCH');await reload()}),B('Verknüpfung lösen',async()=>{if(confirm('Nur die Synchronisationsverknüpfung lösen? Der Kontakt bleibt hier und beim Online-Anbieter erhalten.')){await request('sync',{bindingId:b.id,version:b.version},'DELETE');await reload()}},'quiet'))}body.append(box);
  }
  if(!data.sources.length){body.append(E('p','am-sub','Noch keine geeignete Verbindung verfügbar. Microsoft, Google, Nextcloud oder iCloud zunächst in den bestehenden Verbindungs-Einstellungen einrichten.'));return}
  const box=section('Online-Kontakt verknüpfen'),source=E('select'),book=E('select'),remote=E('select'),search=E('input');search.type='search';search.placeholder='Online-Kontakte filtern';search.setAttribute('aria-label','Online-Kontakte filtern');let contacts=[],loaded=false;
  function field(label,input){const l=E('label','',label);l.append(input);box.append(l)}
  source.id='amSyncSource';book.id='amSyncBook';remote.id='amSyncRemote';for(const s of data.sources)source.append(new Option(s.label,s.id));
  function renderOptions(){const previous=remote.value;remote.replaceChildren(new Option('Bitte Online-Kontakt wählen …',''),new Option('Neuen Online-Kontakt anlegen','__new__'));for(const r of contacts.filter(r=>(r.label+' '+r.email).toLowerCase().includes(search.value.toLowerCase())))remote.append(new Option(r.label+(r.email?' · '+r.email:''),r.uid));if([...remote.options].some(o=>o.value===previous))remote.value=previous}
  function chooseBook(){contacts=[];loaded=false;renderOptions();remote.disabled=true;search.value=''}
  function chooseSource(){book.replaceChildren(...data.sources.find(s=>s.id===source.value).books.map(b=>new Option(b.label,b.ref)));chooseBook()}
  source.onchange=chooseSource;book.onchange=chooseBook;search.oninput=renderOptions;chooseSource();field('Verbindung',source);field('Adressbuch',book);
  box.append(B('Online-Kontakte laden',async()=>{const sourceId=source.value,bookRef=book.value;const result=await request('sync/remote',{...ref(c),connectionId:sourceId,book:bookRef});if(!fresh()||source.value!==sourceId||book.value!==bookRef)return;contacts=result.contacts;loaded=true;remote.disabled=false;renderOptions()}));field('Suchen',search);field('Online-Kontakt',remote);
  box.append(E('p','am-sub','Vor einer neuen Anlage vorhandene Online-Kontakte prüfen. Bei der Verknüpfung bestehender Kontakte werden abweichende Angaben zuerst verglichen.'),B('Automatischen Abgleich einrichten',async()=>{if(!loaded||!remote.value)throw Error('Bitte die Online-Kontakte laden und ein Ziel auswählen.');const result=await request('sync/link',{...ref(c),connectionId:source.value,book:book.value,uid:remote.value==='__new__'?'':remote.value});await request('sync/run',{bindingId:result.id});await reload()},'primary'));body.append(box);
 }catch(e){if(fresh()){loading.remove();body.append(E('p','am-sync-error',e.message),B('Erneut laden',()=>drawSync(body,c)))}}
}

const VIEW_IDS={quick:'amQuickFilter',tag:'amTagFilter',group:'amGroupFilter',query:'phase5AddressSearchV154',status:'phase5AddressStatusV154',city:'phase5AddressCityV154',role:'phase5AddressRoleV154',institution:'phase5AddressInstitutionV154',kind:'phase5AddressKindV154',sortBy:'phase5AddressSortV154',direction:'phase5AddressDirectionV154',nameOrder:'phase5AddressNameOrderV154'};
function viewMenu(){
 const root=M.root,menu=E('details','am-menu am-views');menu.append(E('summary','am-btn','Ansichten'));
 const body=E('div','am-menu-body'),label=E('label','','Gespeicherte Ansicht'),select=E('select');select.id='amSavedViews';label.append(select);body.append(label);menu.append(body);
 let views=[],busy=true,chosenId='';const actions=[];
 const current=()=>views.find(v=>v.id===select.value);
 const sync=()=>{select.disabled=busy;for(const [button,needsView] of actions)button.disabled=busy||(needsView&&!current())};
 const fill=(rows,id=select.value)=>{views=rows;select.replaceChildren(new Option('Ansicht auswählen …',''));for(const v of views)select.append(new Option(v.label,v.id));select.value=views.some(v=>v.id===id)?id:'';chosenId=select.value;sync()};
 const load=async()=>fill(online()?(await request('views')).views:state.ui.addressbookViews||[]);
 function action(text,fn,needsView=false){const button=E('button','am-btn',text);button.type='button';actions.push([button,needsView]);button.onclick=async()=>{
  if(button.disabled)return;busy=true;sync();try{if(await flush()){await fn();reload.hidden=true}}catch(e){reload.hidden=false;if(M.root===root)message(e.message,true)}finally{busy=false;sync()}
 };return button}
 select.onchange=async()=>{const previous=chosenId;busy=true;sync();try{if(!await flush()){select.value=previous;return}chosenId=select.value;const v=current();if(!v)return;for(const [k,id] of Object.entries(VIEW_IDS)){const el=root.querySelector('#'+id);if(!el)continue;const val=k==='quick'&&v.filters[k]==='favorite'?'caseFavorite':v.filters[k]||'';if(el.tagName==='SELECT'&&val&&![...el.options].some(o=>o.value===val))el.append(new Option(val,val));el.value=val}root.querySelector('#amMissingEmail').checked=v.filters.missingEmail==='yes';window.phase5RenderAddressbookV154();menu.open=false}catch(e){message(e.message,true)}finally{busy=false;sync()}};
 async function saveView(mode='create'){
  const old=current();if(mode!=='create'&&!old)throw Error('Bitte zuerst eine Ansicht wählen.');
  const name=mode==='update'?old.label:prompt(mode==='rename'?'Ansicht umbenennen:':'Aktuelle Filter speichern als:',mode==='rename'?old.label:'');
  if(name===null)return;if(!name.trim())throw Error('Bitte einen Namen angeben.');
  const row={id:mode==='create'?crypto.randomUUID():old.id,label:name.trim(),filters:mode==='rename'?old.filters:{...M.view},version:mode==='create'?0:old.version};
  if(online())fill((await request('views',row,'PUT')).views,row.id);
  else{state.ui.addressbookViews=[...(state.ui.addressbookViews||[]).filter(v=>v.id!==row.id),{...row,version:row.version+1}];saveState();fill(state.ui.addressbookViews,row.id)}
  if(M.root===root)message(mode==='update'?'Ansicht aktualisiert':'Ansicht gespeichert');
 }
 const reload=action('Ansichten neu laden',async()=>{await load();message('Ansichten neu geladen · Ihre aktuellen Filter bleiben erhalten')});reload.hidden=true;
 body.append(action('Aktuelle Filter speichern',()=>saveView()),action('Ansicht aktualisieren',()=>saveView('update'),true),E('p','am-sub','Aktualisieren ersetzt die Filter der ausgewählten Ansicht. Ihr Name bleibt erhalten.'),action('Ansicht umbenennen',()=>saveView('rename'),true),action('Ansicht löschen',async()=>{
  const v=current();if(!confirm('Ansicht „'+v.label+'“ löschen?'))return;
  if(online())fill((await request('views',{id:v.id,version:v.version},'DELETE')).views);
  else{state.ui.addressbookViews=(state.ui.addressbookViews||[]).filter(x=>x.id!==v.id);saveState();fill(state.ui.addressbookViews)}
  message('Ansicht gelöscht');
 },true),reload);
 sync();load().catch(e=>{reload.hidden=false;if(M.root===root)message(e.message,true)}).finally(()=>{busy=false;sync()});return menu;
}
// Bearbeitungsformulare halten ihre Ausgangsversion fest; Konflikte überschreiben keine fremden Daten.
async function rebaseSmall(s,remote,label){
 const before=JSON.parse(s.initial),own=smallValues(s),changed=Object.fromEntries(Object.keys(own).filter(k=>own[k]!==String(before[k]||'')).map(k=>[k,own[k]]));
 const difference=Object.keys(changed).map(k=>(LABELS[k]||({label:'Bezeichnung',country:'Land'})[k]||k)+': aktuell „'+(remote[k]||'—')+'“ / Ihre Eingabe „'+changed[k]+'“').join('\n');
 if(!confirm(label+' laden und Ihre offenen Änderungen darauf anwenden? Andere Angaben bleiben erhalten.\n\n'+difference))return false;
 for(const k of Object.keys(own))s.form.elements[k].value=changed[k]??remote[k]??'';return true;
}
function drawAvailability(body,c,d){
 const view=detailView(body,'Erreichbarkeit','Bevorzugte Kontaktwege, Telefonzeiten, Abwesenheiten und Vertretung.','am-availability'),actions=E('div','am-view-actions');actions.append(B('Erreichbarkeit bearbeiten',()=>edit(c,{},'availability'),'quiet'));view.append(actions);
 const hasDetails=profile=>['preferredChannel','phoneHours','absentFrom','absentUntil','absenceNote','substituteContactId','substitutePersonId'].some(k=>profile[k]);
 const fields=(card,profile)=>{const grid=E('div','am-availability-fields');info(grid,'Bevorzugter Kontaktweg',CHANNELS[profile.preferredChannel]);info(grid,'Telefonzeiten',profile.phoneHours);info(grid,'Abwesend ab',dateLabel(profile.absentFrom));info(grid,'Abwesend bis',dateLabel(profile.absentUntil));card.append(grid);info(card,'Hinweis',profile.absenceNote)};
 if(hasDetails(d)){
  const card=section('Allgemeiner Kontakt');card.classList.add('am-view-card');fields(card,d);
  if(d.substituteContactId){const substitute=(window.__baModernContacts?.()||[]).find(x=>x.id===d.substituteContactId),links=E('div','am-view-actions');links.append(B('Vertretung: '+(substitute?name(substitute):'Zentralen Kontakt öffnen'),()=>openContact(d.substituteContactId)));card.append(links)}view.append(card);
 }else emptyView(view,'Noch keine Erreichbarkeit hinterlegt','Hinterlegen Sie Telefonzeiten, Abwesenheiten, eine Vertretung oder den bevorzugten Kontaktweg für diesen Kontakt.');
 const p=person();if(p){
  const card=section(p.name);card.classList.add('am-view-card');card.append(E('p','am-sub','Ansprechpartner'));
  if(hasDetails(p))fields(card,p);else card.append(E('p','am-sub','Für diesen Ansprechpartner sind noch keine eigenen Angaben zur Erreichbarkeit hinterlegt.'));
  const links=E('div','am-view-actions'),replacement=(d.people||[]).find(x=>x.id===p.substitutePersonId);if(replacement)links.append(B('Vertretung: '+replacement.name,()=>{$('#amPerson').value=replacement.id;M.personIds.set(identity(c),replacement.id);drawTab(c)}));links.append(B('Ansprechpartner bearbeiten',()=>editPerson(c,p)));card.append(links);view.append(card);
 }
}
async function openContact(id){await window.__abOpenContact(id,'')}
function editAssociation(c,a){let version=a.version;const target={scope:'case',caseId:a.caseId,id:a.contactId,localKey:a.localKey||''};smallForm('Fallangaben: '+a.label,['role','fileNumber','processNumber','customerNumber'].map(k=>[k,LABELS[k],a[k]]),async values=>{const bundle=await request('contact',{...target,version,patch:values},'PATCH');version=bundle.version;await cacheBundle(bundle,target);target.id=bundle.contact.id;target.localKey='';c=selected()||c;M.bundle=await request('contact?'+new URLSearchParams(ref(c)))},async s=>{const fresh=await request('contact?'+new URLSearchParams(target));if(!await rebaseSmall(s,fresh.contact,'Aktuelle Fallangaben'))return false;version=fresh.version;return true})}
function purposeLabel(p){return ({document:'Alle Dokumente',mail:'E-Mail','role:court':'Gericht','role:doctor':'Arzt','role:insurance':'Versicherung'})[p]||(p.startsWith('report:')?'Schreiben: '+((typeof REPORTS!=='undefined'?REPORTS:[]).find(r=>r.id===p.slice(7))?.title||p.slice(7)):p)}
function editStandards(c,a){
 const body=$('.am-tab-body');body.replaceChildren();const s=section('Standardempfänger · '+a.label),label=E('label','','Rolle oder Schreibentyp'),select=E('select');select.id='amStandardPurpose';for(const p of ['document','mail','role:court','role:doctor','role:insurance'])select.append(new Option(purposeLabel(p),p));for(const r of typeof REPORTS!=='undefined'?REPORTS:[])if(!String(r.id).startsWith('buero_'))select.append(new Option(r.title||r.label||r.id,'report:'+r.id));label.append(select);s.append(E('p','am-sub','Ein Standard je Fall und Zweck. Ein bestimmter Schreibentyp hat Vorrang vor Rolle und allgemeinem Dokumentstandard. Eine manuelle Empfängerauswahl bleibt erhalten.'),label,E('p','am-sub','Empfänger: '+(person()?.name||name(c))),B('Als Standard festlegen',()=>setStandard(c,a,select.value,false),'primary'),B('Diesen Standard entfernen',()=>setStandard(c,a,select.value,true)),B('Zurück',()=>drawTab(c)));if(typeof currentReport!=='undefined'&&a.caseId===activeCase()){const role=E('select');role.append(new Option('Keine Rollenvorgabe',''),new Option('Gericht','court'),new Option('Arzt','doctor'),new Option('Versicherung','insurance'));role.value=state.ui?.exportOptions?.[currentReport]?.recipientRole||'';const l=E('label','','Rolle für das aktuelle Schreiben');l.append(role);s.append(l,B('Rolle für aktuelles Schreiben speichern',()=>{state.ui.exportOptions=state.ui.exportOptions||{};state.ui.exportOptions[currentReport]={...(state.ui.exportOptions[currentReport]||{}),recipientRole:role.value};saveState();message('Empfängerrolle gespeichert')}));}body.append(s);
}
async function followup(c){
 const r=ref(c),caseId=r.scope==='case'?r.caseId:activeCase();if(!caseId)throw Error('Bitte einen Fall für die Rückmeldung öffnen.');const link=currentLink(c,person());let todoId='';const followupId=crypto.randomUUID();let baseVersion='';
 smallForm('Rückmeldung vereinbaren',[['name','Anlass',''],['dueAt','Wiedervorlage am',''],['description','Vereinbarung / Notiz','']],async v=>{if(online()){const result=await request('followup',{...r,targetCaseId:caseId,followupId,baseVersion,personId:link.personId,patch:v});baseVersion=result.version;M.bundle=await request('contact?'+new URLSearchParams(r));return}const payload={title:'Wiedervorlage: '+v.name,description:v.description,dueAt:v.dueAt+'T00:00:00',itemType:'followup',caseId,caseLabel:window.__onlineCaseCache?.get(caseId)?.label||'',sourceType:'contact',sourceId:r.id,sourceModule:'addressbook',sourceRef:JSON.stringify({contactLink:link}),connectionId:'local'};if(todoId)await window.__todoUpdateItem(todoId,payload);else{const result=await window.__todoCreateItem(payload);todoId=result?.id||result?.todo?.id;if(!todoId)throw Error('Die Wiedervorlage wurde gespeichert. Bitte die Ansicht neu öffnen.')}if(online())M.bundle=await request('contact?'+new URLSearchParams(r))});
}
async function openCommunication(item){if(item.kind==='mail'){await window.__mxOpenMsg(item.accountId,item.folder,item.uid);return}if(item.kind==='document'){if(item.caseId!==activeCase())await window.__abSwitchCase(item.caseId);if(item.caseId!==activeCase())throw Error('Der zugehörige Fall konnte nicht geöffnet werden.');window.phase4OpenHistoryEntry(item.sourceId);return}if(item.kind==='followup'){await window.openFollowupsWorkspace(item.workspaceId||(item.sourceId?'todo:'+item.sourceId:''));return}return openDoku(item)}
async function syncMail(c,force=false){
 if(!online()||M.tab!=='communication')return;const key=identity(c),root=M.root;if(M.mailSync?.key===key&&(M.mailSync.running||(!force&&Date.now()-M.mailSync.at<60000)))return;
 const run=M.mailSync={key,running:true,at:Date.now(),text:'Nachrichten werden abgeglichen …'},current=()=>M.mailSync===run&&M.root===root&&root.isConnected&&M.selected===key&&M.tab==='communication';let cursor;
 try{do{
  const result=await request('communications/sync',{...ref(c),...(cursor?{cursor}:{})});cursor=result.cursor;
  run.text=result.done?(result.errors.length?'Teilweise aktualisiert · '+result.errors.join(' '):'Nachrichten aktuell · '+result.checked+' geprüft'):'Nachrichtenabgleich läuft · '+result.checked+' geprüft';
  if(!current())break;const el=$('#amMailSync');if(el)el.textContent=run.text;
  if(result.done&&!M.small&&!M.editor){const bundle=M.bundle,load=M.load,result=await request('communications?'+new URLSearchParams(ref(c)));if(current()&&M.bundle===bundle&&M.load===load&&!M.small&&!M.editor){bundle.communications=result.items;bundle.communicationCursor=result.nextCursor;drawTab(c)}}
 }while(cursor&&current());if(cursor)run.text='Abgleich unterbrochen · erneut aktualisieren';
 }catch(e){run.text='Nachrichten konnten nicht vollständig aktualisiert werden.';if(current()){const el=$('#amMailSync');if(el)el.textContent=run.text;throw e}}finally{run.running=false}}
function editPerson(c,p){
 const id=p?.id||crypto.randomUUID();let base=p||{},baseVersion=M.bundle?.personVersions?.[id]||'';
 const fields=[['name','Name'],['department','Abteilung'],['role','Funktion'],['email','E-Mail'],['phone','Telefon'],['fax','Fax'],['salutation','Anrede'],['preferredChannel','Bevorzugter Kontaktweg'],['phoneHours','Telefonzeiten'],['absentFrom','Abwesend ab'],['absentUntil','Abwesend bis'],['absenceNote','Hinweis zur Abwesenheit'],['substitutePersonId','Vertretung innerhalb der Institution']];
 const formState=smallForm(p?'Ansprechpartner bearbeiten':'Neuer Ansprechpartner',fields.map(([k,label])=>[k,label,base[k],k==='preferredChannel'?Object.entries(CHANNELS):k==='substitutePersonId'?(c.people||[]).filter(x=>x.id!==id).map(p=>[p.id,p.name]):undefined,true]),async values=>{
  values={...values,contactWays:JSON.parse(values.contactWays||'[]')};let bundle;if(online())bundle=await request('person',{...ref(c),personId:id,baseVersion,patch:{...base,...values}},'PATCH');else{const people=[...(api().contacts().find(x=>identity(x)===identity(c))?.people||c.people||[])],next=window.__abContactTools.withWays({...base,...values,id},base),i=people.findIndex(x=>x.id===id);if(i>=0)people[i]=next;else people.push(next);bundle=await savePatch(c,{people})}
  base=bundle.contact.people.find(x=>x.id===id)||{};baseVersion=bundle.personVersions?.[id]||'';await cacheBundle(bundle,ref(c));M.bundle=bundle;for(const [key] of fields){const input=formState.form.elements[key];if(input.value===(values[key]||''))input.value=base[key]||''}if(waysValue.value===JSON.stringify(values.contactWays)&&waysValue.value!==JSON.stringify(base.contactWays||[])){waysValue.value=JSON.stringify(base.contactWays||[]);renderWays()}
 },async s=>{
  const fresh=await request('contact?'+new URLSearchParams(ref(c))),remote=fresh.contact.people?.find(x=>x.id===id)||{},own=smallValues(s),changed=Object.fromEntries(fields.filter(([k])=>String(own[k]||'')!==String(base[k]||'')).map(([k])=>[k,own[k]]));
  const difference=Object.keys(changed).map(k=>(fields.find(x=>x[0]===k)?.[1]||k)+': aktuell „'+(remote[k]||'—')+'“ / Ihre Eingabe „'+changed[k]+'“').join('\n');
  const ownWays=JSON.parse(own.contactWays||'[]'),waysChanged=JSON.stringify(ownWays)!==JSON.stringify(base.contactWays||[]);
  if(!confirm('Aktuellen Ansprechpartner laden und Ihre Änderungen darauf anwenden? Andere Felder bleiben erhalten.\n\n'+difference))return false;
  const mergedWays=waysChanged?CE.merge(base.contactWays||[],ownWays,remote.contactWays||[]):remote.contactWays||[];base=remote;baseVersion=fresh.personVersions?.[id]||'';for(const [k] of fields)s.form.elements[k].value=changed[k]??remote[k]??'';waysValue.value=JSON.stringify(mergedWays);renderWays();return true;
 });
 const waysValue=E('input');waysValue.type='hidden';waysValue.name='contactWays';waysValue.value=JSON.stringify(base.contactWays||[]);formState.form.append(waysValue);
 const waysSection=section('Benannte Kontaktwege');formState.form.querySelector('.am-small-footer').before(waysSection);const renderWays=CE.ways(waysSection,()=>JSON.parse(waysValue.value),ways=>{waysValue.value=JSON.stringify(ways);waysValue.dispatchEvent(new Event('input',{bubbles:true}))});
 formState.validate=()=>window.__abContactTools.ways(JSON.parse(waysValue.value));formState.initial=JSON.stringify(smallValues(formState));
}
async function deletePerson(c,p){if(!confirm('Ansprechpartner „'+p.name+'“ entfernen? Historische Dokumentation bleibt erhalten.'))return;if(!online()){await savePatch(c,{people:(api().contacts().find(x=>identity(x)===identity(c))?.people||c.people||[]).filter(x=>x.id!==p.id)});return}const bundle=await request('person',{...ref(c),personId:p.id,baseVersion:M.bundle?.personVersions?.[p.id]||'',remove:true},'PATCH');await cacheBundle(bundle,ref(c));M.bundle=bundle;window.phase5RenderAddressbookV154()}
function assign(c){
 let source={...M.bundle.contact},sourceVersion=M.bundle.version;const sourceRef=ref(c);
 const associated=new Set((M.bundle?.associations||[]).map(a=>a.caseId));
 const entries=[...(DC.enabled()?DC.cases().entries():window.__onlineCaseCache?.entries()||[])].filter(([id])=>!associated.has(id)).map(([id,e])=>[id,e.label||id]);
 if(!entries.length)throw Error('Der Kontakt ist bereits allen verfügbaren Fällen zugeordnet.');
 const helpers=window.__abAssignmentData,assignmentId=crypto.randomUUID(),drafts=new Map();let context=null,loadedCase='',epoch=0,chosen=null,loadError='',saved=false;
 const s=smallForm('Einem weiteren Fall zuordnen',[['targetCaseId','Fall','',entries],...helpers.fields.map(k=>[k,k==='role'?'Rolle im Zielfall':(k==='customerNumber'?'Kundennummer':LABELS[k])+' im Zielfall',k==='role'?source.role:''])],async values=>{
  const controls=[...s.form.querySelectorAll('input,select,button')].map(el=>[el,el.disabled]);for(const [el] of controls)el.disabled=true;
  try{const bundle=await request('assign',{...sourceRef,...values,sourceVersion,assignmentId,targetContactId:chosen?.id||'',targetContactKey:chosen?.localKey||'',targetContactVersion:chosen?.version||''});
   saved=true;await cacheBundle(bundle,sourceRef);M.bundle=bundle;
  }finally{for(const [el,disabled] of controls)el.disabled=disabled}
 },async()=>{
  if(!confirm('Aktuelle Quell- und Zielfalldaten laden? Ihre eigenen Eingaben bleiben für die erneute Prüfung erhalten.'))return false;
  const fresh=await request('contact?'+new URLSearchParams(sourceRef));source={...fresh.contact};sourceVersion=fresh.version;info.querySelector('strong').textContent=name(source);
  for(const b of s.form.querySelectorAll('.am-assignment-copy'))b.textContent='Aus Ausgangsfall übernehmen: '+(source[b.dataset.field]||'—');
  await load();return !!context;
 });
 // Eine neue Verknüpfung wird erst nach Prüfung der vorgeschlagenen Zielfalldaten angelegt.
 s.manual=true;s.form.querySelector('p').textContent='Angaben prüfen und mit „Fertig“ verknüpfen. Weitere Änderungen werden online automatisch gespeichert.';
 const info=E('div','am-assignment-info');info.append(E('strong','',name(source)),E('p','am-sub','Anschriften, Kontaktwege und Ansprechpartner werden gemeinsam gepflegt. Rolle, Aktenzeichen, Vorgangsnummer und Kundennummer gehören jeweils zum gewählten Fall.'));
 const result=E('div','am-assignment-result');result.setAttribute('aria-live','polite');s.form.querySelector('label').before(info);s.form.elements.targetCaseId.closest('label').after(result);
 const notes={},manual=new Set();
 for(const k of helpers.fields){
  const input=s.form.elements[k],label=input.closest('label'),note=E('small','am-sub');note.id='amAssignmentOrigin_'+k;input.setAttribute('aria-describedby',note.id);label.append(note);notes[k]=note;
  input.addEventListener('input',()=>{manual.add(k);notes[k].textContent='Eigene Angabe für den Zielfall'});
  if(k!=='role'&&sourceRef.scope==='case'&&source[k]){const copy=B('Aus Ausgangsfall übernehmen: '+source[k],()=>{input.value=source[k];input.dispatchEvent(new Event('input',{bubbles:true}));notes[k].textContent='Aus Ausgangsfall übernommen – bitte für den Zielfall prüfen'},'quiet am-assignment-copy',true);copy.dataset.field=k;copy.disabled=true;label.after(copy)}
 }
 function remember(){if(loadedCase)drafts.set(loadedCase,{values:Object.fromEntries(helpers.fields.map(k=>[k,s.form.elements[k].value])),manual:[...manual],chosenKey:chosen?.id||chosen?.localKey||'__new__'})}
 function prefill(){const suggestion=helpers.suggest({...source,role:manual.has('role')?s.form.elements.role.value:source.role},context,chosen);for(const k of helpers.fields)if(!manual.has(k)){s.form.elements[k].value=suggestion.values[k];notes[k].textContent=suggestion.origins[k]||'Keine passende Angabe im Zielfall bekannt'}if(!manual.has('fileNumber'))notes.fileNumber.textContent=suggestion.origins.fileNumber||'Kein passendes Aktenzeichen im Zielfall bekannt'}
 function render(){
  result.replaceChildren();const candidates=helpers.matches(source,context.contacts),draft=drafts.get(loadedCase),byKey=k=>candidates.find(x=>(x.id||x.localKey)===k);
  chosen=draft?byKey(draft.chosenKey)||null:candidates.length===1?candidates[0]:null;
  const target=E('select');target.setAttribute('aria-label','Kontakt im Zielfall');target.append(new Option('Neue Fallverknüpfung anlegen','__new__'));for(const x of candidates)target.append(new Option([name(x),x.role,x.fileNumber].filter(Boolean).join(' · '),x.id||x.localKey));
  target.value=chosen?.id||chosen?.localKey||'__new__';
  if(candidates.length){const label=E('label','','Bereits im Zielfall vorhanden');label.append(target);result.append(label);const hint=E('p','am-sub');hint.textContent='Den vorhandenen Eintrag verknüpfen, um doppelte Kontakte zu vermeiden. Seine Fallangaben bleiben erhalten; gemeinsame Kontaktdaten werden aus dem oben genannten Kontakt übernommen.';result.append(hint)}else result.append(E('p','am-sub','Eine neue Fallverknüpfung wird angelegt. Bekannte Angaben des Zielfalls sind vorbelegt.'));
  const differences=E('div');result.append(differences);
  function compare(){differences.replaceChildren();if(!chosen)return;for(const k of Object.keys(LABELS).filter(k=>!helpers.fields.includes(k)&&!['status','note','_category','_standardRecipients'].includes(k))){if(JSON.stringify(chosen[k]??null)===JSON.stringify(source[k]??null))continue;differences.append(E('p','am-sub',(LABELS[k]||k)+': '+displayValue(chosen[k])+' → '+displayValue(source[k])))}if(differences.childElementCount)differences.prepend(E('strong','','Gemeinsame Angaben beim Verknüpfen'))}
  target.onchange=()=>{chosen=byKey(target.value)||null;manual.clear();prefill();compare();s.form.oninput()};
  prefill();if(draft){for(const k of draft.manual){manual.add(k);s.form.elements[k].value=draft.values[k];notes[k].textContent='Eigene Angabe für diesen Zielfall'}}compare();
 }
 async function load(){
  remember();const caseId=s.form.elements.targetCaseId.value,token=++epoch;loadedCase='';context=null;chosen=null;loadError='';manual.clear();result.textContent=caseId?'Bekannte Angaben werden geladen …':'Bitte einen Zielfall wählen.';
  for(const k of helpers.fields){s.form.elements[k].value=k==='role'?source.role||'':'';s.form.elements[k].disabled=true;notes[k].textContent=''}for(const b of s.form.querySelectorAll('.am-assignment-copy'))b.disabled=true;
  if(!caseId)return;
  try{const data=await request('assignment-context?'+new URLSearchParams({...sourceRef,targetCaseId:caseId}));if(token!==epoch||M.small!==s)return;context=data;loadedCase=caseId;render()}
  catch(e){if(token!==epoch||M.small!==s)return;loadError=e.message;result.replaceChildren(E('p','am-error',e.message),B('Angaben erneut laden',()=>{s.processing=load();return s.processing},'',true))}
  finally{if(token===epoch&&M.small===s&&context){for(const k of helpers.fields)s.form.elements[k].disabled=false;for(const b of s.form.querySelectorAll('.am-assignment-copy'))b.disabled=false}}
 }
 s.form.elements.targetCaseId.addEventListener('change',()=>{s.processing=load()});
 s.form.elements.role.addEventListener('change',()=>{if(context&&!manual.has('fileNumber'))prefill()});
 s.validate=()=>{if(saved)throw Error('Die Verknüpfung wurde bereits angelegt. Bitte die Fallansicht neu öffnen.');if(!context||loadedCase!==s.form.elements.targetCaseId.value)throw Error(loadError||'Bitte den Zielfall wählen und die bekannten Angaben abwarten.')};
 s.processing=load();
}


async function detach(c,a){if(!confirm('Die zentrale Verknüpfung für „'+a.label+'“ lösen? Der Kontakt bleibt als eigenständiger Fallkontakt erhalten.'))return;const bundle=await request('detach',{...ref(c),targetCaseId:a.caseId,contactId:a.contactId,localKey:a.localKey||''});await cacheBundle(bundle,ref(c));await refreshCase(a.caseId);if(M.selected===identity(c)){M.bundle=bundle;drawTab(c)}}
async function setStandard(c,a,purpose,remove){const p=person(),wasSelected=M.selected===identity(c);const bundle=await request('standard',{caseId:a.caseId,id:a.contactId,localKey:a.localKey||'',purpose,personId:p?.id||'',remove});await cacheBundle(bundle,{scope:'case',caseId:a.caseId,id:a.contactId,localKey:a.localKey||''});await refreshCase(a.caseId);if(wasSelected){c=selected()||c;const fresh=await loadDetails(c);if(fresh)drawTab(c)}}
async function restore(c,h){if(!confirm('Die angezeigte Änderung rückgängig machen? Dies wird als neue Änderung protokolliert.'))return;if(!online()){const patch={};for(const [k,v] of Object.entries(h.changes))if(Object.hasOwn(LABELS,k)&&k!=='_standardRecipients')patch[k]=v.before??(['people','addresses','contactWays','tags','groups','customFields'].includes(k)?[]:'');if(patch.addresses&&(patch.preferredAddressId??c.preferredAddressId)&&!patch.addresses.some(a=>a.id===(patch.preferredAddressId??c.preferredAddressId)))patch.preferredAddressId='';if(!(patch.institution??c.institution)&&!(patch.lastName??c.lastName))throw Error('Die Anlage eines Kontakts lässt sich hier nicht rückgängig machen.');await savePatch(c,patch);return}const bundle=await request('restore',{...ref(c),historyId:h.id,version:M.bundle.version});await cacheBundle(bundle,ref(c));M.bundle=bundle;window.phase5RenderAddressbookV154()}
const mergeRequests=new Map();let mergeEpoch=0;
const mergeScore=c=>['institution','firstName','lastName','role','email','phone','mobile','street','city','postal','fileNumber','iban'].filter(k=>String(c[k]||'').trim()).length;
function applyMergeResult(caseId,result,removedId){
 const targets=[caseId===activeCase()?state.caseData:null,window.__onlineCaseCache?.get(caseId)?.data].filter(Boolean);
 for(const cd of new Set(targets)){cd.contacts=result.contacts;cd.contactMerges=[...(cd.contactMerges||[]).filter(x=>!x._serverMerge&&x.id!==removedId),...result.merges]}
 if(caseId===activeCase())saveState();
}
window.__abLoadModernMerges=async caseId=>{const epoch=mergeEpoch,result=await request('merges?'+new URLSearchParams({caseId}));if(epoch===mergeEpoch&&!window.__abMergeBusy)applyMergeResult(caseId,result);return result};
window.__abModernMerge=async(groups,caseId)=>{
 if(window.__abMergeBusy)throw Error('Bitte die laufende Zusammenführung abwarten.');window.__abMergeBusy=true;mergeEpoch++;
 try{const snapshot=await request('merges?'+new URLSearchParams({caseId}));const plans=groups.map(g=>({ids:g.map(c=>c.id),survivorId:g.slice().sort((a,b)=>(Number(!!b.centralContactId)-Number(!!a.centralContactId))||(Number(!!b.id)-Number(!!a.id))||(mergeScore(b)-mergeScore(a)))[0].id,versions:Object.fromEntries(g.map(c=>[c.id,snapshot.versions[c.id]]))}));
  const key=JSON.stringify([caseId,plans.map(p=>[p.ids,p.survivorId])]),operationId=mergeRequests.get(key)||crypto.randomUUID();mergeRequests.set(key,operationId);
  const result=await request('merge',{caseId,operationId,groups:plans});applyMergeResult(caseId,result);mergeRequests.delete(key);return result;
 }finally{window.__abMergeBusy=false}
};
window.__abModernUnmerge=async(record,caseId)=>{
 if(window.__abMergeBusy)throw Error('Bitte den laufenden Vorgang abwarten.');window.__abMergeBusy=true;mergeEpoch++;
 try{const snapshot=await request('merges?'+new URLSearchParams({caseId}));const result=await request('unmerge',{caseId,id:record.id,...(!record._serverMerge?{legacy:record,versions:snapshot.versions}:{})});applyMergeResult(caseId,result,record.id);return result}finally{window.__abMergeBusy=false}
};
window.__abMailDokuLink=function(caseId,to,preferred){
 const emails=String(to||'').toLowerCase().match(/[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9.-]+\.[a-z]{2,}/g)||[];
 const cd=String(caseId)===activeCase()?state.caseData:window.__onlineCaseCache?.get(String(caseId))?.data;
 if(preferred?.contactId&&(preferred.scope==='office'||preferred.caseId===String(caseId))&&preferred.snapshot?.email&&emails.includes(preferred.snapshot.email.toLowerCase()))return preferred;
 const hits=[];for(const c of cd?.contacts||[]){if(c.email&&emails.includes(c.email.toLowerCase()))hits.push(currentLink({...c,__caseId:caseId},null));for(const p of c.people||[])if(p.email&&emails.includes(p.email.toLowerCase()))hits.push(currentLink({...c,__caseId:caseId},p));}
 return hits.length===1?hits[0]:null;
};
window.__abPersonView=(c,id)=>personal(c,(c.people||[]).find(p=>p.id===id));
window.__abModernLink=currentLink;
window.__abContactsForCase=id=>String(id)===activeCase()?state.caseData.contacts:window.__onlineCaseCache?.get(String(id))?.data?.contacts||[];
window.__abOpenContact=async(id,caseId)=>{await window.__abSwitchCase(caseId||'__buero');if(caseId&&String(caseId)!==activeCase())throw Error('Der verknüpfte Fall konnte nicht geöffnet werden.');if(!visible())window.showImportedAddressbook();const c=api().contacts().find(c=>c.id===id);if(c){if(!M.rows.some(x=>identity(x)===identity(c))){for(const id of ['phase5AddressSearchV154','phase5AddressCityV154','phase5AddressRoleV154','phase5AddressInstitutionV154','amQuickFilter','amTagFilter','amGroupFilter']){const el=$('#'+id);if(el)el.value=''}$('#phase5AddressStatusV154').value='all';$('#phase5AddressKindV154').value='all';$('#amMissingEmail').checked=false}await choose(c)}else throw Error('Kontakt nicht mehr verfügbar.')};
const visible=()=>!!M.root?.isConnected&&!document.getElementById('modal')?.classList.contains('hidden');
window.__abModern={extraFilter:(rows,v)=>X.filter(rows,v),mount,render,jumpToLetter,active:visible,hold:()=>!!(visible()&&(M.editor||M.small)),selected,flush,edit,savePatch,refresh:()=>{if(visible())window.phase5RenderAddressbookV154()}};
window.__abReportRole=(id,eo)=>{const saved=state.ui?.exportOptions?.[id]?.recipientRole;if(['court','doctor','insurance'].includes(saved))return saved;if(['initial','annual_assets','annual_noassets','closing','court_approval','accounting','remuneration'].includes(id))return 'court';return ['doctor','insurance'].includes(eo?.recipientType)?eo.recipientType:''};
window.__abDefaultRecipient=function(purpose='document',reportId,role){
 const keys=[];if(purpose==='document'&&reportId)keys.push('report:'+reportId);if(role)keys.push('role:'+role);keys.push(purpose);
 for(const key of keys){const c=(state.caseData.contacts||[]).find(x=>!isEnded(x)&&Object.hasOwn(x._standardRecipients||{},key));if(c){const p=(c.people||[]).find(x=>x.id===c._standardRecipients[key]);return {contact:c,person:p||null,...personal(c,p)}}}return null;
};
// Die Anwendung hat mehrere spätere Empfänger-Renderer. Ansprechpartner deshalb auch an
// deren öffentlichen Ausgabegrenzen auflösen; die dauerhafte Schlüsselreferenz bleibt die Institution.
function recipientPerson(eo){if(eo?.recipientType!=='contact'&&eo?._resolvedRecipientType!=='contact')return null;const c=window.phase5FindContact?.(eo.recipientContactKey);const p=c?.people?.find(p=>p.id===eo.recipientPersonId);return c?personal(c,p):null}
function recipientLines(c){return [c.institution,[c.title,c.firstName,c.lastName].filter(Boolean).join(' '),[c.street,[c.house,c.houseLetter].filter(Boolean).join('')].filter(Boolean).join(' ')||(c.postbox?'Postfach '+c.postbox:''),[c.postal,c.city].filter(Boolean).join(' '),c.country||''].filter(Boolean)}
for(const key of ['exportRecipientHTML','phase3RecipientLines','resolveExportRecipientLabel']){const previous=window[key];if(typeof previous!=='function')continue;window[key]=function(eo){const c=recipientPerson(eo);if(!c)return previous.apply(this,arguments);const lines=recipientLines(c);return key==='phase3RecipientLines'?lines:key==='resolveExportRecipientLabel'?lines.join(', '):lines.map(s=>{const d=E('div','',s);return d.innerHTML}).join('<br>')}}
const oldHistory=window.phase4CreateHistory;if(typeof oldHistory==='function')window.phase4CreateHistory=function(eo){const h=oldHistory.apply(this,arguments),c=window.phase5FindContact?.(eo?.recipientContactKey);if(h&&!h.__buero&&c){h.contactLink=currentLink(c,(c.people||[]).find(p=>p.id===eo.recipientPersonId));saveState()}return h};
const previousOptions=window.getExportOptions;window.getExportOptions=function(id){
 const eo=previousOptions.apply(this,arguments),saved=state.ui?.exportOptions?.[id]||{};
 // Standardvorschlag erst nach allen älteren Exportadaptern auflösen. Eine ausdrücklich
 // gewählte Adresse (einschließlich einer Auswahl nur für diesen Export) hat weiter Vorrang.
 if(!String(id||'').startsWith('buero_')&&!saved.recipientContactKey&&(!saved.recipientType||saved.recipientType==='export')&&!eo._persistentRecipientType){const def=window.__abDefaultRecipient('document',id,window.__abReportRole(id,eo));if(def){eo.recipientType='contact';eo._resolvedRecipientType='contact';eo.recipientContactKey=def.contact.key||window.phase5ContactKey(def.contact);eo.recipientPersonId=def.person?.id||''}}
 const c=recipientPerson(eo);if(c){eo._effectiveContact=c;eo.recipientEmail=c.email||'';eo.recipientFax=c.fax||''}return eo;
};
// Safari hält einzelne früh deklarierte Ausgabe-Funktionen zusätzlich als globale Bindung.
try{getExportOptions=window.getExportOptions;phase3RecipientLines=window.phase3RecipientLines;exportRecipientHTML=window.exportRecipientHTML;resolveExportRecipientLabel=window.resolveExportRecipientLabel;phase4CreateHistory=window.phase4CreateHistory}catch(_e){}
setInterval(()=>{if(visible()&&M.tab==='communication'&&!M.editor&&!M.small&&selected())syncMail(selected()).catch(()=>{})},60000);
window.addEventListener('beforeunload',e=>{if((M.editor&&(M.editor.saving||M.editor.processing||Object.values(M.editor.unfinishedLabels||{}).some(v=>v.trim())||Object.keys(M.editor.pending).length))||smallDirty()||M.small?.saving){e.preventDefault();e.returnValue=''}});
window.addEventListener('mobileBeforeNavigate',e=>{if(window.__abMergeBusy){e.preventDefault();message('Bitte den laufenden Vorgang abwarten.');return}if(!visible()||(!M.editor&&!M.small))return;e.preventDefault();flush().then(ok=>{if(ok){M.editor=null;M.editRequest++;e.detail.proceed()}})});
document.addEventListener('pointerdown',e=>{if(visible()&&!e.target.closest('#addressbookModern .am-menu,#addressbookModern .am-filters'))closeMenus()});
window.addEventListener('resize',positionMenus);window.visualViewport?.addEventListener('resize',positionMenus);
const previousClose=window.closeModal;window.closeModal=function(){if(window.__abMergeBusy){window.toast?.('Bitte den laufenden Vorgang abwarten.');return}if(visible()&&(M.editor||M.small)){const self=this,args=arguments;return flush().then(ok=>{if(ok){M.editor=null;M.editRequest++;return previousClose.apply(self,args)}})}M.editRequest++;return previousClose.apply(this,arguments)};
const observer=new MutationObserver(()=>{if(!document.querySelector('#addressbookModern'))document.getElementById('modal')?.classList.remove('am-modal')});const modal=document.getElementById('modalBody');if(modal)observer.observe(modal,{childList:true});
/* Wird vom Build innerhalb des Adressbuchmoduls eingesetzt und verwendet dessen Autosave. */
const X=(()=>{
 const D=window.__abExtrasData,T=window.__abContactTools;
 let prefs={personal:[],cases:[]},ready=false,epoch=0,loading=Promise.resolve(),writes=Promise.resolve();
 const key=r=>JSON.stringify([r.scope,r.caseId||'',r.id||r.localKey]);
 const canonical=c=>c.centralContactId?{scope:'office',caseId:'',id:c.centralContactId}:ref(c);
 const usage=c=>prefs.personal.find(p=>key(p)===key(canonical(c)))||{};
 const caseFav=c=>ref(c).scope==='case'&&prefs.cases.some(p=>p.caseId===ref(c).caseId&&p.id===(c.id||ref(c).localKey));
 const serialize=work=>{const job=writes.catch(()=>{}).then(work);writes=job;return job};
 const localPrefs=()=>state.ui.addressbookOrganizer||(state.ui.addressbookOrganizer={personal:[],cases:[]});
 const redraw=()=>{if(M.root?.isConnected)window.phase5RenderAddressbookV154()};
 function load(root=M.root){const task=(async()=>{const token=++epoch;ready=false;prefs={personal:[],cases:[]};try{await writes.catch(()=>{});const result=online()?await request('preferences'):structuredClone(localPrefs());if(M.root!==root||token!==epoch)return;prefs=result;ready=true;redraw()}catch(e){if(M.root===root){message('Favoriten konnten nicht geladen werden: '+e.message,true);const box=$('.am-organizer');box?.append(B('Favoriten erneut laden',()=>load(root)))}}})();loading=task;return task}
 async function preference(c,action,value){
  if(!ready)throw Error('Favoriten werden noch geladen.');
  const root=M.root,r=ref(c),target=canonical(c);return serialize(async()=>{let result;
  if(online())result=await request('preferences',{...r,action,value});
  else{result=structuredClone(localPrefs());const k=key(target),p=result.personal.find(p=>key(p)===k)||{...target,id:target.id||target.localKey,favorite:false,lastUsedAt:''};
   if(action==='caseFavorite'){result.cases=result.cases.filter(x=>!(x.caseId===r.caseId&&x.id===(r.id||r.localKey)));if(value)result.cases.push({caseId:r.caseId,id:r.id||r.localKey})}
   else{p.lastUsedAt=new Date().toISOString();result.personal=[...result.personal.filter(x=>key(x)!==k),p];const recent=result.personal.filter(x=>x.lastUsedAt).sort((a,b)=>b.lastUsedAt.localeCompare(a.lastUsedAt)).slice(0,100);for(const row of result.personal)if(!recent.includes(row))row.lastUsedAt='';result.personal=result.personal.filter(x=>x.favorite||x.lastUsedAt)}
   state.ui.addressbookOrganizer=result;saveState();
  }
  if(M.root===root)prefs=result;return result;});
 }
 async function used(c){const r=ref(c),snapshot={...c,__buero:r.scope==='office',__caseId:r.caseId};try{await loading;await preference(snapshot,'used')}catch(e){message('Verwendung konnte nicht gespeichert werden: '+e.message,true)}}
 function migrateLocal(r,row){if(online()||r.id||!r.localKey||!row.id)return;const p=localPrefs();for(const entry of p.personal)if(entry.scope===r.scope&&entry.caseId===r.caseId&&(entry.id||entry.localKey)===r.localKey){entry.id=row.id;delete entry.localKey}if(r.scope==='case')for(const entry of p.cases)if(entry.caseId===r.caseId&&entry.id===r.localKey)entry.id=row.id;prefs=structuredClone(p)}
 function star(c){if(c.__viewMergeId||ref(c).scope!=='case')return null;const yes=caseFav(c),b=B(yes?'★':'☆',async()=>{await preference(c,'caseFavorite',!yes);redraw()},'am-star am-case-favorite');b.setAttribute('aria-label',(yes?'Fallfavorit entfernen: ':'Als Fallfavorit markieren: ')+name(c));b.title=yes?'Favorit für diesen Fall entfernen':'Als Favorit für diesen Fall markieren';b.setAttribute('aria-pressed',String(yes));b.disabled=!ready;return b}
 function heading(c,top,identityBlock){
  if(c.__viewMergeId)return;const favorite=star(c);if(favorite){favorite.replaceChildren(contactIcon('star'),E('span','','Fallfavorit'));top.querySelector('.am-contact-controls').append(favorite)}
  if(c.imageData){const img=photo(c,'am-contact-picture');if(img)identityBlock.prepend(img)}
 }
 function photo(c,cls){try{if(!D.imageData(c.imageData||''))return null}catch(_){return null}const img=E('img',cls);img.src=c.imageData;img.alt=c.imageKind==='logo'?'Logo von '+name(c):'Kontaktbild von '+name(c);img.loading='lazy';img.onerror=()=>img.remove();return img}
 function mount(menu,toolbar){
  menu.append(B('Synchronisationsübersicht',()=>dashboard('sync')),B('Datenqualität',()=>dashboard('quality')),B('Visitenkarte übernehmen',card));
  const bar=E('div','am-organizer'),f=state.ui.addressbookViewV154||{};if(f.quick==='favorite')f.quick='caseFavorite';
  const field=(id,label,options,value)=>{const l=E('label','',label),s=E('select');s.id=id;for(const [v,t] of options)s.append(new Option(t,v));s.value=value||'';s.onchange=redraw;l.append(s);bar.append(l)};
  field('amQuickFilter','Schnellzugriff',[['','Alle Kontakte'],['caseFavorite','Fallfavoriten'],['recent','Zuletzt verwendet']],f.quick);
  for(const [id,label,k] of [['amTagFilter','Schlagwort','tags'],['amGroupFilter','Gruppe','groups']]){const values=[...new Set(api().contacts().flatMap(c=>c[k]||[]))].sort((a,b)=>a.localeCompare(b,'de'));const val=f[k==='tags'?'tag':'group'];if(val&&!values.includes(val))values.push(val);field(id,label,[['','Alle'],...values.map(v=>[v,v])],val)}
  const clear=B('Nutzungsliste leeren',async()=>{if(!confirm('Ihre Liste „Zuletzt verwendet“ leeren? Favoriten bleiben erhalten.'))return;await serialize(async()=>{if(online())prefs=await request('recent',{},'DELETE');else{prefs=localPrefs();prefs.personal=prefs.personal.filter(p=>p.favorite).map(p=>({...p,lastUsedAt:''}));saveState()}});redraw()},'quiet');clear.classList.add('am-clear-recent');clear.hidden=f.quick!=='recent';bar.append(clear);
  toolbar.prepend(bar);load();
 }
 function filter(rows,v){if(v.quick==='favorite')v.quick='caseFavorite';for(const [id,k] of [['amTagFilter','tags'],['amGroupFilter','groups']]){const select=$('#'+id);if(!select)continue;const current=select.value,values=[...new Set(api().contacts().flatMap(c=>c[k]||[]))].sort((a,b)=>a.localeCompare(b,'de'));if(current&&!values.includes(current))values.push(current);if(JSON.stringify([...select.options].slice(1).map(o=>o.value))!==JSON.stringify(values)){select.replaceChildren(new Option('Alle',''),...values.map(x=>new Option(x,x)));select.value=current}}const clear=$('.am-clear-recent');if(clear)clear.hidden=v.quick!=='recent';let result=rows.filter(c=>(!v.tag||(c.tags||[]).includes(v.tag))&&(!v.group||(c.groups||[]).includes(v.group))&&(!v.quick||v.quick==='caseFavorite'&&caseFav(c)||v.quick==='recent'&&usage(c).lastUsedAt));if(v.quick==='recent')result=result.slice().sort((a,b)=>(usage(b).lastUsedAt||'').localeCompare(usage(a).lastUsedAt||''));return result}
 function utility(title,description){M.utility=true;M.editor=null;M.small=null;M.load++;M.root.classList.add('am-show-detail');const pane=$('.am-detail');pane.scrollTop=0;pane.classList.remove('am-editing');pane.replaceChildren(B('← Kontakte',()=>window.showImportedAddressbook(),'am-utility-back quiet'),E('h2','',title),E('p','am-sub',description));return pane}
 async function open(r,tab='data'){await window.__abOpenContact(r.contactId||r.id,r.scope==='office'?'':r.caseId);if(tab==='sync')await openSync(selected());else{M.tab=tab;drawTab(selected())}}
 const syncLabels={synced:'Abgeglichen',conflict:'Konflikt klären',error:'Fehler',pending:'Erster Abgleich steht aus',missing:'Online-Kontakt fehlt',uncertain:'Online-Anlage prüfen',creating:'Anlage läuft',trash:'Pausiert nach Wiederherstellung',paused:'Pausiert'};
 async function dashboard(kind){
  const isSync=kind==='sync',pane=utility(isSync?'Synchronisationsübersicht':'Datenqualität',isSync?'Abgleich aller für Sie sichtbaren Kontakte. Konflikte lassen sich am jeweiligen Kontakt feldweise klären.':'Prüfhinweise für alle sichtbaren Kontakte. Angaben werden erst durch Ihre Bearbeitung geändert.');
  if(isSync&&!online()){pane.append(E('p','am-empty','Die Synchronisationsübersicht steht im Online-Modus zur Verfügung.'));return}
  const controls=E('div','am-overview-controls'),q=E('input'),select=E('select'),summary=E('div','am-overview-summary'),list=E('div','am-overview-list'),more=E('div');q.type='search';q.placeholder='Kontakt suchen';q.setAttribute('aria-label','Übersicht durchsuchen');select.setAttribute('aria-label','Übersicht filtern');
  const types=isSync?[['all','Alle Verbindungen'],['issues','Klärungsbedarf'],['paused','Pausiert'],['synced','Abgeglichen']]:[['','Alle Prüfhinweise'],['name','Name fehlt'],['channels','Kein Kontaktweg'],['email','E-Mail prüfen'],['phone','Rufnummer prüfen'],['address','Anschrift unvollständig'],['postal','PLZ prüfen'],['preferred','Bevorzugter Weg fehlt'],['preferredAddress','Bevorzugte Anschrift fehlt']];
  for(const [v,l] of types)select.append(new Option(l,v));controls.append(q,select,B('Aktualisieren',()=>refresh()));pane.append(controls,summary,list,more);let generation=0,timer;
  async function refresh(offset=0){const token=++generation;try{let result;
   if(online())result=await request((isSync?'sync/overview':'quality')+'?'+new URLSearchParams({query:q.value,[isSync?'status':'issue']:select.value,offset}));
   else{const records=api().contacts(),all=records.map(c=>({...ref(c),label:name(c),issues:D.quality(c)})).filter(r=>r.issues.length),filtered=all.filter(r=>(!select.value||r.issues.some(i=>i.code===select.value))&&r.label.toLocaleLowerCase('de').includes(q.value.toLocaleLowerCase('de')));result={totalContacts:records.length,affected:all.length,total:filtered.length,items:filtered.slice(offset,offset+100),nextOffset:filtered.length>offset+100?offset+100:null}}
   if(!pane.isConnected||token!==generation||!M.utility)return;
   summary.replaceChildren(E('strong','',isSync?`${result.counts.all} Verbindungen · ${result.counts.issues} mit Klärungsbedarf · ${result.counts.paused} pausiert`:`${result.totalContacts} Kontakte geprüft · ${result.affected} mit Hinweisen`),E('p','am-sub',result.total+' Treffer'));
   if(!offset)list.replaceChildren();if(!result.items.length&&!offset)list.append(E('p','am-empty',isSync?'Keine passenden Synchronisationen.':'Keine passenden Prüfhinweise.'));
   for(const row of result.items){const box=section(row.contactLabel||row.label);box.dataset.overviewId=row.id;
    if(isSync){box.append(E('p','am-sub',[row.label,row.book,!row.connectionEnabled?'Verbindung deaktiviert':!row.enabled?'Pausiert':syncLabels[row.status]||row.status].join(' · ')),E('p','am-sub',row.lastSyncedAt?'Letzter Abgleich: '+dateLabel(row.lastSyncedAt):'Noch kein vollständiger Abgleich'));if(row.error)box.append(E('p','am-error',row.error));box.append(B(row.conflict?'Konflikt am Kontakt klären':'Synchronisation öffnen',()=>open(row,'sync')))}
    else{for(const issue of row.issues)box.append(E('p','am-quality-issue',issue.label));box.append(B('Kontakt prüfen',()=>open(row)))}list.append(box)
   }
   more.replaceChildren();if(result.nextOffset!=null)more.append(B('Weitere Einträge laden',()=>refresh(result.nextOffset)));
  }catch(e){if(pane.isConnected&&token===generation){summary.replaceChildren(E('p','am-error',e.message));message(e.message,true)}}}
  q.oninput=()=>{clearTimeout(timer);timer=setTimeout(()=>refresh(),250)};select.onchange=()=>refresh();await refresh();
 }
 async function readImage(file,max=12*1024*1024){if(!file||!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>max)throw Error('Bitte ein PNG-, JPEG- oder WebP-Bild bis 12 MB auswählen.');const url=URL.createObjectURL(file);try{const img=new Image();img.src=url;await img.decode();if(!img.naturalWidth||!img.naturalHeight||img.naturalWidth*img.naturalHeight>40000000)throw Error('Das Bild ist zu groß. Bitte einen kleineren Ausschnitt verwenden.');return img}finally{URL.revokeObjectURL(url)}}
 async function thumbnail(file){const img=await readImage(file);let size=256;while(size>=64){const canvas=document.createElement('canvas'),scale=Math.min(1,size/Math.max(img.naturalWidth,img.naturalHeight));canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);const data=canvas.toDataURL('image/jpeg',.8);if(data.length<=28000)return data;size=Math.floor(size*.75)}throw Error('Das Bild konnte nicht verkleinert werden.')}
 async function purge(items){if(!items.length)return;const names=items.slice(0,5).map(x=>x.label).join('\n');if(!confirm(items.length+' Papierkorbeintrag/-einträge endgültig löschen?\n'+names+(items.length>5?'\n…':'')+'\nEine Wiederherstellung aus dem Papierkorb ist danach nicht mehr möglich. Bereits dokumentierte Kommunikation bleibt erhalten.'))return;
  if(online()){let count=0;try{for(let i=0;i<items.length;i+=500){const result=await request('trash/purge',{ids:items.slice(i,i+500).map(x=>x.id),confirm:true});count+=result.deleted}}catch(e){await showTrash();throw Error(count+' Einträge gelöscht. Weitere Einträge blieben erhalten: '+e.message)}}else{const ids=new Set(items.map(x=>x.id));state.ui.addressbookTrash=(state.ui.addressbookTrash||[]).filter(x=>!ids.has(x.id));const gone=new Set(items.map(x=>key(x.ref)));const p=localPrefs();p.personal=p.personal.filter(x=>!gone.has(key(x)));p.cases=p.cases.filter(x=>!gone.has(key({scope:'case',...x})));saveState()}await showTrash();message('Papierkorbeinträge endgültig gelöscht');
 }
 function trash(pane,items){if(items.length)pane.append(B('Papierkorb endgültig leeren',()=>purge(items),'danger'));}
 function card(){
  const pane=utility('Visitenkarte übernehmen','Foto oder Scan auswählen. Die Texterkennung läuft im Browser; die erkannten Kontaktdaten werden vor der Anlage geprüft.'),input=E('input'),preview=E('div','am-card-preview'),text=E('textarea'),notice=E('p','am-sub');input.type='file';input.accept='image/jpeg,image/png,image/webp';input.setAttribute('aria-label','Visitenkarte auswählen');text.rows=10;text.maxLength=50000;text.setAttribute('aria-label','Erkannter Visitenkartentext');const label=E('label','','Erkannten Text prüfen und korrigieren');label.append(text);let img=null,revision=0;
  const recognize=B('Text erkennen',async()=>{if(!img)throw Error('Bitte zuerst eine Visitenkarte auswählen.');const rev=revision,canvas=document.createElement('canvas'),scale=Math.min(1,2400/Math.max(img.naturalWidth,img.naturalHeight));canvas.width=Math.round(img.naturalWidth*scale);canvas.height=Math.round(img.naturalHeight*scale);canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);notice.textContent='Texterkennung läuft …';let slot;
   try{await window.__ocrEnsureReady();slot=await window.__ocrAcquireSlot();const result=await slot.worker.recognize(canvas);if(!pane.isConnected||rev!==revision)return;text.value=String(result.data?.text||'').slice(0,50000);notice.textContent=text.value?'Bitte den erkannten Text prüfen.':'Kein lesbarer Text erkannt. Bitte ein schärferes Bild wählen oder Text eingeben.'}catch(e){if(pane.isConnected)notice.textContent='Texterkennung fehlgeschlagen: '+e.message;throw e}finally{if(slot)window.__ocrReleaseSlot(slot)}});
  input.onchange=async()=>{const rev=++revision;img=null;try{const loaded=await readImage(input.files[0]);if(!pane.isConnected||rev!==revision)return;img=loaded;const canvas=document.createElement('canvas'),scale=Math.min(1,800/Math.max(img.naturalWidth,img.naturalHeight));canvas.width=Math.round(img.naturalWidth*scale);canvas.height=Math.round(img.naturalHeight*scale);canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);const image=E('img');image.src=canvas.toDataURL('image/jpeg',.8);image.alt='Ausgewählte Visitenkarte';preview.replaceChildren(image);text.value='';notice.textContent='Bild geladen. „Text erkennen“ starten.'}catch(e){notice.textContent=e.message}};
  pane.append(input,preview,recognize,notice,label,B('Kontaktdaten prüfen',()=>{if(!text.value.trim())throw Error('Bitte zuerst Text erkennen oder eingeben.');return signaturePreview(T.signature(text.value),null,text.value)},'primary'));
 }
 return {thumbnail,migrateLocal,mount,filter,star,photo,heading,used,trash,purge,dashboard};
})();

/* Gemeinsame Kontaktpflege und lesende Übersicht. Wird innerhalb des Adressbuchmoduls geladen. */
const CE=(()=>{
 const T=window.__abContactTools,D=window.__abExtrasData;
 const addressKeys=['street','house','houseLetter','postal','city','postbox','country'];
 const ownButton=(label,fn,cls='')=>B(label,fn,cls,true);
 function field(parent,label,value,oninput,{id='',type='text',options,required=false,maxLength}={}){
  const wrap=E('label','',label),input=E(options?'select':type==='textarea'?'textarea':'input');
  if(options)for(const [v,text] of options)input.append(new Option(text,v));else if(type!=='textarea')input.type=type;
  input.setAttribute('aria-label',label);if(type==='textarea')input.rows=2;input.value=value??'';input.required=required;if(id){input.id=id;input.name=id.startsWith('amEdit_')?id.slice(7):id}if(maxLength)input.maxLength=maxLength;
  input.oninput=()=>oninput(input.value);input.onchange=input.oninput;wrap.append(input);parent.append(wrap);return input;
 }
 function fold(form,key,title,open){const box=E('details','am-editor-section');box.dataset.section=key;box.open=!!open;box.append(E('summary','',title));const body=E('div','am-editor-section-body');box.append(body);form.append(box);return body}
 function go(form,key){const target=form.querySelector('[data-section="'+key+'"]');if(!target)return;target.open=true;requestAnimationFrame(()=>{target.scrollIntoView({block:'start'});target.querySelector('input,select,textarea,button')?.focus({preventScroll:true})})}
 const changedArray=(key,id,k,v)=>changed(key,(M.editor.draft[key]||[]).map(x=>x.id===id?{...x,[k]:v}:x));
 function addresses(body,e){
  const preferred=field(body,'Bevorzugte Anschrift',e.draft.preferredAddressId||'',v=>changed('preferredAddressId',v),{id:'amEdit_preferredAddressId',options:[['','Hauptanschrift']]});
  const list=E('div','am-editor-cards');body.append(list);
  function choices(){const selected=e.draft.preferredAddressId||'';preferred.replaceChildren(new Option('Hauptanschrift',''),...(e.draft.addresses||[]).map(a=>new Option(a.label||'Neue Anschrift',a.id)));preferred.value=selected}
  function render(){list.replaceChildren();choices();for(const a of e.draft.addresses||[]){const card=E('fieldset','am-editor-card');card.dataset.addressId=a.id;card.append(E('legend','','Weitere Anschrift'));const grid=E('div','am-form-grid');field(grid,'Bezeichnung',a.label,v=>{changedArray('addresses',a.id,'label',v);choices()},{required:true,maxLength:1000});for(const k of addressKeys)field(grid,LABELS[k],a[k],v=>changedArray('addresses',a.id,k,v),{maxLength:1000});card.append(grid,ownButton('Anschrift entfernen',()=>{if(!confirm('Diese Anschrift entfernen?'))return;changed('addresses',e.draft.addresses.filter(x=>x.id!==a.id));if(e.draft.preferredAddressId===a.id)changed('preferredAddressId','');render()},'danger'));list.append(card)}}
  body.append(ownButton('+ Anschrift',()=>{if((e.draft.addresses||[]).length>=30)throw Error('Höchstens 30 Anschriften sind möglich.');changed('addresses',[...(e.draft.addresses||[]),{id:crypto.randomUUID(),label:''}]);render();list.lastElementChild.querySelector('input').focus()},'primary'));render();
 }
 // Derselbe Editor für allgemeine Kontaktwege und Wege eines Ansprechpartners.
 function ways(body,get,set){
  const list=E('div','am-editor-cards');body.append(list);
  function update(id,k,v){set(get().map(x=>x.id===id?{...x,[k]:v}:x))}
  function render(){list.replaceChildren();for(const w of get()){const card=E('fieldset','am-editor-card');card.dataset.wayId=w.id;card.append(E('legend','',w.label||'Kontaktweg'));const grid=E('div','am-form-grid');field(grid,'Art',w.type,v=>{set(get().map(x=>x.id===w.id?{...x,type:v,preferred:false}:x));render()},{options:Object.entries(T.TYPES)});field(grid,'Bezeichnung',w.label,v=>update(w.id,'label',v),{required:true,maxLength:200});const val=field(grid,'Adresse, Rufnummer oder Kennung',w.value,v=>update(w.id,'value',v),{type:w.type==='email'?'email':'text',required:true,maxLength:1000});val.parentElement.classList.add('am-wide');const label=E('label','am-check-label'),check=E('input');check.type='checkbox';check.checked=!!w.preferred;check.setAttribute('aria-label','Bevorzugter Kontaktweg: '+(w.label||T.TYPES[w.type]));check.onchange=()=>{set(get().map(x=>({...x,preferred:x.id===w.id?check.checked:x.type===w.type&&check.checked?false:x.preferred})));render()};label.append(check,document.createTextNode('Bevorzugt für '+T.TYPES[w.type]));card.append(grid,label,ownButton('Kontaktweg entfernen',()=>{if(!confirm('Diesen Kontaktweg entfernen?'))return;set(get().filter(x=>x.id!==w.id));render()},'danger'));list.append(card)}}
  body.append(ownButton('+ Kontaktweg',()=>{set([...get(),{id:crypto.randomUUID(),type:'email',label:'',value:'',preferred:false}]);render();list.lastElementChild.querySelectorAll('input')[0].focus()},'primary'));render();return render;
 }
 function labels(body,e,key,title){
  const box=E('div','am-label-editor'),chips=E('div','am-chips'),line=E('div','am-label-entry');box.append(E('h3','',title),chips,line);body.append(box);const input=field(line,'Neue Bezeichnung','',()=>{},{id:'amLabel_'+key,maxLength:100});
  function render(){chips.replaceChildren();for(const text of e.draft[key]||[]){const b=ownButton(text+' ×',()=>{changed(key,e.draft[key].filter(x=>x!==text));render()},'am-chip');b.setAttribute('aria-label',title+': '+text+' entfernen');chips.append(b)}}
  const add=()=>{if(!input.value.trim())return;changed(key,D.labels([...(e.draft[key]||[]),input.value]));input.value='';if(e.unfinishedLabels)e.unfinishedLabels[key]='';render()};line.append(ownButton('Hinzufügen',add));input.onkeydown=event=>{if(event.key==='Enter'){event.preventDefault();add()}};
  const suggestions=[...new Set(api().contacts().flatMap(c=>c[key]||[]))],dl=E('datalist');dl.id='amSuggestions_'+key;for(const s of suggestions)dl.append(new Option(s,s));input.setAttribute('list',dl.id);box.append(dl);render();
  // Noch nicht mit Enter bestätigte Bezeichnungen gehören ebenfalls zum Formularentwurf.
  input.oninput=()=>{e.unfinishedLabels=e.unfinishedLabels||{};e.unfinishedLabels[key]=input.value};input.onchange=()=>{add();if(e.unfinishedLabels)e.unfinishedLabels[key]=''};
  e.commitLabels=e.commitLabels||[];e.commitLabels.push(()=>{add();if(e.unfinishedLabels)e.unfinishedLabels[key]=''});
 }
 function extras(body,e){
  const list=E('div','am-editor-cards');body.append(list);
  function render(){list.replaceChildren();for(const f of e.draft.customFields||[]){const card=E('fieldset','am-editor-card');card.dataset.customFieldId=f.id;card.append(E('legend','','Zusatzfeld'));const grid=E('div','am-form-grid');field(grid,'Feldname',f.label,v=>changedArray('customFields',f.id,'label',v),{required:true,maxLength:100});field(grid,'Feldart',f.type,v=>{changedArray('customFields',f.id,'type',v);render()},{options:[['text','Text'],['number','Zahl'],['date','Datum'],['select','Auswahl']]});
   let value;if(f.type==='select'){const opts=field(grid,'Auswahlmöglichkeiten (eine pro Zeile)',(f.options||[]).join('\n'),v=>{const options=v.split('\n').map(x=>x.trim()).filter(Boolean);changedArray('customFields',f.id,'options',options);value.replaceChildren(new Option('Bitte wählen …',''),...options.map(o=>new Option(o,o)));value.value=e.draft.customFields.find(x=>x.id===f.id).value||''},{type:'textarea'});opts.parentElement.classList.add('am-wide');value=field(grid,'Wert',f.value,v=>changedArray('customFields',f.id,'value',v),{options:[['','Bitte wählen …'],...(f.options||[]).map(o=>[o,o])]})}
   else{value=field(grid,'Wert',f.value,v=>changedArray('customFields',f.id,'value',v),{type:f.type==='date'?'date':'text',maxLength:2000});if(f.type==='number')value.inputMode='decimal'}
   value.parentElement.classList.add('am-wide');card.append(grid,ownButton('Zusatzfeld entfernen',()=>{if(!confirm('Dieses Zusatzfeld entfernen?'))return;changed('customFields',e.draft.customFields.filter(x=>x.id!==f.id));render()},'danger'));list.append(card)}}
  body.append(ownButton('+ Zusatzfeld',()=>{if((e.draft.customFields||[]).length>=100)throw Error('Höchstens 100 Zusatzfelder sind möglich.');changed('customFields',[...(e.draft.customFields||[]),{id:crypto.randomUUID(),label:'',type:'text',value:'',options:[]}]);render();list.lastElementChild.querySelector('input').focus()},'primary'));render();
 }
 function imageEditor(body,e){
  const preview=E('div','am-editor-image-preview'),controls=E('div','am-editor-image-controls');body.append(preview,controls);const kind=field(controls,'Bildart',e.draft.imageKind||(e.draft.institution?'logo':'photo'),v=>changed('imageKind',v),{id:'amEdit_imageKind',options:[['photo','Kontaktfoto'],['logo','Institutionslogo']]});const input=field(controls,'Bild auswählen','',()=>{},{type:'file'});input.accept='image/png,image/jpeg,image/webp';let revision=0;
  const refresh=()=>{const img=X.photo(e.draft,'am-image-preview');preview.replaceChildren(...(img?[img]:[E('span','am-sub','Kein Bild hinterlegt')]));remove.hidden=!img};
  const remove=ownButton('Bild entfernen',()=>{revision++;input.value='';changed('imageData','');changed('imageKind','');refresh()},'quiet');controls.append(remove);
  input.oninput=null;input.onchange=()=>{const file=input.files?.[0];if(!file)return;const token=++revision;const job=(async()=>{try{const data=await X.thumbnail(file);if(M.editor!==e||token!==revision||!input.isConnected)return;changed('imageData',data);changed('imageKind',kind.value);refresh()}catch(err){if(M.editor===e){e.error=true;message(err.message,true)}}})();e.processing=job;job.finally(()=>{if(e.processing===job)e.processing=null})};refresh();
 }
 function render(form,e,focus){
  form.replaceChildren();e.refreshCollections={};e.commitLabels=[];e.unfinishedLabels={};
  const groups=[['basic','Grunddaten',GROUPS[0][1]],['image','Kontaktbild / Institutionslogo',[]],['addresses','Anschriften',addressKeys],['ways','Kontaktwege',GROUPS[2][1]],['availability','Erreichbarkeit',['preferredChannel','phoneHours','absentFrom','absentUntil','absenceNote','substituteContactId']],['references','Referenzen & Bank',GROUPS[3][1]],['organisation','Schlagwörter & Gruppen',[]],['custom','Zusatzangaben',[]],['notes','Notizen',['note']]];
  for(const [key,title,keys] of groups){
   const filled=keys.some(k=>e.draft[k])||({image:e.draft.imageData,addresses:e.draft.addresses?.length,ways:e.draft.contactWays?.length,organisation:e.draft.tags?.length||e.draft.groups?.length,custom:e.draft.customFields?.length})[key];
   const body=fold(form,key,title,['basic','addresses','ways','notes'].includes(key)||filled||focus===key),grid=E('div','am-form-grid');if(keys.length)body.append(grid);
   for(const k of keys){if(k==='customerNumber'&&e.ref.scope==='office')continue;let options;
    if(k==='_category'){const cats=window.__abModernCategories?.()||[{id:'soziales',label:'Soziales'}];options=[['','Bitte wählen …'],...cats.map(c=>[c.id,c.label])];if(e.draft[k]&&!options.some(([v])=>v===e.draft[k]))options.push([e.draft[k],'Bisherige Kategorie: '+e.draft[k]])}
    if(k==='preferredChannel')options=[['','Keine Vorgabe'],...Object.entries(CHANNELS)];
    if(k==='substituteContactId'){const contacts=window.__baModernContacts?.()||[];options=[['','Keine Vertretung'],...contacts.filter(c=>(c.__buero||!c.__caseId)&&c.id!==e.ref.id&&c.id!==e.bundle.centralId).map(c=>[c.id,name(c)])];if(e.draft[k]&&!options.some(([v])=>v===e.draft[k]))options.push([e.draft[k],'Bisherige Vertretung']);}
    const input=field(grid,LABELS[k],e.draft[k],v=>changed(k,v),{id:'amEdit_'+k,options,type:k==='note'?'textarea':k==='email'?'email':['absentFrom','absentUntil'].includes(k)?'date':'text'});
    if(k==='note'){input.className='am-note-input';input.parentElement.className='am-note-field';input.parentElement.firstChild.remove();input.setAttribute('aria-label','Notizen');input.title='Wächst beim Schreiben. Am unteren rechten Rand mit der Maus vergrößerbar.'}
    if(['status','role','salutation','title','houseLetter','phoneArea','mobileArea','faxArea'].includes(k)){input.setAttribute('data-combo','ab_'+k);input.autocomplete='off'}if(['postal','city','institution','house'].includes(k))input.setAttribute('data-combo',({postal:'ab_plz',city:'ab_ort',institution:'sd_institution',house:'sd_hausnummer'})[k]);
   }
   if(key==='image'){body.classList.add('am-editor-image');imageEditor(body,e)}
   if(key==='addresses')addresses(body,e);
   if(key==='ways'){body.append(E('p','am-sub','Weitere Wege benennen und bei Bedarf je Art bevorzugen.'));e.refreshCollections.contactWays=ways(body,()=>e.draft.contactWays||[],v=>changed('contactWays',v))}
   if(key==='organisation'){labels(body,e,'tags','Schlagwörter');labels(body,e,'groups','Gruppen')}
   if(key==='custom')extras(body,e);
  }
  if(e.bundle.centralId)form.querySelector('[data-section=basic] .am-editor-section-body').prepend(E('p','am-sub','Gemeinsame Kontaktdaten gelten in allen zugeordneten Fällen. Rolle und Referenzen bleiben fallbezogen.'));
  autoSizeNote(form.querySelector('#amEdit_note'));if(focus)go(form,focus);
  e.render=()=>render(form,e,focus);e.form=form;
 }
 function validate(e,commitLabels=true){
  if(e.new&&!String(e.draft.institution||'').trim()&&!String(e.draft.lastName||'').trim())throw Error('Bitte Institution oder Nachname angeben.');
  if(commitLabels)for(const commit of e.commitLabels||[])commit();
  const invalid=e.form?.querySelector(':invalid');if(invalid){for(let p=invalid.parentElement;p&&p!==e.form;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;throw Error('Bitte die markierten Felder vollständig und gültig ausfüllen.')}
  window.__abValidateImport(structuredClone(e.draft));
 }
 function overview(body,c,d){
  const p=person(),profile=p||d,editLink=(section,label)=>B(label,()=>edit(c,{},section),'quiet');
  const additional=(d.addresses||[]).filter(a=>a.id!==d.preferredAddressId);if(d.preferredAddressId)additional.unshift({...d,label:'Hauptanschrift'});
  if(additional.length){const box=E('details','am-overview-fold');box.append(E('summary','',additional.length+' weitere Anschrift'+(additional.length>1?'en':'')));for(const a of additional)info(box,a.label,api().address(a)+(a.country?', '+a.country:''),'address');box.append(editLink('addresses','Anschriften bearbeiten'));body.append(box)}
  const extra=(profile.contactWays||[]).filter(w=>w.value!==profile[w.type]||!['email','phone','mobile','fax'].includes(w.type));
  if(extra.length){const box=section('Weitere Kontaktwege');for(const w of extra){info(box,w.label+(w.preferred?' · Bevorzugt':''),w.value,w.type==='email'?'email':w.type==='fax'?'fax':T.PHONE_TYPES.includes(w.type)?'phone':undefined);if(['website','portal'].includes(w.type)&&T.safeUrl(w.value)){const a=E('a','am-btn','Öffnen');a.href=T.safeUrl(w.value);a.target='_blank';a.rel='noopener noreferrer';box.lastElementChild.querySelector('.am-info-value')?.append(a)}}box.append(p?B('Kontaktwege bearbeiten',()=>editPerson(c,p),'quiet'):editLink('ways','Kontaktwege bearbeiten'));body.append(box)}
  const reachKeys=['preferredChannel','phoneHours','absentFrom','absentUntil','absenceNote','substituteContactId','substitutePersonId'];if(reachKeys.some(k=>d[k]||p?.[k]))drawAvailability(body,c,d);
  if(d.tags?.length||d.groups?.length){const box=section('Organisation');for(const [k,label] of [['tags','Schlagwörter'],['groups','Gruppen']])if(d[k]?.length){box.append(E('span','am-sub',label));const chips=E('div','am-chips');for(const v of d[k])chips.append(E('span','am-chip',v));box.append(chips)}box.append(editLink('organisation','Organisation bearbeiten'));body.append(box)}
  const fields=(d.customFields||[]).filter(f=>String(f.value??'').trim());if(fields.length){const box=section('Zusatzangaben');for(const f of fields)info(box,f.label,f.type==='date'?dateLabel(f.value):f.value);box.append(editLink('custom','Zusatzangaben bearbeiten'));body.append(box)}
 }
 // Änderungen innerhalb wiederholbarer Felder nach ID zusammenführen. Unberührte
 // Unterfelder und parallel hinzugefügte Einträge bleiben bei Konflikten erhalten.
 function merge(base,own,remote){
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  if(same(own,base))return structuredClone(remote);if(same(remote,base)||same(own,remote))return structuredClone(own);
  if(Array.isArray(own)&&Array.isArray(remote)&&[...own,...remote,...(base||[])].every(v=>v&&typeof v==='object'&&v.id)){
   const old=new Map((base||[]).map(v=>[v.id,v])),local=new Map(own.map(v=>[v.id,v])),fresh=new Map(remote.map(v=>[v.id,v]));const out=[];
   for(const r of remote){if(!local.has(r.id)){if(!old.has(r.id))out.push(r);continue}out.push(merge(old.get(r.id),local.get(r.id),r))}
   for(const l of own)if(!fresh.has(l.id)&&(!old.has(l.id)||!same(l,old.get(l.id))))out.push(l);return out;
  }
  if(own&&remote&&typeof own==='object'&&typeof remote==='object'&&!Array.isArray(own)&&!Array.isArray(remote))return Object.fromEntries([...new Set([...Object.keys(remote),...Object.keys(own)])].map(k=>[k,merge(base?.[k],own[k],remote[k])]));
  return structuredClone(own);
 }
 return {render,validate,overview,ways,merge};
})();

/* Fallaktionen verwenden in der Vorführung ausschließlich die vorhandene RAM-Ablage. */
const DC=(()=>{
 const enabled=()=>!online()&&!!window.__demoModus;
 const caseFields=['role','fileNumber','processNumber','customerNumber'];
 const shared=()=>Object.keys(LABELS).filter(k=>!['role','status','fileNumber','processNumber','customerNumber','note','_category','_standardRecipients'].includes(k));
 function guard(){if(!enabled())throw Error('Diese Aktion gehört zur Vorführung.');}
 function cases(){const map=new Map((window.caseRegistry||[]).filter(e=>e?.state?.caseData).map(e=>[String(e.id),{label:e.label||window.caseLabelOf?.(e.state),data:e.state.caseData}]));map.set(activeCase(),{label:window.caseLabelOf?.(state)||'Aktueller Fall',data:state.caseData});return map}
 function find(r){guard();const rows=r.scope==='office'?window.__baModernContacts?.()||[]:cases().get(String(r.caseId))?.data.contacts||[];const c=rows.find(x=>x&&!x.__merged&&(r.id?String(x.id||'')===String(r.id):r.localKey&&api().key(x)===r.localKey));if(!c)throw Error('Der Kontakt ist in diesem Demo-Fall nicht mehr vorhanden.');return c}
 function clean(c){return Object.fromEntries(Object.entries(structuredClone(c)).filter(([k])=>!k.startsWith('__')))}
 function details(r){const c=clean(find(r));return {contact:c,version:JSON.stringify(c),centralId:r.scope==='office'?c.id:c.centralContactId||'',associations:localAssociations({...c,__buero:r.scope==='office',__caseId:r.caseId}).map(a=>({...a,version:JSON.stringify(clean(find({scope:'case',caseId:a.caseId,id:a.contactId,localKey:a.localKey})))})),history:c._addressHistory||[],communications:localCommunications({...c,__buero:r.scope==='office',__caseId:r.caseId})}}
 function persistCase(caseId,rows){const id=String(caseId);if(id===activeCase())state.caseData.contacts=rows;for(const e of window.caseRegistry||[])if(String(e.id)===id&&e.state?.caseData)e.state.caseData.contacts=structuredClone(rows);const cached=window.__onlineCaseCache?.get(id);if(cached?.data)cached.data.contacts=structuredClone(rows);}
 async function put(r,next){guard();next=clean(next);window.__abValidateImport(next);next.id=next.id||r.id||crypto.randomUUID();next.key=window.phase5ContactKey?.(next)||next.key;next._pendingWrite=true;let before;
  if(r.scope==='office'){before=(window.__baModernContacts?.()||[]).find(c=>c.id===next.id);next._addressHistory=localHistory(before,next);await window.__baModernSaveLocal(next)}
  else{const entry=cases().get(String(r.caseId));if(!entry)throw Error('Bitte den gewünschten Demo-Fall zuerst laden.');const rows=[...(entry.data.contacts||[])],i=rows.findIndex(c=>c.id===next.id||!r.id&&r.localKey&&api().key(c)===r.localKey);before=rows[i];next._addressHistory=localHistory(before,next);if(i<0)rows.push(next);else rows[i]=next;persistCase(r.caseId,rows)}
  X.migrateLocal(r,next);window.saveCaseRegistry?.();saveState();return next;
 }
 function common(c){return Object.fromEntries(shared().filter(k=>Object.hasOwn(c,k)).map(k=>[k,structuredClone(c[k])]))}
 async function propagate(c,r){const central=r.scope==='office'?c.id:c.centralContactId;if(!central)return;const fields=common(c),targets=[];
  const office=(window.__baModernContacts?.()||[]).find(x=>x.id===central);if(office&&r.scope!=='office')targets.push([{scope:'office',caseId:'',id:central},office]);
  for(const [caseId,entry] of cases())for(const target of entry.data.contacts||[])if(target.centralContactId===central&&!target.__merged&&!(r.scope==='case'&&caseId===r.caseId&&target.id===c.id))targets.push([{scope:'case',caseId,id:target.id||'',localKey:target.id?'':api().key(target)},target]);
  for(const [target,before] of targets){const next=clean(before);for(const k of shared()){if(Object.hasOwn(fields,k))next[k]=structuredClone(fields[k]);else delete next[k]}if(next._standardRecipients)next._standardRecipients=Object.fromEntries(Object.entries(next._standardRecipients).filter(([,pid])=>!pid||next.people?.some(p=>p.id===pid)));if(JSON.stringify(next)!==JSON.stringify(clean(before)))await put(target,next)}
 }
 async function save(r,next){if(next._standardRecipients)next._standardRecipients=Object.fromEntries(Object.entries(next._standardRecipients).filter(([,pid])=>!pid||next.people?.some(p=>p.id===pid)));const saved=await put(r,next);await propagate(saved,{...r,id:saved.id});return details({...r,id:saved.id,localKey:''})}
 function validateVersion(r,version){const c=find(r);if(version&&JSON.stringify(clean(c))!==version){const e=Error('Der Demo-Kontakt wurde zwischenzeitlich geändert. Bitte den aktuellen Stand prüfen.');e.status=409;throw e}return c}
 async function request(path,body={},method){guard();const [route,query]=path.split('?'),r=query?Object.fromEntries(new URLSearchParams(query)):body;
  if(route==='assignment-context'){find(r);const entry=cases().get(String(r.targetCaseId));if(!entry)throw Error('Bitte einen geladenen Demo-Fall auswählen.');return {label:entry.label,caseData:structuredClone(entry.data),contacts:(entry.data.contacts||[]).filter(c=>!c.__merged).map(c=>({...clean(c),localKey:c.id?'':api().key(c),version:JSON.stringify(clean(c))}))}}
  if(route==='contact'){if(!body||method==='GET'||query)return details(r);const c=validateVersion(r,body.version);return save(r,{...c,...body.patch})}
  if(route==='assign'){
   const source=find(r),targetCaseId=String(body.targetCaseId||'');if(!cases().has(targetCaseId))throw Error('Bitte einen geladenen Demo-Fall auswählen.');const existing=localAssociations({...source,__buero:r.scope==='office',__caseId:r.caseId}).find(a=>a.caseId===targetCaseId);
   if(existing&&existing.contactId!==body.assignmentId&&existing.contactId!==body.targetContactId)throw Error('Der Kontakt ist diesem Fall bereits zugeordnet.');
   const patch=Object.fromEntries(caseFields.map(k=>[k,String(body[k]||'')]));if(Object.values(patch).some(v=>v.length>1000))throw Error('Fallangaben dürfen jeweils höchstens 1.000 Zeichen enthalten.');
   if(!body.assignmentId)throw Error('Die neue Zuordnung hat keine Kennung. Bitte das Formular erneut öffnen.');
   const reuse=!existing&&(body.targetContactId||body.targetContactKey),target={scope:'case',caseId:targetCaseId,id:existing?.contactId||(reuse?body.targetContactId:body.assignmentId),localKey:reuse?body.targetContactKey:''};
   if(body.sourceVersion&&!existing)validateVersion(r,body.sourceVersion);
   const prior=existing?validateVersion(target,body.targetVersion||body.targetContactVersion):reuse?validateVersion(target,body.targetContactVersion):null;
   if(reuse&&prior.centralContactId)throw Error('Der Zielkontakt gehört bereits zu einer anderen zentralen Verknüpfung. Bitte diese zuerst prüfen.');
   if(!prior&&(cases().get(targetCaseId).data.contacts||[]).some(c=>c.id===target.id))throw Error('Diese Zuordnung besteht bereits. Bitte das Formular erneut öffnen.');
   let central=r.scope==='office'?source.id:source.centralContactId,contact=source;
   const promote=!central;central=central||crypto.randomUUID();
   const next={...(prior||{...common(contact),id:body.assignmentId,centralContactId:central,status:'Aktiv',_category:contact._category||'soziales'}),...patch};
   if(reuse){for(const k of shared()){if(Object.hasOwn(contact,k))next[k]=structuredClone(contact[k]);else delete next[k]}next.centralContactId=central;next.id=prior.id||body.assignmentId;if(prior._standardRecipients)next._standardRecipients=window.__abAssignmentData.standards(prior,contact)}
   window.__abValidateImport(next);
   // Alle Zuordnungsangaben prüfen, bevor ein bisher lokaler Kontakt zentral verknüpft wird.
   if(promote){await put({scope:'office',id:central},{...common(source),id:central,status:'Aktiv'});contact=await put(r,{...source,centralContactId:central})}
   const saved=await put(target,next);const result=details({...r,id:contact.id,localKey:contact.id?'':r.localKey});result.assignment={contactId:saved.id,version:details({...target,id:saved.id}).version};return result;
  }
  if(route==='detach'){const source=find(r),target={scope:'case',caseId:body.targetCaseId,id:body.contactId,localKey:body.localKey},contact=find(target),central=r.scope==='office'?source.id:source.centralContactId;if(!central||contact.centralContactId!==central)throw Error('Diese zentrale Zuordnung besteht nicht mehr.');const next=clean(contact);delete next.centralContactId;await put(target,next);return details(r)}
  if(route==='standard'){
   const target={scope:'case',caseId:body.caseId,id:body.id,localKey:body.localKey},c=find(target),purpose=String(body.purpose||''),pid=body.personId||'';
   if(!/^(document|mail|role:(court|doctor|insurance)|report:[a-zA-Z0-9_.-]{1,150})$/.test(purpose))throw Error('Ungültiger Standardempfänger.');if(pid&&!c.people?.some(p=>p.id===pid))throw Error('Dieser Ansprechpartner gehört nicht zum Kontakt im gewählten Fall.');
   const next=clean(c);next._standardRecipients={...c._standardRecipients};if(body.remove)delete next._standardRecipients[purpose];else next._standardRecipients[purpose]=pid;
   if(!body.remove)for(const other of cases().get(String(body.caseId)).data.contacts||[])if(other!==c&&Object.hasOwn(other._standardRecipients||{},purpose)){const updated=clean(other);delete updated._standardRecipients[purpose];await put({scope:'case',caseId:body.caseId,id:other.id||'',localKey:other.id?'':api().key(other)},updated)}
   const saved=await put(target,next);return details({...target,id:saved.id,localKey:''});
  }
  throw Error('Diese Adressbuchaktion steht in der Vorführung nicht zur Verfügung.');
 }
 return {enabled,cases,find,details,save,request};
})();

})();

/* ADDRESSBOOK-MODERN-JS-END */
