
(function(){
  'use strict';
  if(window.__caseOverviewModuleV1)return;
  window.__caseOverviewModuleV1=true;
  const ALL_CASES='__all_cases__';
  const TYPE_FILTERS=[
    ['doku','Doku','file-text'],
    ['note','Notizen','message'],
    ['memo','Memos','mic'],
    ['task','Aufgaben','check-square'],
    ['frist','Fristen','clock'],
    ['follow','Wiedervorlagen','bell'],
    ['calendar','Kalender','calendar'],
    ['mail','Post/E-Mail','mail'],
    ['contacts','Kontakte','user-check'],
    ['finance','Finanzen','credit-card'],
    ['assets','Vermögen','landmark'],
    ['mileage','Fahrten','car'],
    ['health','Gesundheit','heart'],
    ['casecycle','Fallverlauf','log-in'],
    ['plan-wish','Wunsch','message'],
    ['plan-goal','Ziel','target'],
    ['plan-need','Bedarf','heart'],
    ['plan-measure','Maßnahme','check-square'],
    ['plan-decision','Entscheidung','check-square'],
    ['plan-review','Prüfung','refresh'],
    ['ability','Fähigkeiten','badge'],
    ['wohnen','Wohnen','landmark'],
    ['approval','Genehmigungen','badge'],
    ['documents','Dokumente','folder']
  ];
  const TYPE_IDS=TYPE_FILTERS.map(row=>row[0]);
  const TYPE_LABELS=Object.fromEntries(TYPE_FILTERS.map(row=>[row[0],row[1]]));
  const FILTER_PREFS_KEY='case-overview';
  const FILTER_PREFS_LOCAL_KEY='betreuung.caseOverviewPrefs.v1';
  const S={caseId:'',query:'',filtersOpen:false,mobileTab:'list',types:new Set(TYPE_IDS),year:'all',status:'all',sort:'desc',hidePlanning:false,hideMirrors:true,openIds:new Set(),lastItems:[],external:{todos:[],events:[],inbox:[],documents:[],mail:[],overviewChanges:[],contactMonitor:[],intakes:[],outtakes:[],invoices:[],mileage:[]},loading:false,contactMonitorError:'',renderToken:0};
  const R={stream:null,media:null,chunks:[],file:null,url:'',timer:null,startedAt:0,busy:false};
  const Q={context:null,source:null,sources:[]};
  const TR={file:null,context:null,text:'',language:'de',provider:'',busy:false};
  let filterPrefsLoaded=false,filterPrefsLoadPromise=null,filterPrefsSaveTimer=null;
  function e(v){try{return typeof esc==='function'?esc(v):String(v??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]))}catch(_){return ''}}
  function a(v){try{return typeof escAttr==='function'?escAttr(v):e(v)}catch(_){return e(v)}}
  function text(v){return String(v==null?'':v).trim()}
  function toastSafe(msg){try{(window.toast||console.log)(msg)}catch(_e){}}
  function todayIso(){return new Date().toISOString().slice(0,10)}
  function filterPrefsSnapshot(){
    return {types:TYPE_IDS.filter(id=>S.types.has(id)),filtersOpen:!!S.filtersOpen,year:S.year,status:S.status,sort:S.sort,hidePlanning:!!S.hidePlanning,hideMirrors:!!S.hideMirrors};
  }
  function applyFilterPrefs(prefs){
    if(!prefs||typeof prefs!=='object')return;
    if(Array.isArray(prefs.types))S.types=new Set(prefs.types.filter(id=>TYPE_IDS.includes(id)));
    if(typeof prefs.filtersOpen==='boolean')S.filtersOpen=prefs.filtersOpen;
    if(typeof prefs.year==='string'&&prefs.year)S.year=prefs.year;
    if(['all','open','done'].includes(prefs.status))S.status=prefs.status;
    if(['asc','desc'].includes(prefs.sort))S.sort=prefs.sort;
    if(typeof prefs.hidePlanning==='boolean')S.hidePlanning=prefs.hidePlanning;
    if(typeof prefs.hideMirrors==='boolean')S.hideMirrors=prefs.hideMirrors;
  }
  async function loadFilterPrefs(){
    if(filterPrefsLoaded)return;
    if(filterPrefsLoadPromise)return filterPrefsLoadPromise;
    filterPrefsLoadPromise=(async()=>{
      let prefs=null;
      if(window.__appMode==='online'){
        try{const response=await fetch(`/api/user-prefs/${FILTER_PREFS_KEY}`,{credentials:'same-origin'});if(response.ok)prefs=(await response.json()).prefs||null}catch(_e){}
      }else{
        try{prefs=JSON.parse(localStorage.getItem(FILTER_PREFS_LOCAL_KEY)||'null')}catch(_e){}
      }
      applyFilterPrefs(prefs);
      filterPrefsLoaded=true;
    })();
    try{await filterPrefsLoadPromise}finally{filterPrefsLoadPromise=null}
  }
  function saveFilterPrefs(){
    const prefs=filterPrefsSnapshot();
    if(window.__appMode!=='online'){
      try{localStorage.setItem(FILTER_PREFS_LOCAL_KEY,JSON.stringify(prefs))}catch(_e){}
      return;
    }
    fetch(`/api/user-prefs/${FILTER_PREFS_KEY}`,{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({prefs})}).catch(()=>{});
  }
  function scheduleFilterPrefsSave(){
    if(filterPrefsSaveTimer)clearTimeout(filterPrefsSaveTimer);
    filterPrefsSaveTimer=setTimeout(()=>{filterPrefsSaveTimer=null;saveFilterPrefs()},250);
  }
  function isoDate(v){
    if(!v)return '';
    if(v instanceof Date&&!isNaN(v))return v.toISOString().slice(0,10);
    const s=text(v);
    let m=s.match(/^(\d{4})-(\d{2})-(\d{2})/);if(m)return `${m[1]}-${m[2]}-${m[3]}`;
    m=s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);if(m)return `${m[3]}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`;
    m=s.match(/^(\d{2})(\d{2})(\d{2})$/);if(m)return `20${m[1]}-${m[2]}-${m[3]}`;
    const d=new Date(s);return isNaN(d)?'':d.toISOString().slice(0,10);
  }
  function deDate(v){const iso=isoDate(v)||todayIso();const m=iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);return m?`${m[3]}.${m[2]}.${m[1]}`:text(v)}
  function yOf(v){return (isoDate(v)||'').slice(0,4)}
  function currentCaseName(){
    try{const n=typeof fullName==='function'?fullName():'';if(n)return n}catch(_e){}
    try{const p=(typeof state!=='undefined'&&state.caseData&&state.caseData.person)||{};return [p.firstName,p.lastName].filter(Boolean).join(' ')||'Aktueller Fall'}catch(_e){return 'Aktueller Fall'}
  }
  function currentCaseId(){
    if(window.__activeServerCaseId)return window.__activeServerCaseId;
    try{if(typeof window.caseIdentityOf==='function'){const id=window.caseIdentityOf(state);if(id)return id}}catch(_e){}
    return 'current';
  }
  function currentData(){try{return (typeof state!=='undefined'&&state.caseData)||{}}catch(_e){return {}}}
  function arr(v){return Array.isArray(v)?v:[]}
  function caseContexts(){
    const activeId=String(currentCaseId()),activeLabel=currentCaseName();
    const cases=new Map();
    try{
      if(window.__appMode==='online'&&window.__onlineCaseCache instanceof Map){
        window.__onlineCaseCache.forEach((entry,id)=>{
          const raw=entry&&entry.data||{},stamm=raw.stammdaten||{};
          const data={...stamm,documentationEntries:arr(raw.documentationEntries||stamm.documentationEntries),contacts:arr(raw.contacts||stamm.contacts)};
          const archives=arr(raw.archives).length?raw.archives:arr(stamm.archives);
          cases.set(String(id),{id:String(id),label:text(entry&&entry.label)||'Unbenannter Fall',data,ui:raw.ui||{},files:raw.files||{},archives,reports:raw.reports||{},isActive:String(id)===activeId});
        });
      }else{
        arr(window.caseRegistry).filter(entry=>entry&&!entry.archived).forEach(entry=>{
          const id=String(entry.id||'');if(!id)return;
          const snapshot=entry.state||{};
          cases.set(id,{id,label:text(entry.label)||'Unbenannter Fall',data:snapshot.caseData||{},ui:snapshot.ui||{},files:snapshot.files||{},archives:snapshot.archives||[],reports:snapshot.reports||{},isActive:id===activeId});
        });
      }
    }catch(_e){}
    const live=currentData();
    if(live&&Object.keys(live).length){
      /* V1.59.2 (Nachtrags-Audit N3): Diese Zeile ueberschrieb fuer den AKTIVEN Fall das
         SERVER-Label mit currentCaseName() = fullName() = "Vorname Nachname". Die Fallanlage
         vergibt aber "Nachname, Vorname", und die Fall-Auswahlfelder der Module (Fahrtenbuch
         mileageFormCaseLabel, Ausgangsrechnungen invoiceFormCaseId) speisen sich aus
         cases[].label. Gemessen: POST /api/mileage/trips und POST /api/invoices mit
         caseLabel "Aaron Alt", waehrend die Module nur "Alt, Aaron" kennen -> keine <option>
         passt -> der Browser waehlt "Kein Fall zugeordnet", und beim ersten Bearbeiten+Speichern
         war der Fallbezug still geloescht (Fahrt/Rechnung fehlen dann in der Fallauswertung).
         Fuer FREMDE Faelle stimmte es schon - nur die Vorauswahl war falsch. Also: Server-Label
         behalten, der zusammengesetzte Personenname ist nur noch der Rueckfall. Gilt damit auch
         fuer alle anderen Nutzer von ctx.label (u. a. saveActionCalendar). */
      const gecachtV1592=cases.get(activeId);
      const serverLabelV1592=text(gecachtV1592&&gecachtV1592.label);
      const labelV1592=(serverLabelV1592&&serverLabelV1592!=='Unbenannter Fall')?serverLabelV1592:(activeLabel||'Aktueller Fall');
      cases.set(activeId,{id:activeId,label:labelV1592,data:live,ui:(typeof state!=='undefined'&&state.ui)||{},files:(typeof state!=='undefined'&&state.files)||{},archives:(typeof state!=='undefined'&&state.archives)||[],reports:(typeof state!=='undefined'&&state.reports)||{},isActive:true});
    }
    return [...cases.values()].sort((x,y)=>x.label.localeCompare(y.label,'de',{sensitivity:'base',numeric:true}));
  }
  function normalizeCaseSelection(){
    const contexts=caseContexts(),activeId=String(currentCaseId());
    if(S.caseId===ALL_CASES)return contexts;
    if(!S.caseId||!contexts.some(ctx=>ctx.id===String(S.caseId)))S.caseId=contexts.some(ctx=>ctx.id===activeId)?activeId:(contexts[0]&&contexts[0].id)||activeId;
    return contexts;
  }
  function selectedContexts(){
    const contexts=normalizeCaseSelection();
    if(S.caseId===ALL_CASES)return contexts;
    return contexts.filter(ctx=>ctx.id===String(S.caseId)).slice(0,1);
  }
  function selectedSingleContext(){return S.caseId===ALL_CASES?null:selectedContexts()[0]||null}
  function allCasesSelected(){return S.caseId===ALL_CASES}
  function viewCaseName(){return allCasesSelected()?'Alle Fälle':((selectedSingleContext()||{}).label||currentCaseName())}
  function contextualize(items,ctx){
    return items.map((item,index)=>({...item,id:`${ctx.id}::${item.id||index}`,caseId:ctx.id,caseLabel:ctx.label}));
  }
  function icon(name){
    const common='viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';
    const paths={
      list:'<line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/>',
      file:'<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>',
      'file-text':'<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><line x1="10" y1="9" x2="8" y2="9"/>',
      'check-square':'<path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
      bell:'<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 7h18s-3 0-3-7"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
      clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
      calendar:'<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>',
      mail:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
      'credit-card':'<rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/>',
      badge:'<path d="M7 3h10l2 4-7 14L5 7z"/><path d="M9 7h6"/>',
      mic:'<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="22"/>',
      message:'<path d="M21 15a4 4 0 0 1-4 4H7l-4 4V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4z"/>',
      heart:'<path d="M20.8 6.6a5 5 0 0 0-8.8-1.9 5 5 0 0 0-8.8 1.9c-1 3 1.4 6 8.8 11 7.4-5 9.8-8 8.8-11Z"/><path d="M8 12h2.5l1-2 1.5 3 1-1H16"/>',
      upload:'<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M17 8l-5-5-5 5"/><path d="M12 3v12"/>',
      plus:'<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
      refresh:'<path d="M21 12a9 9 0 0 0-15-6.7L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 15 6.7L21 16"/><path d="M21 21v-5h-5"/>',
      edit:'<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
      trash:'<path d="M3 6h18M8 6V4h8v2M6 6l1 15h10l1-15M10 11v6M14 11v6"/>',
      eye:'<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
      play:'<polygon points="5 3 19 12 5 21 5 3"/>',
      inbox:'<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.5 5h13L22 12v7a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-7z"/>',
      send:'<path d="M22 2 11 13"/><path d="M22 2 15 22 11 13 2 9z"/>',
      user:'<path d="M20 21a8 8 0 0 0-16 0"/><circle cx="12" cy="7" r="4"/>',
      'user-check':'<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="m16 11 2 2 4-4"/>',
      folder:'<path d="M3 5a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
      landmark:'<path d="m3 10 9-6 9 6"/><path d="M5 10v8"/><path d="M9 10v8"/><path d="M15 10v8"/><path d="M19 10v8"/><path d="M3 18h18"/><path d="M2 22h20"/>',
      'log-in':'<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><path d="m10 17 5-5-5-5"/><path d="M15 12H3"/>',
      'log-out':'<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
      receipt:'<path d="M6 2 4 4 2 2v20l2-2 2 2 2-2 2 2 2-2 2 2 2-2 2 2 2-2 2 2V2l-2 2-2-2-2 2-2-2-2 2-2-2-2 2z"/><path d="M8 9h8"/><path d="M8 13h6"/>',
      car:'<path d="M5 17h14"/><path d="M6 17v2"/><path d="M18 17v2"/><path d="M3 12l2-6h14l2 6v5H3z"/><circle cx="7" cy="14" r="1"/><circle cx="17" cy="14" r="1"/>',
      wallet:'<path d="M20 7V5a2 2 0 0 0-2-2H5a3 3 0 0 0 0 6h15v12H5a3 3 0 0 1-3-3V6"/><path d="M16 13h4"/>',
      arrows:'<path d="m17 3 4 4-4 4"/><path d="M3 7h18"/><path d="m7 21-4-4 4-4"/><path d="M21 17H3"/>',
      filter:'<path d="M3 5h18"/><path d="M6 12h12"/><path d="M10 19h4"/>',
      target:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/><path d="m15 9 6-6"/><path d="M17 3h4v4"/>',
      hourglass:'<path d="M6 2h12"/><path d="M6 22h12"/><path d="M6 2c0 6 12 6 12 0"/><path d="M6 22c0-6 12-6 12 0"/>'
    };
    return `<svg ${common}>${paths[name]||paths.list}</svg>`;
  }
  function kindIcon(kind){
    const map={doku:'file-text',planning:'target',task:'check-square',follow:'bell',frist:'hourglass',calendar:'calendar',mail:'mail',finance:'credit-card',approval:'badge',memo:'mic',note:'message',health:'heart',debt:'file',cash:'wallet',document:'file-text',send:'send',inbox:'inbox',contact:'user',asset:'landmark',address:'user-check',contactmonitor:'user-check',intake:'log-in',outtake:'log-out',invoice:'receipt',mileage:'car'};
    return `<span class="cov-kind-icon cov-kind-${kind}">${icon(map[kind]||'list')}</span>`;
  }
  function localArraysByKey(rx){
    const out=[];
    try{
      for(let i=0;i<localStorage.length;i++){
        const k=localStorage.key(i)||'';if(!rx.test(k))continue;
        const raw=JSON.parse(localStorage.getItem(k)||'null');
        if(Array.isArray(raw))out.push(...raw);
        else if(raw&&typeof raw==='object')Object.values(raw).forEach(v=>{if(Array.isArray(v))out.push(...v)});
      }
    }catch(_e){}
    return out;
  }
  async function externalList(fn){
    try{
      const value=typeof fn==='function'?await fn():[];
      return Array.isArray(value)?value:[];
    }catch(_e){return []}
  }
  function storedFileRows(value,ctx,prefix){
    const out=[],seen=new Set();
    const visit=(item,key)=>{
      if(!item)return;
      if(Array.isArray(item)){item.forEach((entry,index)=>visit(entry,`${key||prefix}-${index}`));return}
      if(item instanceof Map){item.forEach((entry,mapKey)=>visit(entry,String(mapKey)));return}
      if(typeof item!=='object')return;
      const filename=text(item.filename||item.fileName||item.name||item.title||key);
      const looksLikeFile=!!(filename&&(item.mimeType||item.type||item.size!=null||item.createdAt||item.uploadedAt||item.updatedAt||item.dataBase64||item.blob||item.bytes));
      if(looksLikeFile){
        const signature=[ctx.id,filename,item.createdAt||item.uploadedAt||item.updatedAt||''].join('|');
        if(!seen.has(signature)){seen.add(signature);out.push({...item,id:item.id||key||`${prefix}-${out.length}`,filename,caseId:ctx.id,caseLabel:ctx.label})}
        return;
      }
      Object.entries(item).forEach(([childKey,child])=>visit(child,childKey));
    };
    visit(value,prefix||'file');
    return out;
  }
  async function loadCaseDocuments(contexts){
    const out=[];
    if(window.__appMode==='online'){
      await Promise.all(contexts.filter(ctx=>ctx.id&&ctx.id!=='current'&&ctx.id!=='unassigned').map(async ctx=>{
        try{
          const response=await fetch(`/api/documents/ordner-dateien?area=case&caseId=${encodeURIComponent(ctx.id)}`,{credentials:'same-origin'});
          if(!response.ok)return;
          const payload=await response.json();
          arr(payload&&payload.files).forEach(doc=>out.push({...doc,filename:doc.name||doc.filename,caseId:ctx.id,caseLabel:ctx.label,sourceType:'explorer'}));
        }catch(_e){}
      }));
      return out;
    }
    contexts.forEach(ctx=>{
      out.push(...storedFileRows(ctx.files,ctx,'file'));
      out.push(...storedFileRows(ctx.archives,ctx,'archive'));
    });
    return out;
  }
  function inlineUrl(url){return url+(url.includes('?')?'&':'?')+'inline=1'}
  function localAttachmentUrl(att){
    if(att&&att.dataUrl)return att.dataUrl;
    if(att&&att.previewDataUrl)return att.previewDataUrl;
    if(att&&att.dataBase64)return `data:${att.mimeType||att.type||'application/octet-stream'};base64,${att.dataBase64}`;
    return '';
  }
  /* v190: Hier entstanden die 165 Einzelabrufe je Seitenaufbau (110 Termine + 55 Aufgaben) -
     `Promise.all` über ALLE Zeilen, je Zeile ein eigener /attachments-Abruf. Weil
     updateFallakteFollowupCount() erst NACH diesem await läuft (@refreshExternal), blieb
     die Fallakte in der Seitenleiste solange ohne Zähler. Jetzt: EIN Sammelabruf je Art.
     Die Adressen für Anzeige und Download bleiben zeichengleich. */
  async function attachAssetsToRows(rows,kind){
    const online=window.__appMode==='online';
    const map=online&&typeof window.__attMapLaden==='function'
      ? await window.__attMapLaden(kind==='calendar'?'calendar':'todo')
      : null;
    await Promise.all(arr(rows).map(async row=>{
      const parentId=text(kind==='calendar'?(row.masterId||row.id||row.eventId):(row.id||row.todoId));
      if(!parentId)return;
      if(!online){
        row._covAssets=arr(row.attachments);
        return;
      }
      const base=kind==='calendar'?`/api/calendar/events/${encodeURIComponent(parentId)}/attachments`:`/api/todos/${encodeURIComponent(parentId)}/attachments`;
      const schmuecke=(liste)=>arr(liste).map(att=>({...att,url:inlineUrl(`${base}/${encodeURIComponent(att.id)}`),downloadUrl:`${base}/${encodeURIComponent(att.id)}`}));
      if(map){ row._covAssets=schmuecke(map[parentId]); return; }
      try{                                        /* Rückfall: Server ohne Sammelroute */
        const response=await fetch(base,{credentials:'same-origin'});
        if(!response.ok)return;
        row._covAssets=schmuecke((await response.json()).attachments);
      }catch(_e){}
    }));
    return rows;
  }
  async function loadCaseMail(contexts){
    /* Demo: die Fallordner des Übungspostfachs liefern die Fall-E-Mails (wie online der Server). */
    if(window.__demoModus&&typeof window.__mxDemoCaseMessages==='function'){
      const out=[];
      contexts.filter(ctx=>ctx.id&&ctx.id!=='current'&&ctx.id!=='unassigned').forEach(ctx=>{
        try{window.__mxDemoCaseMessages(ctx.label).forEach(message=>out.push({...message,caseId:ctx.id,caseLabel:ctx.label}));}catch(_e){}
      });
      return out;
    }
    if(window.__appMode!=='online')return [];
    const out=[];
    await Promise.all(contexts.filter(ctx=>ctx.id&&ctx.id!=='current'&&ctx.id!=='unassigned').map(async ctx=>{
      try{
        const response=await fetch(`/api/mailbox/case-messages?caseId=${encodeURIComponent(ctx.id)}`,{credentials:'same-origin'});
        if(!response.ok)return;
        arr((await response.json()).messages).forEach(message=>out.push({...message,caseId:ctx.id,caseLabel:ctx.label}));
      }catch(_e){}
    }));
    return out;
  }
  async function loadOverviewChanges(){
    if(window.__appMode!=='online')return arr(window.bueroLocal&&window.bueroLocal.betreuungsuebersichtHistory);
    try{
      const response=await fetch('/api/betreuungsuebersicht/history',{credentials:'same-origin'});
      if(!response.ok)return [];
      return arr((await response.json()).entries);
    }catch(_e){return []}
  }
  async function loadContactMonitor(){
    try{
      const snapshot=await window.__kmSnapshot();
      if(!snapshot||!Array.isArray(snapshot.list))throw new Error('Ungültige Kontaktauswertung.');
      S.contactMonitorError='';
      return snapshot.list;
    }catch(_e){S.contactMonitorError='Kontaktdaten konnten nicht geladen werden.';return []}
  }
  async function loadMileage(){
    try{
      if(window.__appMode!=='online')return arr(window.bueroLocal&&window.bueroLocal.mileageTrips);
      const response=await fetch('/api/mileage/trips',{credentials:'same-origin'});
      if(!response.ok)return [];
      const payload=await response.json();
      return arr(payload&&payload.trips);
    }catch(_e){return []}
  }
  function overviewVisible(){return !!document.querySelector('#modalBody .cov-shell')}
  async function refreshExternal(){
    if(S.loading)return;
    S.loading=true;
    /* Verbindungen vorwaermen (fire and forget): storageSelect-artige Felder werden synchron
       gebaut - ohne warmen Cache faellt das Speicherort-Feld beim ersten Klick still weg. */
    try{if(typeof window.__calLoadConnections==='function')window.__calLoadConnections()}catch(_e){}
    /* Ein Nachlade-Render würde .cov-shell neu bauen und damit einen offenen
       Schnellaktions-Dialog samt Eingaben verwerfen - während der Bearbeitung warten. */
    if(overviewVisible()&&!document.getElementById('covActionOverlay'))render();
    if(window.__appMode==='online'){
      try{
        const preload=window.__onlineCaseSync&&window.__onlineCaseSync.preloadCache||window.__onlinePreloadCases;
        if(typeof preload==='function')await preload();
      }catch(_e){}
    }
    const contexts=selectedContexts();
    const [todos,events,inbox,documents,mail,overviewChanges,contactMonitor,intakes,outtakes,invoices,mileage]=await Promise.all([
      externalList(window.__todoItemsAll),
      externalList(window.__calEventsAll),
      externalList(window.__inboxDocsGet),
      loadCaseDocuments(contexts),
      loadCaseMail(contexts),
      loadOverviewChanges(),
      loadContactMonitor(),
      externalList(window.__ciStoreLoad),
      externalList(window.__coStoreLoad),
      externalList(window.__invoicesGet),
      loadMileage()
    ]);
    await Promise.all([attachAssetsToRows(todos,'todo'),attachAssetsToRows(events,'calendar')]);
    S.external={todos,events,inbox,documents,mail,overviewChanges,contactMonitor,intakes,outtakes,invoices,mileage};
    S.loading=false;
    updateMenuCount();
    updateFallakteFollowupCount();
    /* Ein Nachlade-Render würde .cov-shell neu bauen und damit einen offenen
       Schnellaktions-Dialog samt Eingaben verwerfen - während der Bearbeitung warten. */
    if(overviewVisible()&&!document.getElementById('covActionOverlay'))render();
  }
  function caseNorm(v){return text(v).toLowerCase().replace(/\s*\([^)]*\)\s*$/,'').replace(/[^a-zäöüß0-9]+/gi,' ').replace(/\s+/g,' ').trim()}
  function objectCaseContext(obj,contexts){
    const directId=text(obj&&(obj.caseId||obj.case_id||obj.fallId||obj.fall_id||obj.clientId||obj.client_id));
    const directLabel=text(obj&&(obj.caseLabel||obj.caseName||obj.fallLabel||obj.fallName||obj.clientName||obj.personName));
    if(directId){
      const hit=contexts.find(ctx=>String(ctx.id)===directId);if(hit)return hit;
    }
    if(directLabel){
      const wanted=caseNorm(directLabel),hit=contexts.find(ctx=>caseNorm(ctx.label)===wanted);if(hit)return hit;
    }
    const title=text(obj&&(obj.title||obj.subject||obj.name));
    if(title&&typeof window.__titleMatchesCaseName==='function'){
      const hit=contexts.find(ctx=>window.__titleMatchesCaseName(title,ctx.label));if(hit)return hit;
    }
    const hay=caseNorm(JSON.stringify(obj||{}));
    return contexts.find(ctx=>hay.includes(caseNorm(ctx.id))||hay.includes(caseNorm(ctx.label)))||null;
  }
  function externalRows(source,contexts){
    // The central followup workspace collects originals for every permitted case.
    const selected=contexts[0]||null,all=(S.workspaceCollect||allCasesSelected())&&contexts.length>1;
    return arr(source).map(obj=>{
      let ctx=objectCaseContext(obj,caseContexts());
      const explicit=!!text(obj&&(obj.caseId||obj.case_id||obj.fallId||obj.fall_id||obj.caseLabel||obj.caseName||obj.fallLabel||obj.fallName));
      if(!ctx&&!all&&!explicit)ctx=selected;
      if(!ctx&&all)ctx={id:'unassigned',label:'Ohne Fallzuordnung',data:{},isActive:false};
      return {obj,ctx,explicit};
    }).filter(row=>row.ctx&&(all||!selected||row.ctx.id===selected.id));
  }
  function makeItem(kind,date,title,opts){
    opts=opts||{};
    const id=opts.id||`${kind}-${Math.random().toString(36).slice(2)}`;
    return {id,kind,filterType:opts.filterType||kind,date:isoDate(date)||todayIso(),title:text(title)||'(ohne Titel)',body:text(opts.body),tags:(opts.tags||[]).filter(Boolean).map(text),source:opts.source||null,action:opts.action||'',status:opts.status||'',planning:!!opts.planning,assets:opts.assets||[],prio:opts.prio||'',raw:opts.raw||null,caseId:text(opts.caseId),caseLabel:text(opts.caseLabel)};
  }
  function attachmentKind(p){
    const explicit=text(p&&p.kind).toLowerCase(),mime=text(p&&(p.mimeType||p.type)).toLowerCase(),name=text(p&&(p.filename||p.name)).toLowerCase();
    if(['image','audio','video','pdf','office','file'].includes(explicit))return explicit;
    if(mime.startsWith('image/')||/\.(jpe?g|png|gif|webp|heic|heif)$/i.test(name))return 'image';
    if(mime.startsWith('audio/')||/\.(mp3|m4a|aac|wav|ogg|oga|webm)$/i.test(name))return 'audio';
    if(mime.startsWith('video/')||/\.(mp4|mov|m4v|webm|avi|mkv)$/i.test(name))return 'video';
    if(mime==='application/pdf'||/\.pdf$/i.test(name))return 'pdf';
    return 'file';
  }
  function fileSizeLabel(size){
    const value=Number(size)||0;
    if(!value)return '';
    if(value>=1048576)return `${(value/1048576).toFixed(value>=10485760?0:1).replace('.',',')} MB`;
    return `${Math.max(1,Math.round(value/1024))} KB`;
  }
  function assetFrom(source,defaults){
    source=source||{};defaults=defaults||{};
    const mime=text(source.mimeType||source.contentType||source.type||defaults.mimeType);
    const name=text(source.filename||source.fileName||source.name||defaults.name)||'Anlage';
    const url=text(source.url||defaults.url||localAttachmentUrl(source));
    return {
      id:text(source.id||defaults.id),
      name,
      mimeType:mime,
      meta:[mime,fileSizeLabel(source.size||defaults.size)].filter(Boolean).join(' · '),
      kind:attachmentKind({...source,name,mimeType:mime}),
      url,
      downloadUrl:text(source.downloadUrl||defaults.downloadUrl||url),
      sourceType:text(source.sourceType||defaults.sourceType)
    };
  }
  function dokuItems(data,ctx){
    return arr(data.documentationEntries).map((d,i)=>{
      const entryId=text(d.id);
      const attachmentRows=[...arr(d.photos),...arr(d.attachments),...arr(d.files)].filter((row,index,all)=>all.findIndex(other=>String(other&&other.id||other&&other.filename||other&&other.name||'')===String(row&&row.id||row&&row.filename||row&&row.name||''))===index);
      const assets=attachmentRows.map(p=>{
        const serverUrl=window.__appMode==='online'&&ctx&&ctx.id&&entryId&&p.id
          ?`/api/cases/${encodeURIComponent(ctx.id)}/doku-entries/${encodeURIComponent(entryId)}/photos/${encodeURIComponent(p.id)}`
          :'';
        return assetFrom(p,{url:serverUrl,downloadUrl:serverUrl?`${serverUrl}?download=1`:localAttachmentUrl(p),sourceType:'doku'});
      });
      const t=[d.actorGroup,d.actor].filter(Boolean).join(' - ')||d.type||'Dokumentationseintrag';
      /* „Auto-Doku": Einträge, die die Software beim Arbeiten selbst mitschreibt - Spiegel von
         Aufgaben, Terminen, Überweisungen, Gesundheitseinträgen, Exporten … Sie sind fachlich
         richtig und bleiben in der Falldokumentation; in der Übersicht erscheint der Vorgang aber
         ohnehin als eigene Zeile, weshalb sie hier standardmäßig ausgeblendet werden.
         Erkennung an der Herkunft, NICHT am Text (Nutzer-Formulierungen sind frei). */
      const mirror=!!(d._autoDoku||/^auto:/i.test(String(d.source||''))||String(d.source||'')==='healthinfo');
      const planning=!!(d._autoDoku&&(d._autoDoku.isPlanning||/planung|planned|created|angelegt|noted/i.test(d._autoDoku.action||d._autoDoku.kind||'')));
      /* Banking/Finanz-Einträge (Nutzerwunsch 2026-07-26): Doku-Einträge aus Überweisung/
         Handkasse bzw. mit Finanz-Themenbereich zusätzlich unter dem Chip „Finanzen" führen.
         filterType ist der dafür vorgesehene Zweitfilter in itemMatchesTypeFilter. */
      const filterType=(d.source==='auto:transfer'||d.source==='auto:cash'||/^Finanzen/.test(String(d.type||'')))?'finance':undefined;
      return makeItem('doku',d.date||d.createdAt||d.year,t,{id:`doku-${i}`,body:d.freeDetail||d.note||d.detail,tags:['Doku',d.type,d.detail,d.contactType,assets.length?assets.length+' Anlagen':''],assets,planning,mirror,raw:d,filterType,action:`window.openDokuEntryForm&&window.openDokuEntryForm('${a(ctx&&ctx.id||currentCaseId())}',${i})`});
    });
  }
  function planningItems(data,ctx){
    const store=data.goalDecisionPlanning||{};
    return arr(store.records).map((record,i)=>{
      const kindName={wish:'Wunsch',goal:'Ziel',need:'Bedarf',measure:'Maßnahme',decision:'Entscheidung',review:'Prüfung',note:'Notiz (Bestand)'}[record.type]||'Planung';
      const planType=['wish','goal','need','measure','decision','review'].includes(record.type)?`plan-${record.type}`:'note';
      const done=/erledigt|abgeschlossen|verworfen|erreicht/i.test(record.status||'');
      const date=record.reviewDate||record.targetDate||record.decisionDate||record.updatedAt||record.createdAt;
      const body=record.type==='goal'?(record.smart&&record.smart.formulation||record.description):record.type==='wish'?(record.statement||record.description):record.type==='decision'?(record.decision&&record.decision.result||record.description):record.description;
      return makeItem('planning',date,`${kindName} - ${record.title||'(ohne Titel)'}`,{
        id:`planning-${record.id||i}`,
        filterType:planType,
        body,
        tags:['Wünsche, Ziele & Entscheidungen',kindName,record.area,record.status,record.reviewDate?'Prüfung '+deDate(record.reviewDate):''],
        status:done?'done':(record.status||'open'),
        planning:!done,
        raw:record,
        action:`window.openGoalDecisionPlanning&&window.openGoalDecisionPlanning('${a(record.id||'')}')`
      });
    });
  }
  /* Fähigkeiten & Alltag in der Fallübersicht (Nutzerwunsch 14.08.2026 abends):
     je erfasstem Bereich ein Vorgang (Chip „Fähigkeiten“), je Wiedervorlage-Datum
     ein echter follow-Eintrag für den Wiedervorlagen-Kasten. Klick springt in die
     Karte des Fähigkeiten-Menüs. */
  function abilityItems(data,ctx){
    const fp=(data.goalDecisionPlanning||{}).functionalProfile||{};
    const labels=(window.__housingV255&&window.__housingV255.domainLabels)||{};
    const out=[];
    const kurz=(v,n)=>{v=text(v);return v.length>n?v.slice(0,n-1)+'…':v};
    const push=(bereich,label,inhalt,stand,quelle,review,extra)=>{
      const sprung=`window.__fpHubSprungV255&&window.__fpHubSprungV255('${a(bereich)}')`;
      if(inhalt)out.push(makeItem('ability',stand||fp.updatedAt,`Fähigkeiten & Alltag - ${label}`,{
        id:`ability-${bereich}`,
        body:inhalt,
        tags:['Fähigkeiten & Alltag'].concat(extra||[]).concat([quelle?`Quelle: ${kurz(quelle,40)}`:'',review?('Prüfung '+deDate(review)):'']),
        raw:{bereich:bereich},
        action:sprung
      }));
      if(text(review))out.push(makeItem('follow',review,`Prüfung Fähigkeiten: ${label}`,{
        id:`ability-follow-${bereich}`,
        body:inhalt?kurz(inhalt,160):'',
        tags:['Fähigkeiten & Alltag'],
        source:'Fähigkeiten & Alltag',
        status:'open',planning:true,
        raw:{bereich:bereich},
        action:sprung
      }));
    };
    arr(fp.assessments).forEach(it=>{
      if(!it||!it.domain)return;
      const inhalt=[text(it.resources)&&('Ressourcen: '+kurz(it.resources,180)),text(it.impairments)&&('Einschränkungen: '+kurz(it.impairments,180))].filter(Boolean).join(' · ');
      push(it.domain,labels[it.domain]||it.domain,inhalt,it.assessedAt,it.source,it.reviewDate,[it.active===false?'zu prüfen':'aktuell',it.includeInReports!==false?'Berichte':'']);
    });
    const d=fp.dailyLife||{};
    const dText=[d.summary,d.routine,d.household].map(text).filter(Boolean)[0]||'';
    push('daily','Gestaltung der Alltagssituation',dText?('Alltag: '+kurz(dText,180)):'',d.assessedAt,d.source,d.reviewDate,[d.includeInReports!==false?'Berichte':'']);
    const w=fp.wishExpression||{};
    push('wish','Wunschäußerung',text(w.status)?('Einschätzung: '+w.status+(text(w.reason)?(' – '+kurz(w.reason,140)):'')):'',w.assessedAt,w.source,w.reviewDate,[w.includeInReports!==false?'Berichte':'']);
    return out;
  }
  /* Wohnsituation in der Fallübersicht (Nutzerwunsch 14.08.2026 abends): die vier
     Verlaufsbereiche des Wohnen-Menüs als Vorgänge mit eigenem Chip. */
  function wohnenItems(data,ctx){
    const ac=(data&&data.accommodation)||{};
    const out=[];
    const ARTEN=[
      ['housingSecurityEntries','Wohnsicherheit',{secured:'gesichert',at_risk:'gefährdet',temporary:'vorübergehend',unclear:'ungeklärt'}],
      ['accessibilityEntries','Barrierefreiheit',{accessible:'barrierefrei',partial:'teilweise barrierefrei',not_accessible:'nicht barrierefrei',unclear:'ungeklärt'}],
      ['currentProblemEntries','Aktuelle Probleme',{none:'keine',present:'vorhanden',unclear:'ungeklärt'}],
      ['supportEntries','Unterstützungsformen',{active:'aktiv',planned:'geplant',ended:'beendet',unknown:'ungeklärt'}]
    ];
    ARTEN.forEach(([key,label,statusText])=>{
      arr(ac[key]).forEach((entry,i)=>{
        if(!entry||typeof entry!=='object')return;
        const status=statusText[text(entry.status)]||text(entry.status);
        const formen=arr(entry.forms).map(text).filter(Boolean).join(', ');
        const body=[status?('Status: '+status):'',formen?('Formen: '+formen):'',text(entry.details)].filter(Boolean).join(' · ');
        if(!body&&!text(entry.entryDate))return;
        out.push(makeItem('wohnen',entry.entryDate||entry.updatedAt||entry.createdAt,`Wohnen - ${label}`,{
          id:`wohnen-${key}-${text(entry.id)||i}`,
          body,
          tags:['Wohnsituation',label,status,text(entry.endDate)?('bis '+deDate(entry.endDate)):''],
          raw:entry,
          action:`window.openHousingModal&&window.openHousingModal()`
        }));
      });
    });
    return out;
  }
  function todoItems(contexts){
    const source=S.external.todos.length?S.external.todos:localArraysByKey(/todo|aufgabe/i);
    return externalRows(source,contexts).map(({obj:t,ctx},i)=>{
      const title=text(t.title||t.name||t.task||t.subject),description=text(t.description||t.note);
      const itemType=typeof window.__todoItemType==='function'?window.__todoItemType(t):text(t.itemType||'task').toLowerCase();
      const kind=itemType==='followup'?'follow':(itemType==='deadline'?'frist':'task');
      const id=text(t.id||t.todoId);
      const typeLabel=kind==='follow'?'Wiedervorlage':(kind==='frist'?'Frist':'Aufgabe');
      const assets=arr(t._covAssets||t.attachments).map(att=>assetFrom(att,{url:localAttachmentUrl(att),sourceType:'todo'}));
      const action=id
        ?(kind==='follow'?`window.__caseOverview.openFollowupEditor('${a(id)}')`:`window.__caseOverview.openTodo('${a(id)}')`)
        :(kind==='follow'?'window.__caseOverview.openQuick("followup")':'window.openTodoFullView&&window.openTodoFullView()');
      return makeItem(kind,t.dueAt||t.dueDate||t.due||t.date||t.createdAt,title||typeLabel,{id:`${ctx.id}::${id?`todo-${id}`:`todo-${i}`}`,body:description,tags:[typeLabel,t.priority,t.status,t.done?'erledigt':'offen',assets.length?`${assets.length} Anlagen`:'' ],status:t.done?'done':'open',planning:!t.done,prio:t.priority,assets,raw:t,caseId:ctx.id,caseLabel:ctx.label,action});
    });
  }
  function calendarItems(contexts){
    const source=S.external.events.length?S.external.events:localArraysByKey(/calendar|termin|event/i);
    return externalRows(source,contexts).map(({obj:c,ctx},i)=>{
      const id=text(c.masterId||c.id||c.eventId);
      const assets=arr(c._covAssets||c.attachments).map(att=>assetFrom(att,{url:localAttachmentUrl(att),sourceType:'calendar'}));
      return makeItem('calendar',c.startAt||c.date||c.start||c.startDate||c.when,c.title||c.name||c.subject||'Kalendereintrag',{id:`${ctx.id}::${id?`cal-${id}`:`cal-${i}`}`,body:c.description||c.note||c.location||'',tags:['Kalender',c.type,c.status,c.location,c.allDay?'ganztägig':'',assets.length?`${assets.length} Anlagen`:'' ],status:c.status||((c.done||c.completed)?'done':'open'),planning:!(c.done||c.completed),assets,raw:c,caseId:ctx.id,caseLabel:ctx.label,action:id?`window.__caseOverview.openCalendar('${a(id)}')`:'window.openCalendarFullView&&window.openCalendarFullView()'});
    });
  }
  function inboxItems(contexts){
    return externalRows(S.external.inbox,contexts).map(({obj:d,ctx},i)=>{
      const id=text(d.id||d.documentId);
      const title=d.shortDescription||d.subject||d.sender||d.fileName||d.filename||'Posteingang';
      const url=id&&window.__appMode==='online'?`/api/inbox/${encodeURIComponent(id)}/file`:localAttachmentUrl(d);
      const assets=(d.fileName||d.filename||url)?[assetFrom(d,{name:d.fileName||d.filename||title,url,downloadUrl:url,sourceType:'inbox'})]:[];
      return makeItem('inbox',d.receivedDate||d.documentDate||d.uploadedAt||d.createdAt,title,{id:`${ctx.id}::${id?`inbox-${id}`:`inbox-${i}`}`,body:d.summary||d.ocrText||d.note||'',tags:['Posteingang',d.sender,d.status,d.retentionDigital],status:d.status,planning:false,assets,raw:d,caseId:ctx.id,caseLabel:ctx.label,action:'window.openInboxModal&&window.openInboxModal()'});
    });
  }
  function fristItems(data){
    return arr(data.fristen).map((f,i)=>{
      const done=!!(f.done||f.completed||/erledigt|abgeschlossen|verstrichen/i.test(f.status||''));
      return makeItem('frist',f.date||f.dueDate||f.deadline||f.frist,f.title||f.name||f.subject||'Frist',{id:`frist-${i}`,body:f.note||f.description||'',tags:['Frist',f.type,f.status],status:done?'done':'open',planning:!done,raw:f,action:'window.openFristenModal&&window.openFristenModal()'});
    });
  }
  function approvalItems(data){
    return arr(data.approvals).map((x,i)=>makeItem('approval',x.createdAt||x.date||x.requestDate||x.decisionDate,x.gegenstand||x.subject||x.massnahme||x.matter||x.title||x.category||'Genehmigung',{id:`approval-${i}`,body:x.note||x.description||x.reason||'',tags:['Genehmigung',x.category,x.status,x.authority||'Betreuungsgericht'],status:x.status,planning:/beantragt|offen|erwogen|angelegt/i.test(x.status||''),raw:x,action:'window.openApprovalsModal&&window.openApprovalsModal()'}));
  }
  function financeItems(data){
    const out=[];
    arr(data.schuldenregulierung).forEach((x,i)=>out.push(makeItem('debt',x.date||x.createdAt||x.updatedAt,x.creditor||x.title||x.reason||'Schuldenregulierung',{id:`debt-${i}`,body:x.note||x.description||'',tags:['Schulden',x.status,x.amount?String(x.amount)+' EUR':''],status:x.status,raw:x,action:'window.openSchuldenModal&&window.openSchuldenModal()'})));
    arr(data.handkasse).forEach((x,i)=>out.push(makeItem('cash',x.date||x.createdAt,x.title||x.purpose||x.type||'Handkasse',{id:`cash-${i}`,body:x.note||x.description||'',tags:['Handkasse',x.type,x.amount?String(x.amount)+' EUR':''],raw:x,action:'window.openHandkasseModal&&window.openHandkasseModal()'})));
    const liv=[...arr(data.livelihood&&data.livelihood.income),...arr(data.livelihood&&data.livelihood.expenses),...arr(data.benefits)];
    liv.forEach((x,i)=>out.push(makeItem('finance',x.date||x.createdAt||x.validFrom,x.title||x.description||x.provider||x.type||x.source||'Lebensunterhalt',{id:`liv-${i}`,body:x.note||x.details||'',tags:['Lebensunterhalt',x.type,x.status,x.monthly?String(x.monthly)+' EUR monatlich':''],raw:x,action:'window.openLebensunterhaltModal&&window.openLebensunterhaltModal()'})));
    return out;
  }
  function healthItems(data){
    const info=data.healthInfo||data.health||{};
    const groups=[
      ['Diagnose',info.diagnoses],['Medikation',info.medications],['Arzttermin',info.appointments],
      ['Krankenhaus',info.hospital],['Behandlung / Eingriff',info.procedures],
      ['Gesundheit',info.treatments],['Gesundheit',info.entries],['Gesundheit',data.healthEntries]
    ];
    let index=0;
    return groups.flatMap(([label,list])=>arr(list).map(x=>{
      const id=index++;
      const title=x.title||x.subject||x.text||x.name||x.procedure||x.reason||x.doctor||x.clinic||label;
      const body=x.note||x.description||x.details||x.recommendation||[x.dose,x.schedule].filter(Boolean).join(' ');
      return makeItem('health',x.date||x.from||x.since||x.createdAt||x.nextDate,title,{id:`health-${id}`,body,tags:['Gesundheit',label,x.type,x.status],planning:!!x.nextDate,raw:x,action:'window.openHealthModal&&window.openHealthModal()'});
    }));
  }
  function historyItems(data){
    return arr(data.history).slice(-80).map((h,i)=>{
      const k=/mail|e-?mail/i.test(JSON.stringify(h))?'mail':/posteingang|bescheid|scan/i.test(JSON.stringify(h))?'inbox':/versand|gesendet|ebo/i.test(JSON.stringify(h))?'send':/dokument|bericht|pdf/i.test(JSON.stringify(h))?'document':'note';
      const title=h.title||h.action||h.label||[h.actorGroup,h.actor].filter(Boolean).join(' - ')||[h.type,h.detail].filter(Boolean).join(' - ')||'Fallvorgang';
      const body=h.note||h.description||[h.type,h.detail,h.contact].filter(Boolean).join(' - ');
      return makeItem(k,h.date||h.createdAt||h.when,title,{id:`hist-${i}`,body,tags:[k==='send'?'Versand':k==='inbox'?'Posteingang':k==='document'?'Dokument':'Notiz',h.status,h.type,h.detail],raw:h,action:k==='mail'?'window.openMailApp&&window.openMailApp()':(k==='inbox'?'window.openInboxModal&&window.openInboxModal()':'')});
    });
  }
  function assetItems(data){
    const assets=data.assets||{},care=data.care||{},groups=[
      ['begin','Anfangsvermögen',care.startDate||data.startDate],
      ['debtsBegin','Schulden zu Beginn',care.startDate||data.startDate],
      ['end','Endvermögen',care.endDate||data.endDate||care.startDate],
      ['debtsEnd','Schulden zum Ende',care.endDate||data.endDate||care.startDate]
    ];
    return groups.flatMap(([key,label,fallbackDate])=>arr(assets[key]).map((x,i)=>{
      const amount=x.amount!=null&&text(x.amount)!==''?`${text(x.amount)} EUR`:'';
      const title=[label,x.category||x.type||x.details].filter(Boolean).join(' - ');
      return makeItem('asset',x.createdAt||x.updatedAt||x.date||fallbackDate,title||label,{id:`asset-${key}-${x.id||i}`,body:[x.details,x.institution].filter(Boolean).join(' · '),tags:['Vermögensaufstellung',label,amount],status:x.status,raw:x,action:'window.openVermoegenModal&&window.openVermoegenModal()'});
    }));
  }
  function addressItems(data){
    const out=[];
    arr(data.contactMerges).forEach((x,i)=>{
      const removed=arr(x.removed).map(entry=>entry&&((entry.contact&&entry.contact.name)||entry.label||entry.name)).filter(Boolean);
      out.push(makeItem('address',x.at||x.createdAt,`Adressbuch: Kontakte zu ${x.survivorLabel||'einem Kontakt'} zusammengeführt`,{id:`address-merge-${x.id||i}`,body:removed.length?`Zusammengeführt: ${removed.join(', ')}`:'Doppelte Kontakte wurden zusammengeführt.',tags:['Adressbuchänderung','Zusammenführung'],raw:x,action:'window.showImportedAddressbook&&window.showImportedAddressbook()'}));
    });
    arr(data.contacts).forEach((x,i)=>{
      const created=x.createdAt||x.created_at;
      const updated=x.updatedAt||x.updated_at||x.modifiedAt;
      const changed=updated||created||x.changeDate;
      if(!changed)return;
      const createdTime=created?new Date(created).getTime():NaN;
      const updatedTime=updated?new Date(updated).getTime():NaN;
      const wasCreated=!updated||(Number.isFinite(createdTime)&&Number.isFinite(updatedTime)&&Math.abs(updatedTime-createdTime)<2000);
      const label=x.name||x.displayName||[x.firstName||x.vorname,x.lastName||x.nachname].filter(Boolean).join(' ')||x.institution||'Kontakt';
      out.push(makeItem('address',changed,`Adressbuch: ${label} ${wasCreated?'angelegt':'aktualisiert'}`,{id:`address-contact-${x.id||i}`,body:[x.role,x.institution,x.city||x.ort].filter(Boolean).join(' · '),tags:['Adressbuchänderung',x.role,x.institution],raw:x,action:x.id?`window.openAddressbookContactEditor&&window.openAddressbookContactEditor('${a(x.id)}')`:'window.showImportedAddressbook&&window.showImportedAddressbook()'}));
    });
    return out;
  }
  /* V1.59.3 - Vorgangszeile (Nutzerentscheidung 2026-07-27).
     Ein Export-/Versandeintrag IST der Vorgang: er wird fortgeschrieben, nicht dupliziert
     (phase4MarkPrepared / phase4MarkStatus schreiben in denselben Eintrag). Deshalb traegt
     die Zeile den Dokumenttitel und eine Phasenkennzeichnung statt "Export - " / "Versand - ". */
  const VORGANG_KANAELE={mail:'Mail',ebo:'eBO',fax:'Fax',post:'Post',print:'Druck'};
  /* Ein Dokument kann per Mail UND eBO UND Fax hinausgegangen sein (real gemessen:
     confirmedChannels ["mail","ebo","fax"] bei nur channel "mail"). Deshalb alle Kanaele
     einsammeln: aus confirmedChannels, aus den Bestaetigungs-Ereignissen und zuletzt
     aus dem einzelnen channel. */
  function vorgangKanaele(x){
    const out=[];
    const merk=id=>{if(VORGANG_KANAELE[id]&&!out.includes(id))out.push(id)};
    arr(x&&x.confirmedChannels).forEach(c=>merk(text(c).toLowerCase()));
    arr(x&&x.events).forEach(ev=>{
      if(!ev||ev.type!=='confirmed')return;
      const worte=text(ev.label).toLowerCase().split(/[^a-z0-9äöüß]+/).filter(Boolean);
      Object.keys(VORGANG_KANAELE).forEach(id=>{if(worte.includes(VORGANG_KANAELE[id].toLowerCase()))merk(id)});
    });
    if(['sent','printed'].includes(text(x&&x.status)))merk(text(x&&x.channel).toLowerCase());
    return out;
  }
  function vorgangZeitpunkt(v){
    const tag=isoDate(v);if(!tag)return '';
    const uhr=text(v).match(/T(\d{2}):(\d{2})/);
    return deDate(v)+(uhr?` ${uhr[1]}:${uhr[2]}`:'');
  }
  /* V1.59.4 - Bestandsfilter fuer die Vorgangszeilen (Nutzerentscheidung 2026-07-27).
     Ob wirklich eine Datei geschrieben wurde, sagen die Daten NICHT: der Dateiname wird in
     phase4CreateHistory aus dem Vorlagennamen BERECHNET, bevor ueberhaupt etwas geschrieben
     ist, und ein normaler Browser-Download ist prinzipbedingt nicht bestaetigbar (a.click()
     meldet weder Erfolg noch Blockade). Real gemessen: bei abgebrochenem Speichern-Dialog
     meldet die Anwendung selbst "Export abgebrochen - nichts gespeichert" UND legt trotzdem
     einen Historieneintrag an; dasselbe bei abgebrochener Ordnerwahl und bei der Druckansicht.
     Was die Daten sehr wohl sagen, ist, ob der Vorgang je VORBEREITET oder VERSENDET wurde.
     Wir ziehen deshalb die entscheidbare Grenze, nicht die unentscheidbare: reine
     created-Eintraege ohne jede Vorbereitung sind keine Vorgangszeile.
     WICHTIG: Das ist nur die Fallübersicht. Die Export- und Versandhistorie (eigenes Modul,
     phase4HistoryHTML/showExportHistory) zeigt unveraendert ALLE Eintraege. */
  function vorgangUeberErstelltHinaus(x){
    const st=text(x&&x.status).toLowerCase();
    if(st==='prepared'||st==='sent'||st==='printed')return true;
    if(text(x&&x.preparedChannel)||text(x&&x.channel))return true;
    if(arr(x&&x.confirmedChannels).length)return true;
    return arr(x&&x.events).some(function(ev){
      const t=text(ev&&ev.type).toLowerCase();
      return t==='prepared'||t==='confirmed'||t==='sent'||t==='printed';
    });
  }
  function exportHistoryItems(ctx){
    const alle=arr((ctx.ui||{}).exportHistory||((ctx.data||{}).exportHistory));
    /* i bleibt bewusst der Index in der UNGEFILTERTEN Liste: er ist Teil der Zeilen-Id
       (export-${x.id||i}) und darf sich fuer Alt-Eintraege ohne eigene Id nicht verschieben. */
    const source=alle.map(function(x,i){return {x:x,i:i}}).filter(function(p){return vorgangUeberErstelltHinaus(p.x)});
    return source.map(({x,i})=>{
      const kanaele=vorgangKanaele(x);
      const kanalText=kanaele.map(id=>VORGANG_KANAELE[id]).join(', ');
      const roh=text(x.status);
      const verworfen=roh==='cancelled';
      const abgeschlossen=!verworfen&&(roh==='sent'||roh==='printed'||!!kanaele.length);
      const phase=verworfen?'Vorgang verworfen':(abgeschlossen?'Vorgang abgeschlossen':'Vorgang vorbereitet');
      /* phase4StatusLabel liefert den feinen Stand (Erstellt / Vorbereitet · Kanal / Versendet ·
         Kanaele / Gedruckt / Verworfen). Es wird nur aufgerufen, wenn confirmedChannels bereits
         ein Array ist - sonst wuerde phase4Channels() den Historieneintrag beim blossen Anzeigen
         veraendern. Ohne die Funktion (oder bei Altbestand) baut die Zeile den Text selbst. */
      let stand='';
      try{
        if(Array.isArray(x&&x.confirmedChannels)&&typeof window.phase4StatusLabel==='function')stand=text(window.phase4StatusLabel(x));
      }catch(_e){stand=''}
      const vorbereitetKanal=VORGANG_KANAELE[text(x.preparedChannel).toLowerCase()]||text(x.preparedChannel);
      if(!stand)stand=verworfen?'Verworfen':abgeschlossen?`Versendet${kanalText?' · '+kanalText:''}`:(roh==='prepared'?`Vorbereitet${vorbereitetKanal?' · '+vorbereitetKanal:''}`:'Erstellt');
      const title=text(x.documentTitle||x.title||x.filename)||'Dokument';
      /* Datum der Zeile: sentAt sonst createdAt. updatedAt ist bewusst NICHT dabei - eine
         blosse Notizaenderung wuerde den Vorgang sonst nach oben sortieren. Beide Zeitpunkte
         stehen im Text; die Uhrzeit haelt mehrere Vorgaenge desselben Tages auseinander. */
      const daten=[x.createdAt?`Exportiert ${vorgangZeitpunkt(x.createdAt)}`:'',x.sentAt?`Versendet ${vorgangZeitpunkt(x.sentAt)}`:''].filter(Boolean).join(' · ');
      return makeItem('send',x.sentAt||x.createdAt,title,{
        id:`export-${x.id||i}`,
        body:[phase,stand,daten,x.recipient||x.recipientEmail||x.recipientFax,x.subject,x.note].filter(Boolean).join(' · '),
        tags:['Export- und Versandhistorie',phase,...kanaele.map(id=>VORGANG_KANAELE[id]),x.filename],
        status:abgeschlossen?'done':(verworfen?'cancelled':(roh||'created')),
        raw:x,
        action:'window.showExportHistory&&window.showExportHistory()'
      });
    });
  }
  function reportTitle(reportId,fallback){
    try{return (REPORTS.find(report=>report.id===reportId)||{}).title||fallback||reportId||'Formular'}catch(_e){return fallback||reportId||'Formular'}
  }
  function reportHasContent(report){
    const fields=report&&report.fields||{};
    return Object.values(fields).some(field=>{
      const value=field&&typeof field==='object'&&'value' in field?field.value:field;
      return Array.isArray(value)?value.length:!!text(value);
    });
  }
  function reportUpdatedAt(report){
    const dates=[report&&report.updatedAt,report&&report.meta&&report.meta.updatedAt];
    Object.values(report&&report.fields||{}).forEach(field=>dates.push(field&&field.updatedAt));
    return dates.filter(Boolean).sort().pop()||'';
  }
  function reportAndArchiveItems(ctx){
    const out=[];
    /* V1.59.3 - Formularquelle gestrichen (Nutzerentscheidung 2026-07-27).
       Frueher lief hier eine Schleife ueber ctx.reports und legte fuer jeden Bericht,
       der reportHasContent() bestand, eine Zeile "Formular - <Titel>" an. Das war falsch:
       ensureState() legt fuer JEDEN der 81 Berichte eine Huelle an, und drei Automatiken
       (masterAutoValue-defaultValue, migrateSignatureStateV154 mit Boolean-Werten, die
       seedReport-Sonderfaelle) fuellen beim blossen Laden Felder. Gemessen: frisch angelegter,
       voellig leerer Fall = 41 solcher Zeilen, echter Fall = 79 - fast alle davon reine
       Automatik. Ein angefangener, nie exportierter Bericht ist kein Vorgang; sichtbar wird
       ein Dokument erst ueber seinen Export-/Versandeintrag (exportHistoryItems).
       reportHasContent/reportUpdatedAt bleiben als Helfer stehen, werden hier aber
       nicht mehr benutzt. */
    arr(ctx.archives).forEach((archive,index)=>{
      const reportId=text(archive.reportId);
      const title=reportTitle(reportId,archive.title);
      out.push(makeItem('document',archive.archivedAt||archive.updatedAt,`Archivfassung - ${title}`,{
        id:`archive-${archive.id||index}`,
        body:[archive.periodFrom,archive.periodTo,archive.sourceFile].filter(Boolean).join(' · '),
        tags:['Formulararchiv',reportId,archive.sourceFile],
        raw:archive,
        action:`window.openArchiveView&&window.openArchiveView('${a(reportId)}')`
      }));
    });
    return out;
  }
  function documentItems(contexts){
    return externalRows(S.external.documents,contexts).map(({obj:x,ctx},i)=>{
      const id=text(x.id||x.documentId);
      const filename=x.filename||x.fileName||x.name||x.title||'Dokument';
      const url=id&&window.__appMode==='online'?`/api/documents/files/${encodeURIComponent(id)}`:localAttachmentUrl(x);
      const asset=assetFrom(x,{id,name:filename,url,downloadUrl:url?`${url}?download=1`:'',sourceType:'explorer'});
      return makeItem('document',x.createdAt||x.uploadedAt||x.updatedAt||x.date,filename,{id:`${ctx.id}::document-${id||i}`,body:[x.pfad||x.path,x.description,x.mimeType||x.type].filter(Boolean).join(' · '),tags:['Datei-Explorer',x.pfad||x.path,x.mimeType||x.type],status:x.status,assets:[asset],raw:x,caseId:ctx.id,caseLabel:ctx.label,action:id?`window.__caseOverview.openExplorerDocument('${a(ctx.id)}','${a(id)}')`:'window.openDokumenteModal&&window.openDokumenteModal()'});
    });
  }
  function mailItems(contexts){
    return externalRows(S.external.mail,contexts).map(({obj:x,ctx},i)=>{
      const accountId=text(x.accountId),folder=text(x.folder||'INBOX'),uid=text(x.uid);
      const sender=x.from&&text(x.from.name||x.from.address);
      const body=text(x.text||x.preview||(x.html?String(x.html).replace(/<[^>]+>/g,' '):'')).replace(/\s+/g,' ').slice(0,4000);
      const base=`/api/mailbox/accounts/${encodeURIComponent(accountId)}/attachment?folder=${encodeURIComponent(folder)}&uid=${encodeURIComponent(uid)}`;
      const assets=arr(x.attachments).map((att,index)=>assetFrom({
        ...att,
        filename:att.filename,
        mimeType:att.contentType,
        url:inlineUrl(`${base}&idx=${encodeURIComponent(att.index==null?index:att.index)}`),
        downloadUrl:`${base}&idx=${encodeURIComponent(att.index==null?index:att.index)}`
      },{sourceType:'mail'}));
      return makeItem('mail',x.date,x.subject||'E-Mail',{id:`${ctx.id}::mail-${accountId}-${uid||i}`,body:[sender,body].filter(Boolean).join(' · '),tags:['Verknüpfte E-Mail',x.accountLabel,sender,assets.length?`${assets.length} Anlagen`:'' ],assets,raw:x,caseId:ctx.id,caseLabel:ctx.label,action:accountId&&uid?`window.__mxOpenMsg&&window.__mxOpenMsg('${a(accountId)}','${a(folder)}','${a(uid)}')`:'window.openMailApp&&window.openMailApp()'});
    });
  }
  function overviewChangeItems(contexts){
    return externalRows(S.external.overviewChanges,contexts).map(({obj:x,ctx},i)=>{
      const title=['Betreuungsübersicht',x.aenderungsart||'Änderung'].filter(Boolean).join(' - ');
      return makeItem('outtake',x.updatedAt||x.periodStart,title,{id:`${ctx.id}::overview-${x.periodStart||i}`,body:x.uebergabeAn?`Übergabe an: ${x.uebergabeAn}`:'Änderung in der Betreuungsübersicht',tags:['Betreuungsübersicht',x.periodStart,x.aenderungsart],raw:x,caseId:ctx.id,caseLabel:ctx.label,action:'window.openBetreuungsuebersichtModal&&window.openBetreuungsuebersichtModal()'});
    });
  }
  function contactMonitorItems(contexts){
    const source=arr(S.external.contactMonitor).map(x=>({...x,caseId:x.caseId||x.fallId,caseLabel:x.caseLabel||x.label}));
    return externalRows(source,contexts).filter(({obj:x})=>x.lastD||x.lastDate).map(({obj:x,ctx},i)=>{
      const title=`Kontaktmonitor - ${x.lastArt||x.lastType||'persönlicher Kontakt'}`;
      return makeItem('contactmonitor',x.lastD||x.lastDate,title,{id:`${ctx.id}::contactmonitor-${x.id||i}`,body:[x.turnus?`Turnus: ${x.turnus}`:'',x.nextDue?`Nächster Kontakt: ${deDate(x.nextDue)}`:''].filter(Boolean).join(' · '),tags:['Kontaktmonitor',x.status&&x.status.k,x.lastArt],status:x.status&&x.status.k,planning:!!x.nextDue,raw:x,caseId:ctx.id,caseLabel:ctx.label,action:'window.openKontaktMonitor&&window.openKontaktMonitor()'});
    });
  }
  function lifecycleItems(contexts){
    const intakeSource=arr(S.external.intakes).map(x=>({...x,caseId:x.caseId||(x.state&&x.state.targetCaseId),caseLabel:x.caseLabel||x.label}));
    const outtakeSource=arr(S.external.outtakes).map(x=>({...x,caseId:x.caseId||(x.state&&(x.state.caseId||x.state.targetCaseId)),caseLabel:x.caseLabel||x.label}));
    const intake=externalRows(intakeSource,contexts).map(({obj:x,ctx},i)=>makeItem('intake',(x.state&&x.state.base&&x.state.base.startDate)||x.updatedAt||x.createdAt,`Fallbeginn - ${x.label||ctx.label}`,{id:`${ctx.id}::intake-${x.id||i}`,body:x.status==='abgeschlossen'?'Fallaufnahme abgeschlossen.':'Fallaufnahme in Bearbeitung.',tags:['Fallbeginn',x.status],status:x.status,planning:x.status!=='abgeschlossen',raw:x,caseId:ctx.id,caseLabel:ctx.label,action:'window.openCaseIntake&&window.openCaseIntake()'}));
    const outtake=externalRows(outtakeSource,contexts).map(({obj:x,ctx},i)=>makeItem('outtake',(x.state&&x.state.endDate)||x.updatedAt||x.createdAt,`Fallabschluss - ${x.label||ctx.label}`,{id:`${ctx.id}::outtake-${x.id||i}`,body:[x.state&&x.state.reason,x.status==='abgeschlossen'?'Fallabschluss abgeschlossen.':'Fallabschluss in Bearbeitung.'].filter(Boolean).join(' · '),tags:['Fallabschluss',x.status],status:x.status,planning:x.status!=='abgeschlossen',raw:x,caseId:ctx.id,caseLabel:ctx.label,action:'window.openCaseOuttake&&window.openCaseOuttake()'}));
    return [...intake,...outtake];
  }
  function invoiceItems(contexts){
    return externalRows(S.external.invoices,contexts).map(({obj:x,ctx},i)=>{
      const id=text(x.id||x.invoiceId),zst=window.__invoiceStatus?window.__invoiceStatus(x):'',
        paid=zst?zst==='bezahlt':!!(x.eingangDatum||Number(x.eingangsbetrag)>0),
        nochOffen=window.__invoiceOffen?window.__invoiceOffen(x):!paid;   /* storniert ist weder bezahlt noch offen */
      const title=[x.reNummer?`Ausgangsrechnung ${x.reNummer}`:'Ausgangsrechnung',x.verwendungszweck||x.empfaenger].filter(Boolean).join(' - ');
      return makeItem('invoice',x.reDatum||x.createdAt,title,{id:`${ctx.id}::invoice-${id||i}`,body:[x.rechnungszeitraum,x.summe!=null?`${x.summe} EUR`:'',x.empfaenger].filter(Boolean).join(' · '),tags:['Betreuervergütung',paid?'bezahlt':(nochOffen?'offen':(zst||'—')),x.reNummer],status:paid?'done':'open',planning:nochOffen,raw:x,caseId:ctx.id,caseLabel:ctx.label,action:id?`window.__caseOverview.openInvoice('${a(id)}')`:'window.openInvoiceModal&&window.openInvoiceModal()'});
    });
  }
  function mileageItems(contexts){
    return externalRows(S.external.mileage,contexts).map(({obj:x,ctx},i)=>{
      const id=text(x.id||x.tripId),route=[x.startAdresse,x.zielAdresse].filter(Boolean).join(' → ');
      return makeItem('mileage',x.datum||x.date||x.createdAt,`Fahrt - ${x.fahranlass||x.purpose||'Fahrt des Falls'}`,{id:`${ctx.id}::mileage-${id||i}`,body:route,tags:['Fahrt',x.kilometer!=null?`${x.kilometer} km`:'',x.status,x.fahrerName],status:x.status,raw:x,caseId:ctx.id,caseLabel:ctx.label,action:id?`window.__caseOverview.openMileage('${a(id)}')`:'window.openMileageModal&&window.openMileageModal()'});
    });
  }
  function allItemsForContexts(contexts){
    contexts=arr(contexts);
    const list=[];
    contexts.forEach(ctx=>{
      const data=ctx.data||{};
      list.push(...contextualize(dokuItems(data,ctx),ctx),...contextualize(planningItems(data,ctx),ctx),...contextualize(abilityItems(data,ctx),ctx),...contextualize(wohnenItems(data,ctx),ctx),...contextualize(fristItems(data),ctx),...contextualize(approvalItems(data),ctx),...contextualize(financeItems(data),ctx),...contextualize(healthItems(data),ctx),...contextualize(historyItems(data),ctx),...contextualize(assetItems(data),ctx),...contextualize(addressItems(data),ctx),...contextualize(exportHistoryItems(ctx),ctx),...contextualize(reportAndArchiveItems(ctx),ctx));
    });
    list.push(...todoItems(contexts),...calendarItems(contexts),...inboxItems(contexts),...documentItems(contexts),...mailItems(contexts),...overviewChangeItems(contexts),...contactMonitorItems(contexts),...lifecycleItems(contexts),...invoiceItems(contexts),...mileageItems(contexts));
    const seen=new Set(),out=[];
    list.forEach((it,idx)=>{const key=S.workspaceCollect?String(it.id||idx):[it.caseId,it.kind,it.date,it.title,it.body].join('|').toLowerCase();if(seen.has(key))return;seen.add(key);it.id=it.id||`item-${idx}`;out.push(it)});
    out.sort((a,b)=>S.sort==='asc'?a.date.localeCompare(b.date):b.date.localeCompare(a.date));
    return out;
  }
  function allItems(){return allItemsForContexts(selectedContexts())}
  function itemMatchesTypeFilter(it,id){
    if(it.filterType===id||it.kind===id)return true;
    return (id==='finance'&&['finance','debt','cash','asset','invoice'].includes(it.kind))
      ||(id==='mail'&&['mail','inbox','send'].includes(it.kind))
      ||(id==='assets'&&it.kind==='asset')
      ||(id==='contacts'&&['contact','address','contactmonitor'].includes(it.kind))
      ||(id==='documents'&&['document','send'].includes(it.kind))
      ||(id==='casecycle'&&['intake','outtake'].includes(it.kind))
      ||(id==='memo'&&it.kind==='doku'&&it.assets.some(x=>['audio','video'].includes(x.kind)));
  }
  function filteredItems(){
    const q=S.query.toLowerCase();
    return allItems().filter(it=>{
      if(!S.types.size||![...S.types].some(id=>itemMatchesTypeFilter(it,id)))return false;
      if(S.hidePlanning&&it.planning)return false;
      if(S.hideMirrors&&it.mirror)return false;
      if(S.year!=='all'&&yOf(it.date)!==S.year)return false;
      if(S.status!=='all'){
        const done=/done|erledigt|wahrgenommen|zugestellt|genehmigt|bezahlt/i.test(it.status||it.tags.join(' '));
        if(S.status==='open'&&done)return false;
        if(S.status==='done'&&!done)return false;
      }
      if(q&&!(`${it.caseLabel} ${it.title} ${it.body} ${it.tags.join(' ')}`.toLowerCase().includes(q)))return false;
      return true;
    });
  }
  function followUps(items,limit){
    const now=todayIso();
    const result=items.filter(it=>it.status!=='done'&&it.kind==='follow')
      .sort((a,b)=>a.date.localeCompare(b.date)).map(it=>({...it,overdue:it.date<now}));
    return Number.isFinite(limit)?result.slice(0,limit):result;
  }
  function indicatorContexts(){
    const selected=selectedSingleContext();
    if(selected)return [selected];
    const activeId=String(currentCaseId()),active=caseContexts().find(ctx=>ctx.id===activeId);
    return active?[active]:[];
  }
  function updateFallakteFollowupCount(){
    const count=followUps(allItemsForContexts(indicatorContexts())).length;
    document.querySelectorAll('[data-group-fallakte-count]').forEach(el=>{
      el.className='ai-status-indicator';
      el.textContent=count?String(count):'';
      el.title=count?`${count} offene Wiedervorlage${count===1?'':'n'} des ausgewählten Falls`:'Keine offene Wiedervorlage im ausgewählten Fall';
    });
    try{if(typeof window.__syncIndicatorShapes==='function')window.__syncIndicatorShapes()}catch(_e){}
  }
  function chips(){
    const allActive=S.types.size===TYPE_IDS.length&&TYPE_IDS.every(id=>S.types.has(id));
    return `<button type="button" class="cov-chip ${allActive?'active':''}" aria-pressed="${allActive?'true':'false'}" onclick="window.__caseOverview.selectAllTypes()"><span class="cov-icon-small">${icon('list')}</span>Alle</button>`+
      `<button type="button" class="cov-chip warn ${S.hidePlanning?'active':''}" aria-pressed="${S.hidePlanning?'true':'false'}" onclick="window.__caseOverview.togglePlanning()">${S.hidePlanning?'Planung einblenden':'Planung ausblenden'}</button>`+
      `<button type="button" class="cov-chip warn ${S.hideMirrors?'active':''}" aria-pressed="${S.hideMirrors?'true':'false'}" title="Automatisch mitgeschriebene Doku-Einträge (Spiegel aus Aufgaben, Terminen, Gesundheit, Zahlungen …). Sie bleiben in der Falldokumentation erhalten - hier erscheint der Vorgang ohnehin als eigene Zeile." onclick="window.__caseOverview.toggleMirrors()">${S.hideMirrors?'Auto-Doku einblenden':'Auto-Doku ausblenden'}</button>`+
      TYPE_FILTERS.map(([id,label,ic])=>`<button type="button" class="cov-chip ${S.types.has(id)?'active':''}" aria-pressed="${S.types.has(id)?'true':'false'}" onclick="window.__caseOverview.toggleType('${id}')"><span class="cov-icon-small">${icon(ic)}</span>${e(label)}</button>`).join('');
  }
  function activeTypeSummary(){
    if(S.types.size===TYPE_IDS.length&&TYPE_IDS.every(id=>S.types.has(id)))return 'alle Vorgänge';
    if(!S.types.size)return 'keine Typen';
    const labels=TYPE_IDS.filter(id=>S.types.has(id)).map(id=>TYPE_LABELS[id]);
    return labels.length<=3?labels.join(', '):`${labels.length} Typen`;
  }
  function caseOptionsHtml(showActiveHint=true){
    const contexts=normalizeCaseSelection(),activeId=String(currentCaseId());
    return `<option value="${ALL_CASES}" ${S.caseId===ALL_CASES?'selected':''}>Alle Fälle (${contexts.length})</option>`+
      contexts.map(ctx=>`<option value="${a(ctx.id)}" ${String(S.caseId)===ctx.id?'selected':''}>${e(ctx.label)}${showActiveHint&&ctx.id===activeId?window.__casePickerCurrentHint():''}</option>`).join('');
  }
  /* „Start“ wechselt einen tatsächlich geöffneten Fall. Deshalb gibt es hier bewusst keine
     Sammeloption „Alle Fälle“. War sie zuvor in der Fallübersicht aktiv, wird für Start der
     aktuell geöffnete Fall gewählt; so bleiben auch die fallbezogenen Schnellaktionen nutzbar. */
  function startCaseOptionsHtml(){
    const contexts=caseContexts(),activeId=String(currentCaseId());
    if(!contexts.some(ctx=>ctx.id===String(S.caseId))){
      S.caseId=contexts.some(ctx=>ctx.id===activeId)?activeId:((contexts[0]&&contexts[0].id)||activeId);
    }
    return contexts.map(ctx=>`<option value="${a(ctx.id)}" ${String(S.caseId)===ctx.id?'selected':''}>${e(ctx.label)}</option>`).join('');
  }
  async function selectStartCase(v){
    const next=String(v||''),ctx=caseContexts().find(entry=>entry.id===next);
    if(!ctx){
      toastSafe('Der ausgewählte Fall ist nicht mehr verfügbar.');
      return false;
    }
    if(!(await activateCaseContext(ctx)))return false;
    S.caseId=String(currentCaseId());
    S.openIds.clear();
    await refreshExternal();
    try{
      if(typeof window.__startTodayOverviewRefresh==='function')await window.__startTodayOverviewRefresh();
    }catch(error){console.error(error)}
    updateFallakteFollowupCount();
    return true;
  }
  /* Fallauswahl IM Wiedervorlage-Editor: anders als caseOptionsHtml() ohne „Alle Fälle"
     (eine Wiedervorlage haengt an genau einem Fall) und mit der Moeglichkeit, die Fallbindung
     ganz zu loesen - buerobezogene Wiedervorlagen gibt es wirklich. */
  function followupCaseOptions(selId){
    const contexts=normalizeCaseSelection(),activeId=String(currentCaseId()),sel=String(selId||'');
    return `<option value="" ${sel?'':'selected'}>Kein Fall zugeordnet</option>`+
      contexts.map(ctx=>`<option value="${a(ctx.id)}" ${sel===String(ctx.id)?'selected':''}>${e(ctx.label)}${String(ctx.id)===activeId?window.__casePickerCurrentHint():''}</option>`).join('');
  }
  function headHtml(count){
    return `<div class="cov-head"><div class="cov-title"><h2>Fallübersicht</h2><p>${allCasesSelected()?'Fallübergreifende Arbeitsansicht aller geladenen Fälle.':'Alle Vorgänge, Wiedervorlagen, Notizen, Aufnahmen und automatische Einträge in einer kompakten Arbeitsansicht.'}</p></div><div class="cov-head-actions"><button class="cov-btn" type="button" onclick="window.__caseOverview.exportOverview()"><span class="cov-icon-small">${icon('file-text')}</span>PDF</button><button class="cov-btn" type="button" onclick="window.__caseOverview.refresh()"><span class="cov-icon-small">${icon('refresh')}</span>Aktualisieren</button><button class="cov-btn primary" type="button" onclick="window.__caseOverview.openQuick('followup')" ${allCasesSelected()?'disabled':''}><span class="cov-icon-small">${icon('plus')}</span>Neue Wiedervorlage</button></div></div>`;
  }
  function mobileTabsHtml(followupCount){
    const tab=(id,label,count)=>`<button class="cov-mobile-tab ${S.mobileTab===id?'is-active':''}" type="button" role="tab" aria-selected="${S.mobileTab===id?'true':'false'}" aria-controls="cov-${id}-panel" data-cov-mobile-tab="${id}" onclick="window.__caseOverview.setMobileTab('${id}')"><span>${e(label)}</span>${count==null?'':`<small>${count}</small>`}</button>`;
    return `<div class="cov-mobile-nav"><div class="cov-mobile-case-row"><div class="cov-field cov-mobile-case"><label>Fall</label><select id="covMobileCasePicker" class="mobile-case-picker-v171" onchange="window.__caseOverview.setCase(this.value)">${caseOptionsHtml(false)}</select></div><button class="cov-btn cov-mobile-refresh" type="button" title="Fallübersicht aktualisieren" aria-label="Fallübersicht aktualisieren" onclick="window.__caseOverview.refresh()"><span class="cov-icon-small">${icon('refresh')}</span></button></div><div class="cov-mobile-tabs" role="tablist" aria-label="Bereiche der Fallübersicht">${tab('list','Liste')}${tab('followups','Wiedervorlagen',followupCount)}${tab('quick','Schnellaktionen')}</div></div>`;
  }
  function leftHtml(fups){
    return `<aside id="cov-followups-panel" class="cov-left" role="tabpanel"><div class="cov-card"><div class="cov-card-body"><div class="cov-field"><label>Fall</label><select id="covCasePicker" onchange="window.__caseOverview.setCase(this.value)">${caseOptionsHtml()}</select></div></div></div><div class="cov-card cov-follow-card"><div class="cov-card-head"><span>${icon('bell')} Wiedervorlagen</span><small>${fups.length} offen</small></div><div class="cov-follow-list">${fups.length?fups.map(it=>{
      const followupId=it.raw&&text(it.raw.id||it.raw.todoId);
      return `<div class="cov-follow-item" onclick="window.__caseOverview.openItem('${a(it.id)}')"><strong>${e(it.title)}</strong><div class="cov-follow-meta"><span class="cov-follow-date">${deDate(it.date)}</span><span class="cov-prio ${it.overdue?'high':''}">${it.overdue?'überfällig':(it.kind==='frist'?'Frist':'Wiedervorlage')}</span><span class="cov-follow-context">${allCasesSelected()&&it.caseLabel?`<span class="cov-follow-case"> · ${e(it.caseLabel)}</span>`:''}<span class="cov-follow-source"> · aus ${e(it.source||kindLabel(it.kind))}</span></span></div>${followupId?`<button class="cov-follow-done" type="button" title="Wiedervorlage beenden" aria-label="Wiedervorlage ${a(it.title)} beenden" onclick="event.stopPropagation();window.__caseOverview.setFollowupDone('${a(followupId)}',true)">${icon('check-square')}</button><button class="cov-follow-snooze" type="button" title="Um 14 Tage verlängern (überfällige ab heute)" aria-label="Wiedervorlage ${a(it.title)} um 14 Tage verlängern" onclick="event.stopPropagation();window.__caseOverview.snoozeFollowup('${a(followupId)}','${a(it.date)}',14)">${icon('clock')}</button>`:''}</div>`;
    }).join(''):'<div class="cov-empty">Keine offenen Wiedervorlagen erkannt.</div>'}</div></div></aside>`;
  }
  function rightHtml(){
    const disabled=allCasesSelected()?'disabled':'';
    return `<aside id="cov-quick-panel" class="cov-right" role="tabpanel"><div class="cov-card"><div class="cov-card-head"><span>${icon('play')} Schnellaktionen</span></div><div class="cov-card-body"><div class="cov-quick-grid"><div class="cov-quick-sec">Sofort erfassen</div><button class="cov-btn primary" type="button" onclick="window.__caseOverview.openQuick('note')" ${disabled}>${icon('message')} Notiz</button><button class="cov-btn" type="button" onclick="window.__caseOverview.memo()" ${disabled}>${icon('mic')} Aufnahme</button><button class="cov-btn" type="button" onclick="window.__caseOverview.openQuick('attachment')" ${disabled}>${icon('upload')} Anlage</button><button class="cov-btn" type="button" onclick="window.__caseOverview.openQuick('transcript')" ${disabled}>${icon('file-text')} Transkript</button><div class="cov-quick-sec">Planen & Termine</div><button class="cov-btn" type="button" onclick="window.__caseOverview.openQuick('followup')" ${disabled}>${icon('bell')} Wiedervorlage</button><button class="cov-btn" type="button" onclick="window.__caseOverview.openQuick('calendar')" ${disabled}>${icon('calendar')} Termin</button><button class="cov-btn" type="button" onclick="window.__caseOverview.openQuick('task')" ${disabled}>${icon('check-square')} Aufgabe</button><button class="cov-btn" type="button" onclick="window.__caseOverview.openQuick('deadline')" ${disabled}>${icon('hourglass')} Frist</button><button class="cov-btn" type="button" onclick="window.__caseOverview.openQuick('planning')" ${disabled}>${icon('target')} Planung</button><div class="cov-quick-sec">Kontakt & Post</div><button class="cov-btn" type="button" onclick="window.__caseOverview.openQuick('communication')" ${disabled}>${icon('mail')} E-Mail / Post</button><button class="cov-btn" type="button" onclick="window.__caseOverview.openQuick('contact')" ${disabled}>${icon('user-check')} Kontakt</button><div class="cov-quick-sec">Geld & Vermögen</div><button class="cov-btn" type="button" onclick="window.__caseOverview.openQuick('cash')" ${disabled}>${icon('wallet')} Handkasse</button><button class="cov-btn" type="button" onclick="window.__caseOverview.openQuick('transfer')" ${disabled}>${icon('arrows')} Überweisung</button><button class="cov-btn" type="button" onclick="window.__caseOverview.openQuick('banking')" ${disabled}>${icon('landmark')} Banking</button><button class="cov-btn" type="button" onclick="window.__caseOverview.openQuick('asset')" ${disabled}>${icon('landmark')} Vermögen</button><button class="cov-btn" type="button" onclick="window.__caseOverview.openQuick('livelihood')" ${disabled}>${icon('credit-card')} Lebensunterhalt</button><button class="cov-btn" type="button" onclick="window.__caseOverview.openQuick('debt')" ${disabled}>${icon('file-text')} Schulden</button><button class="cov-btn" type="button" onclick="window.__caseOverview.openQuick('remuneration')" ${disabled}>${icon('credit-card')} Vergütung</button><button class="cov-btn" type="button" onclick="window.__caseOverview.openQuick('mileage')" ${disabled}>${icon('car')} Fahrt</button><div class="cov-quick-sec">Betreuung & Gesundheit</div><button class="cov-btn" type="button" onclick="window.__caseOverview.openQuick('health')" ${disabled}>${icon('heart')} Gesundheit</button><button class="cov-btn" type="button" onclick="window.__caseOverview.openQuick('casecycle')" ${disabled}>${icon('log-in')} Fallverlauf</button><button class="cov-btn" type="button" title="Fähigkeiten & Alltag des ausgewählten Falls öffnen" onclick="window.__caseOverview.quickRun('abilityOpen')" ${disabled}>${icon('badge')} Fähigkeiten</button><button class="cov-btn" type="button" title="Wohnsituation des ausgewählten Falls öffnen" onclick="window.__caseOverview.quickRun('housingOpen')" ${disabled}>${icon('landmark')} Wohnen</button><div class="cov-quick-sec">Berichte & Gericht</div><button class="cov-btn cov-quick-long" type="button" title="Bericht oder Formular für den ausgewählten Fall öffnen" onclick="window.__caseOverview.quickRun('reportsOpen')" ${disabled}>${icon('file-text')}<span>Bericht / Formular</span></button><button class="cov-btn cov-quick-long" type="button" title="Rechnungslegung des ausgewählten Falls öffnen" onclick="window.__caseOverview.quickRun('report:accounting')" ${disabled}>${icon('credit-card')}<span>Rechnungslegung</span></button><button class="cov-btn cov-quick-long" type="button" title="Betreuungsübersicht des ausgewählten Falls öffnen" onclick="window.__caseOverview.quickRun('caseSummaryOpen')" ${disabled}>${icon('list')}<span>Betreuungsübersicht</span></button><button class="cov-btn" type="button" onclick="window.__caseOverview.openQuick('approval')" ${disabled}>${icon('badge')} Genehmigung</button><div class="cov-quick-sec">Akte & Dokumente</div><button class="cov-btn" type="button" onclick="window.__caseOverview.openQuick('document')" ${disabled}>${icon('file-text')} Dokument</button><button class="cov-btn cov-quick-long" type="button" title="Vollständige Falldokumentation öffnen" onclick="window.__caseOverview.quickRun('caseDocumentationOpen')" ${disabled}>${icon('file-text')}<span>Dokumentation</span></button><button class="cov-btn cov-quick-long" type="button" title="Fallchronik im Datei-Explorer öffnen" onclick="window.__caseOverview.quickRun('caseChronicleOpen')" ${disabled}>${icon('calendar')}<span>Fallchronik</span></button></div></div></div></aside>`;
  }
  function filterHtml(count){
    const years=[...new Set(allItems().map(it=>yOf(it.date)).filter(Boolean))].sort((a,b)=>b.localeCompare(a));
    return `<div class="cov-filterbox ${S.filtersOpen?'is-open':''}"><div class="cov-search-row"><div class="cov-field"><label>Suche</label><input id="covSearch" value="${a(S.query)}" oninput="window.__caseOverview.setQuery(this.value)" placeholder="Notiz, Akteur, Vorgang, Transkript, Anlage ..."></div><button class="cov-btn" type="button" aria-expanded="${S.filtersOpen?'true':'false'}" onclick="window.__caseOverview.toggleFilters()">${S.filtersOpen?'Filter ausblenden':'Filter anzeigen'}</button><span class="cov-count-pill">${count} Treffer</span></div><div class="cov-filter-panel"><div class="cov-filter-grid"><div class="cov-field"><label>Zeitraum</label><select onchange="window.__caseOverview.setYear(this.value)"><option value="all">Alle Jahre</option>${years.map(y=>`<option value="${a(y)}" ${S.year===y?'selected':''}>${e(y)}</option>`).join('')}</select></div><div class="cov-field"><label>Status</label><select onchange="window.__caseOverview.setStatus(this.value)"><option value="all" ${S.status==='all'?'selected':''}>Alle Status</option><option value="open" ${S.status==='open'?'selected':''}>Nur offen/geplant</option><option value="done" ${S.status==='done'?'selected':''}>Nur erledigt</option></select></div><div class="cov-field"><label>Sortierung</label><select onchange="window.__caseOverview.setSort(this.value)"><option value="desc" ${S.sort==='desc'?'selected':''}>Neueste zuerst</option><option value="asc" ${S.sort==='asc'?'selected':''}>Älteste zuerst</option></select></div></div><div class="cov-chip-row">${chips()}</div><button class="cov-btn cov-mobile-filter-reset" type="button" style="margin-top:16px" onclick="window.__caseOverview.resetFilters()">${icon('filter')} Filter zurücksetzen</button></div></div>`;
  }
  function kindLabel(kind){return {doku:'Falldokumentation',planning:'Wünsche, Ziele & Entscheidungen',ability:'Fähigkeiten & Alltag',wohnen:'Wohnsituation',task:'Aufgabe',follow:'Wiedervorlage',frist:'Frist',calendar:'Kalender',mail:'E-Mail',finance:'Finanzen',approval:'Genehmigung',memo:'Sprachmemo',note:'Notiz',health:'Gesundheit',debt:'Schulden',cash:'Handkasse',document:'Dokument',send:'Export / Versand',inbox:'Posteingang',contact:'Kontakt',asset:'Vermögensaufstellung',address:'Adressbuchänderung',contactmonitor:'Kontaktmonitor',intake:'Fallbeginn',outtake:'Fallabschluss',invoice:'Ausgangsrechnung',mileage:'Fahrt',assets:'Vermögen',contacts:'Kontakte',documents:'Dokumente',casecycle:'Fallverlauf'}[kind]||'Vorgang'}
  function assetHtml(item,asset,index){
    const url=a(asset.url||asset.downloadUrl||'');
    const open=`event.stopPropagation();window.__caseOverview.openAsset('${a(item.id)}',${index})`;
    let preview='';
    if(url&&asset.kind==='image')preview=`<div class="cov-asset-preview"><img src="${url}" alt="${a(asset.name)}" loading="lazy" onclick="${open}"></div>`;
    else if(url&&asset.kind==='audio')preview=`<div class="cov-asset-preview"><audio src="${url}" controls preload="metadata" onclick="event.stopPropagation()"></audio></div>`;
    else if(url&&asset.kind==='video')preview=`<div class="cov-asset-preview"><video src="${url}" controls preload="metadata" onclick="event.stopPropagation()"></video></div>`;
    else if(url&&asset.kind==='pdf')preview=`<div class="cov-asset-preview"><iframe src="${url}#toolbar=0&navpanes=0" title="${a(asset.name)}" loading="lazy"></iframe></div>`;
    return `<div class="cov-asset cov-asset-${a(asset.kind||'file')}"><span class="cov-icon-small">${icon(asset.kind==='image'?'eye':(asset.kind==='audio'||asset.kind==='video'?'play':'file-text'))}</span><div><strong title="${a(asset.name)}">${e(asset.name)}</strong><small>${e(asset.meta||'Anlage')}</small></div>${url?`<button class="cov-asset-open" type="button" title="Anlage öffnen" onclick="${open}">${icon('eye')}</button>`:''}${preview}</div>`;
  }
  function detailValue(value){
    if(value===true)return 'Ja';
    if(value===false)return 'Nein';
    if(value==null)return '';
    if(Array.isArray(value))return value.map(detailValue).filter(Boolean).join(', ');
    if(typeof value==='object'){
      const label=text(value.name||value.displayName||value.label||value.title);
      const address=text(value.address||value.email);
      return [label,address&&address!==label?address:''].filter(Boolean).join(' · ');
    }
    return text(value);
  }
  function detailPick(source){
    const paths=[...arguments].slice(1);
    for(const path of paths){
      let value=source;
      for(const key of String(path).split('.')){
        if(value==null||typeof value!=='object'){value=null;break}
        value=value[key];
      }
      const formatted=detailValue(value);
      if(formatted)return formatted;
    }
    return '';
  }
  function detailDate(value){
    const raw=detailValue(value);
    if(!raw)return '';
    const date=deDate(raw);
    const time=(raw.match(/[T ](\d{2}):(\d{2})/)||[]).slice(1).join(':');
    return time?`${date}, ${time} Uhr`:date;
  }
  function detailEuro(value){
    const raw=detailValue(value);
    if(!raw)return '';
    return /(?:EUR|€)/i.test(raw)?raw:`${raw} EUR`;
  }
  function detailStatus(value){
    const raw=detailValue(value),key=raw.toLowerCase();
    return {open:'Offen',offen:'Offen',done:'Erledigt',completed:'Erledigt',erledigt:'Erledigt',approved:'Genehmigt',genehmigt:'Genehmigt',paid:'Bezahlt',bezahlt:'Bezahlt',new:'Neu',neu:'Neu',created:'Erstellt',ok:'In Ordnung',pending:'Ausstehend',abgeschlossen:'Abgeschlossen'}[key]||raw;
  }
  function detailPriority(value){
    const raw=detailValue(value),key=raw.toLowerCase();
    return {normal:'Normal',high:'Hoch',hoch:'Hoch',low:'Niedrig',niedrig:'Niedrig'}[key]||raw;
  }
  function detailChannel(value){
    const raw=detailValue(value),key=raw.toLowerCase();
    return {letterhead:'Briefkopf',mail:'E-Mail',email:'E-Mail',ebo:'eBO',fax:'Fax',post:'Post'}[key]||raw;
  }
  function detailMime(value){
    const raw=detailValue(value),key=raw.toLowerCase();
    if(key==='application/pdf')return 'PDF';
    if(key.startsWith('image/'))return 'Bild';
    if(key.startsWith('audio/'))return 'Audio';
    if(key.startsWith('video/'))return 'Video';
    return raw;
  }
  function factsForItem(it){
    const r=it.raw&&typeof it.raw==='object'?it.raw:{};
    const facts=[];
    const add=(label,value)=>{
      value=detailValue(value);
      if(label==='Status')value=detailStatus(value);
      else if(label==='Priorität')value=detailPriority(value);
      else if(label==='Kanal')value=detailChannel(value);
      else if(label==='Dateityp')value=detailMime(value);
      else if(label==='Turnus'&&/^\d+$/.test(value))value+=` Tage`;
      if(!value||facts.some(f=>f[0]===label&&f[1]===value))return;
      facts.push([label,value]);
    };
    if(it.kind==='doku'){
      add('Bereich',detailPick(r,'actorGroup'));
      add('Beteiligter',detailPick(r,'actor'));
      add('Art',detailPick(r,'type'));
      add('Vorgang',detailPick(r,'detail'));
      add('Kontaktart',detailPick(r,'contactType'));
      add('Quelle',detailPick(r,'source'));
    }else if(it.kind==='planning'){
      add('Planungsart',({wish:'Wunsch',goal:'Ziel',need:'Bedarf',measure:'Maßnahme',decision:'Entscheidung',review:'Prüfung'}[r.type]||detailPick(r,'type')));
      add('Lebensbereich',detailPick(r,'area'));
      add('Status',detailPick(r,'status')||it.status);
      add('Zieltermin',detailDate(detailPick(r,'targetDate','decisionDate')));
      add('Nächste Prüfung',detailDate(detailPick(r,'reviewDate')));
      add('Verantwortlich',detailPick(r,'responsible','owner'));
    }else if(['task','follow','frist'].includes(it.kind)){
      add('Fällig',detailDate(detailPick(r,'dueAt','dueDate','due','deadline','date')||it.date));
      add('Priorität',detailPick(r,'priority')||it.prio);
      add('Status',r.done?'Erledigt':(detailPick(r,'status')||it.status));
      add('Liste / Kalender',detailPick(r,'calendarLabel','calendarName','listName'));
      add('Wiederholung',detailPick(r,'recurrence','repeat'));
      add('Zuständig',detailPick(r,'assigneeName','assignee','owner'));
    }else if(it.kind==='calendar'){
      add('Beginn',detailDate(detailPick(r,'startAt','start','startDate','date')));
      add('Ende',detailDate(detailPick(r,'endAt','end','endDate')));
      add('Ort',detailPick(r,'location'));
      add('Status',detailPick(r,'status')||it.status);
      add('Ganztägig',r.allDay===true?'Ja':'');
      add('Kalender',detailPick(r,'calendarLabel','calendarName'));
    }else if(it.kind==='mail'){
      add('Absender',detailPick(r,'from','sender'));
      add('Empfänger',detailPick(r,'to','recipients'));
      add('Konto',detailPick(r,'accountLabel','accountName'));
      add('Ordner',detailPick(r,'folder'));
      add('Status',detailPick(r,'status'));
    }else if(it.kind==='inbox'){
      add('Absender',detailPick(r,'sender'));
      add('Eingang',detailDate(detailPick(r,'receivedDate','uploadedAt','createdAt')));
      add('Dokumentdatum',detailDate(detailPick(r,'documentDate')));
      add('Status',detailPick(r,'status')||it.status);
      add('Aufbewahrung',detailPick(r,'retentionDigital'));
    }else if(it.kind==='approval'){
      add('Kategorie',detailPick(r,'category'));
      add('Stelle',detailPick(r,'authority')||'Betreuungsgericht');
      add('Status',detailPick(r,'status')||it.status);
      add('Beantragt',detailDate(detailPick(r,'requestDate','createdAt')));
      add('Entschieden',detailDate(detailPick(r,'decisionDate')));
    }else if(it.kind==='debt'){
      add('Gläubiger',detailPick(r,'creditor'));
      add('Betrag',detailEuro(detailPick(r,'amount')));
      add('Art',detailPick(r,'category','type'));
      add('Status',detailPick(r,'status')||it.status);
      add('Rate',detailEuro(detailPick(r,'installment','monthly')));
    }else if(it.kind==='cash'){
      add('Betrag',detailEuro(detailPick(r,'amount')));
      add('Art',detailPick(r,'type'));
      add('Verwendung',detailPick(r,'purpose','title'));
      add('Beleg',detailPick(r,'receiptNumber','receipt'));
    }else if(it.kind==='finance'){
      add('Betrag',detailEuro(detailPick(r,'monthly','amount')));
      add('Art',detailPick(r,'type'));
      add('Leistungsträger',detailPick(r,'provider','source'));
      add('Gültig ab',detailDate(detailPick(r,'validFrom')));
      add('Status',detailPick(r,'status')||it.status);
    }else if(it.kind==='asset'){
      add('Betrag',detailEuro(detailPick(r,'amount')));
      add('Kategorie',detailPick(r,'category','type'));
      add('Institution',detailPick(r,'institution'));
      add('Status',detailPick(r,'status')||it.status);
    }else if(it.kind==='invoice'){
      add('Rechnungsnummer',detailPick(r,'reNummer','invoiceNumber'));
      add('Betrag',detailEuro(detailPick(r,'summe','amount')));
      add('Empfänger',detailPick(r,'empfaenger','recipient'));
      add('Zeitraum',detailPick(r,'rechnungszeitraum','period'));
      add('Status',it.status==='done'?'Bezahlt':'Offen');
      add('Zahlungseingang',detailDate(detailPick(r,'eingangDatum')));
    }else if(it.kind==='health'){
      add('Art',detailPick(r,'type'));
      add('Arzt / Praxis',detailPick(r,'doctor','practice'));
      add('Klinik',detailPick(r,'clinic','hospital'));
      add('Dosierung',detailPick(r,'dose'));
      add('Einnahme / Turnus',detailPick(r,'schedule','frequency'));
      add('Nächster Termin',detailDate(detailPick(r,'nextDate')));
    }else if(it.kind==='document'){
      add('Dateiname',detailPick(r,'filename','fileName','name','sourceFile'));
      add('Ordner',detailPick(r,'pfad','path'));
      add('Dateityp',detailPick(r,'mimeType','type'));
      add('Status',detailPick(r,'status')||it.status);
      add('Zeitraum',detailPick(r,'periodFrom','periodTo'));
    }else if(it.kind==='send'){
      add('Empfänger',detailPick(r,'recipient','recipientEmail','recipientFax'));
      add('Kanal',detailPick(r,'channel','preparedChannel','exportMode'));
      add('Status',detailPick(r,'status')||it.status);
      add('Datei',detailPick(r,'filename'));
      add('Betreff',detailPick(r,'subject'));
    }else if(['address','contact'].includes(it.kind)){
      add('Rolle',detailPick(r,'role'));
      add('Institution',detailPick(r,'institution'));
      add('Ort',detailPick(r,'city','ort'));
      add('E-Mail',detailPick(r,'email'));
      add('Telefon',detailPick(r,'phone','telephone'));
    }else if(it.kind==='contactmonitor'){
      add('Kontaktart',detailPick(r,'lastArt','lastType'));
      add('Letzter Kontakt',detailDate(detailPick(r,'lastD','lastDate')));
      add('Turnus',detailPick(r,'turnus'));
      add('Nächster Kontakt',detailDate(detailPick(r,'nextDue')));
      add('Status',detailPick(r,'status.k')||it.status);
    }else if(['intake','outtake'].includes(it.kind)){
      add('Status',detailPick(r,'status')||it.status);
      add(it.kind==='intake'?'Betreuungsbeginn':'Fallende',detailDate(detailPick(r,it.kind==='intake'?'state.base.startDate':'state.endDate')));
      add('Grund',detailPick(r,'state.reason'));
    }else if(it.kind==='mileage'){
      add('Strecke',detailPick(r,'kilometer')?`${detailPick(r,'kilometer')} km`:'');
      add('Von',detailPick(r,'startAdresse','startAddress'));
      add('Nach',detailPick(r,'zielAdresse','destinationAddress'));
      add('Fahrer',detailPick(r,'fahrerName','driverName'));
      add('Status',detailPick(r,'status')||it.status);
    }
    if(!facts.some(f=>f[0]==='Status'))add('Status',it.status);
    if(!facts.some(f=>f[0]==='Priorität'))add('Priorität',it.prio);
    return facts.slice(0,6);
  }
  function summaryLabelForItem(it){
    if(it.kind==='doku')return 'Inhalt der Falldokumentation';
    if(it.kind==='mail')return 'Nachrichtenvorschau';
    if(it.kind==='calendar')return 'Terminbeschreibung';
    if(['task','follow','frist'].includes(it.kind))return 'Aufgabenbeschreibung';
    if(it.kind==='planning')return 'Planungsinhalt';
    if(['finance','debt','cash','asset','invoice'].includes(it.kind))return 'Erläuterung';
    if(it.kind==='health')return 'Medizinische Angaben';
    if(['document','send','inbox'].includes(it.kind))return 'Dokumentinformation';
    return 'Beschreibung';
  }
  function factsHtml(it){
    const facts=factsForItem(it);
    if(!facts.length)return '';
    return `<dl class="cov-facts">${facts.map(([label,value])=>`<div class="cov-fact"><dt>${e(label)}</dt><dd>${e(value)}</dd></div>`).join('')}</dl>`;
  }
  function assetsHtml(it){
    const assets=arr(it.assets);
    if(!assets.length)return '';
    return `<section class="cov-assets-section"><div class="cov-assets-head"><strong>Anlagen und Medien</strong><span>${assets.length} ${assets.length===1?'Element':'Elemente'}</span></div><div class="cov-assets-grid ${assets.length===1?'single':'multiple'}">${assets.map((asset,index)=>assetHtml(it,asset,index)).join('')}</div></section>`;
  }
  function expandedBodyHtml(it){
    const summary=it.body?`<section class="cov-summary-band"><span class="cov-summary-label">${e(summaryLabelForItem(it))}</span><div class="cov-summary-text">${e(it.body)}</div></section>`:'';
    const facts=factsHtml(it);
    const assets=assetsHtml(it);
    const fallback=(!summary&&!facts&&!assets)?`<section class="cov-summary-band"><span class="cov-summary-label">${e(kindLabel(it.kind))}</span><div class="cov-summary-text">Keine weiteren Details hinterlegt.</div></section>`:'';
    return `<div class="cov-expanded">${summary}${facts}${assets}${fallback}</div>`;
  }
  /* V1.59.3 - zwei Aktionen je Vorgangszeile (Nutzerentscheidung 2026-07-27).
     Der Historieneintrag traegt seit V1.57.68 einen unveraenderlichen Dokument-Schnappschuss
     (entry.documentJsonSnapshot.document = {fields,meta}). Das ist die versendete Fassung.
     Sie hat dieselbe Form wie archive.data, laesst sich also ueber den vorhandenen
     phase3ComponentBytes({type:'archive',reportId,data})-Pfad als PDF erzeugen - ein neuer
     Mechanismus ist nicht noetig. Eintraege aus der Zeit vor V1.57.68 haben keinen
     Schnappschuss; dort ist der Knopf abgeschaltet und sagt warum, statt ins Leere zu laufen. */
  function vorgangActionsHtml(it){
    const x=it.raw||{};
    const reportId=text(x.reportId);
    const hatFassung=!!(x.documentJsonSnapshot&&x.documentJsonSnapshot.document);
    const ansehen=hatFassung
      ?`<button class="cov-icon-btn" type="button" title="Versendete Fassung ansehen (unveränderlich)" onclick="event.stopPropagation();window.__caseOverview.viewSentVersion('${a(it.id)}')">${icon('eye')}</button>`
      :`<button class="cov-icon-btn" type="button" disabled aria-disabled="true" title="Keine versendete Fassung gespeichert – dieser Eintrag stammt aus der Zeit vor der Schnappschuss-Sicherung. Nur der Arbeitsstand ist vorhanden." onclick="event.stopPropagation()">${icon('eye')}</button>`;
    const bearbeiten=reportId
      ?`<button class="cov-icon-btn" type="button" title="Arbeitsstand bearbeiten" onclick="event.stopPropagation();window.__caseOverview.editWorkingCopy('${a(it.id)}')">${icon('edit')}</button>`
      :'';
    return ansehen+bearbeiten;
  }
  async function viewSentVersion(id){
    const item=itemById(id);if(!item)return;
    const entry=item.raw||{};
    const fassung=entry.documentJsonSnapshot&&entry.documentJsonSnapshot.document;
    if(!fassung)return toastSafe('Für diesen Vorgang wurde keine versendete Fassung gespeichert.');
    const ctx=contextForItem(item);
    if(ctx&&String(currentCaseId())!==String(ctx.id)&&!(await activateCaseContext(ctx)))return;
    const reportId=text(entry.reportId);
    const label=text(entry.documentTitle)||reportTitle(reportId);
    try{
      const bytesFn=window.phase3ComponentBytes;
      if(typeof bytesFn!=='function')throw new Error('phase3ComponentBytes fehlt');
      let cfg={};
      try{if(typeof window.phase3Config==='function')cfg=window.phase3Config(reportId)||{}}catch(_e){cfg={}}
      const bytes=await bytesFn({id:`vorgang:${text(entry.id)}`,type:'archive',reportId,data:fassung,label,enabled:true},cfg);
      if(!bytes)throw new Error('keine PDF-Bytes');
      const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));
      const fenster=window.open(url,'_blank','noopener');
      if(!fenster)window.location.href=url;
      setTimeout(()=>URL.revokeObjectURL(url),120000);
    }catch(error){console.error(error);toastSafe('Die versendete Fassung konnte nicht als PDF erzeugt werden.')}
  }
  async function editWorkingCopy(id){
    const item=itemById(id);if(!item)return;
    const entry=item.raw||{};
    const reportId=text(entry.reportId);
    if(!reportId)return toastSafe('Zu diesem Vorgang ist kein Dokument hinterlegt.');
    const ctx=contextForItem(item);
    if(ctx&&String(currentCaseId())!==String(ctx.id)&&!(await activateCaseContext(ctx)))return;
    /* Kein Sperren: nur ein nicht blockierender Hinweis, damit niemand glaubt, er aendere
       die bereits hinausgegangene Fassung. Die bleibt als Schnappschuss am Vorgang erhalten. */
    if(text(entry.sentAt)||['sent','printed'].includes(text(entry.status)))
      toastSafe(`Dieses Dokument wurde am ${deDate(entry.sentAt||entry.createdAt)} versendet. Änderungen betreffen nur den Arbeitsstand; die versendete Fassung bleibt unverändert im Vorgang erhalten.`);
    try{
      const fn=window.openReport||(typeof openReport==='function'?openReport:null);
      if(typeof fn!=='function')throw new Error();
      if(typeof enterWorkspace==='function')enterWorkspace();
      if(typeof closeModal==='function')closeModal();
      fn(reportId);
    }catch(_e){toastSafe('Das Dokument konnte nicht geöffnet werden.')}
  }
  function entryHtml(it,idx){
    const open=S.openIds.has(it.id);
    const tagHtml=it.tags.filter(Boolean).slice(0,6).map(t=>`<span class="cov-tag ${/erledigt|zugestellt|genehmigt|Anlagen/i.test(t)?'green':(/fällig|offen|frist/i.test(t)?'yellow':'')}">${e(t)}</span>`).join('');
    const todoId=it.raw&&text(it.raw.id||it.raw.todoId);
    const followState=it.kind==='follow'
      ?(it.status==='done'
        ?'<span class="cov-prio cov-follow-inline-status contact">erledigt</span>'
        :`<span class="cov-prio cov-follow-inline-status ${it.date<todayIso()?'high':''}">${it.date<todayIso()?'überfällig':'Wiedervorlage'}</span>`)
      :'';
    const followActions=it.kind==='follow'&&todoId
      ?`<button class="cov-icon-btn cov-followup-complete" type="button" title="${it.status==='done'?'Wieder öffnen':'Als erledigt markieren'}" aria-label="${it.status==='done'?'Wiedervorlage wieder öffnen':'Wiedervorlage als erledigt markieren'}" onclick="event.stopPropagation();window.__caseOverview.setFollowupDone('${a(todoId)}',${it.status==='done'?'false':'true'})">${icon('check-square')}</button><button class="cov-icon-btn cov-followup-delete" type="button" title="Wiedervorlage löschen" aria-label="Wiedervorlage löschen" onclick="event.stopPropagation();window.__caseOverview.removeFollowup('${a(todoId)}')">${icon('trash')}</button>`
      :`<button class="cov-icon-btn" type="button" title="Zur Wiedervorlage" onclick="window.__caseOverview.addFollowUp('${a(it.id)}')">${icon('bell')}</button>`;
    return `<article class="cov-entry cov-entry-${a(it.kind)} ${open?'is-open':''}" data-cov-id="${a(it.id)}" data-cov-kind="${a(it.kind)}"><div class="cov-entry-head" onclick="window.__caseOverview.toggleItemFromHead(event,'${a(it.id)}')"><button class="cov-toggle" type="button" onclick="window.__caseOverview.toggleItem('${a(it.id)}')">${open?'▾':'▸'}</button>${kindIcon(it.kind)}<div class="cov-entry-meta"><span class="cov-date">${deDate(it.date)}</span>${followState}${allCasesSelected()?`<span class="cov-case-pill" title="${a(it.caseLabel||'Ohne Fallzuordnung')}">${e(it.caseLabel||'Ohne Fallzuordnung')}</span>`:''}</div><div class="cov-entry-title">${e(it.title)}</div><div class="cov-actions">${it.kind==='send'?vorgangActionsHtml(it):`${it.action?`<button class="cov-icon-btn" type="button" title="Öffnen/Bearbeiten" onclick="window.__caseOverview.openSource('${a(it.id)}')">${icon('edit')}</button>`:''}${followActions}`}</div></div><div class="cov-entry-body"><div class="cov-tags">${tagHtml}</div>${expandedBodyHtml(it)}</div></article>`;
  }
  function render(options){
    if(followMobileActive()&&S.mobileTab==='followups')return followMobileRender();
    options=options||{};
    const token=++S.renderToken;
    const items=filteredItems();S.lastItems=items;
    const fups=followUps(allItems());
    const body=document.getElementById('modalBody');if(!body)return;
    const listSelector=document.documentElement.classList.contains('mobile-online-active')?'.cov-main':'.cov-list';
    const oldList=body.querySelector(listSelector);
    const oldFollowList=body.querySelector('.cov-follow-list');
    const listScroll=oldList?oldList.scrollTop:0;
    const followScroll=oldFollowList?oldFollowList.scrollTop:0;
    document.getElementById('modalTitle').textContent='';
    const mirrorHidden=S.hideMirrors?allItems().filter(it=>it.mirror).length:0;
    body.innerHTML=`<div class="cov-shell" data-mobile-tab="${a(S.mobileTab)}">${headHtml(items.length)}${mobileTabsHtml(fups.length)}<div class="cov-grid">${leftHtml(fups)}<main id="cov-list-panel" class="cov-main" role="tabpanel">${filterHtml(items.length)}<div class="cov-list-tools"><div class="cov-list-primary-tools"><div><a onclick="window.__caseOverview.expandAll()">Alle aufklappen</a> · <a onclick="window.__caseOverview.collapseAll()">Alle zuklappen</a></div><button class="cov-btn cov-mobile-list-pdf" type="button" onclick="window.__caseOverview.exportOverview()"><span class="cov-icon-small">${icon('file-text')}</span>PDF</button></div><span>${S.loading?'<span class="cov-loading">Moduldaten werden geladen</span>':`Aktive Filter: ${e(activeTypeSummary())} · Planung ${S.hidePlanning?'ausgeblendet':'sichtbar'} · Auto-Doku ${S.hideMirrors?('ausgeblendet'+(mirrorHidden?' ('+mirrorHidden+')':'')):'sichtbar'}`}</span></div><div class="cov-list">${S.contactMonitorError?`<p class="cov-empty" role="alert">${e(S.contactMonitorError)} Die Übersicht ist unvollständig. Bitte aktualisieren.</p>`:''}${items.length?items.map(entryHtml).join(''):'<div class="cov-empty">Keine passenden Vorgänge gefunden.</div>'}</div></main>${rightHtml()}</div><div class="cov-footer"><span><span class="cov-live-dot"></span>${allCasesSelected()?'Gesamtansicht aller geladenen Fälle':'Live-Ansicht: '+e(viewCaseName())} · automatische Einträge sind gekennzeichnet</span><div class="cov-footer-actions"><button class="cov-btn" type="button" onclick="window.__caseOverview.resetFilters()">${icon('filter')} Filter zurücksetzen</button><button class="cov-btn" type="button" onclick="closeModal()">Schließen</button></div></div></div>`;
    document.getElementById('modal').classList.remove('hidden');
    requestAnimationFrame(()=>{
      if(token!==S.renderToken)return;
      const list=body.querySelector(listSelector);
      const followList=body.querySelector('.cov-follow-list');
      if(list)list.scrollTop=options.resetListScroll?0:listScroll;
      if(followList)followList.scrollTop=followScroll;
      if(options.focusSearch){
        const input=document.getElementById('covSearch');if(!input)return;
        input.focus();const end=input.value.length;try{input.setSelectionRange(end,end)}catch(_e){}
      }
    });
  }
  async function openCaseOverview(skipPrefsLoad,initialMobileTab){
    if(!skipPrefsLoad)await loadFilterPrefs();
    if(document.documentElement.classList.contains('mobile-online-active')){
      S.filtersOpen=false;
      S.mobileTab=['list','followups','quick'].includes(initialMobileTab)?initialMobileTab:'list';
    }
    try{if(window.__appMode!=='online'&&typeof window.updateActiveCaseSnapshot==='function')window.updateActiveCaseSnapshot()}catch(_e){}
    normalizeCaseSelection();S.openIds.clear();render({resetListScroll:true});refreshExternal();
  }
  async function openFollowups(){
    if(window.__followupWorkspace)return window.__followupWorkspace.open();
    if(followMobileActive()&&followMobile.guard?.active())return;
    followMobile.selected=null;
    await loadFilterPrefs();
    S.caseId=ALL_CASES;
    S.query='';
    S.types=new Set(['follow']);
    S.status='open';
    S.year='all';
    S.openIds.clear();
    scheduleFilterPrefsSave();
    return openCaseOverview(true,'followups');
  }
  function activeActionContext(){
    const contexts=caseContexts(),activeId=String(currentCaseId());
    return contexts.find(ctx=>String(ctx.id)===activeId)||contexts[0]||null;
  }
  /* Externer Öffner für die Statusleiste: openQuick allein kann nur in einer bereits
     gerenderten .cov-shell zeichnen. Deshalb die Fallübersicht bei Bedarf zuerst vorbereiten
     und unabhängig von einem dort eventuell gespeicherten „Alle Fälle“-Filter den aktiven Fall
     als vorausgewählten Zielkontext übergeben. Der Dialog selbst erlaubt weiterhin den Wechsel. */
  async function openFollowupQuick(override){
    if(window.__followupWorkspace)return window.__followupWorkspace.create(override);
    const ctx=override||activeActionContext();
    if(!ctx){toastSafe('Für die Wiedervorlage ist derzeit kein Fall verfügbar.');return}
    if(!document.querySelector('#modalBody .cov-shell')){
      S.caseId=ctx.id;
      await openCaseOverview();
    }
    return openQuick('followup',ctx);
  }
  function selectedActionContext(override){
    const ctx=override||selectedSingleContext();
    if(ctx)return ctx;
    toastSafe('Bitte zuerst einen einzelnen Fall auswählen.');
    return null;
  }
  async function activateCaseContext(ctx){
    if(!ctx||ctx.id==='unassigned')return false;
    if(String(currentCaseId())===String(ctx.id))return true;
    try{
      if(window.__appMode==='online'){
        if(!window.__onlineCaseSync||typeof window.__onlineCaseSync.open!=='function')throw new Error();
        await window.__onlineCaseSync.open(ctx.id,ctx.label||'');
      }else{
        if(typeof window.switchToCase!=='function'||window.switchToCase(ctx.id)===false)throw new Error();
      }
      return String(currentCaseId())===String(ctx.id)||window.__appMode!=='online';
    }catch(error){
      console.error(error);
      toastSafe(`Fall „${ctx.label||'Unbekannt'}“ konnte nicht geöffnet werden.`);
      return false;
    }
  }
  async function ensureSelectedActive(override){
    const ctx=selectedActionContext(override);
    if(!ctx)return null;
    return await activateCaseContext(ctx)?ctx:null;
  }
  function contextForItem(item){
    if(!item||!item.caseId||item.caseId==='unassigned')return null;
    return caseContexts().find(ctx=>String(ctx.id)===String(item.caseId))||null;
  }
  async function openSource(id){
    const item=[...arr(S.workspaceSources),...S.lastItems,...allItems()].find(entry=>entry.id===id);
    if(!item||!item.action)return;
    const ctx=contextForItem(item);
    if(ctx&&String(currentCaseId())!==String(ctx.id)&&!(await activateCaseContext(ctx)))return;
    try{(new Function(item.action))()}catch(error){console.error(error);toastSafe('Der Vorgang konnte nicht geöffnet werden.')}
  }
  function itemById(id){return [...S.lastItems,...allItems()].find(entry=>entry.id===id)}
  function openAsset(id,index){
    const item=itemById(id),asset=item&&arr(item.assets)[Number(index)];
    if(!asset)return;
    const url=asset.url||asset.downloadUrl;
    if(!url)return toastSafe('Für diese Anlage ist keine Vorschau verfügbar.');
    if(asset.kind==='image'&&typeof window.dokuOpenPhotoZoomV166==='function')return window.dokuOpenPhotoZoomV166(url,asset.name);
    if(['audio','video'].includes(asset.kind)&&typeof window.dokuOpenMediaPlayerV167==='function')return window.dokuOpenMediaPlayerV167(url,asset.name,asset.kind);
    const opened=window.open(url,'_blank','noopener');
    if(!opened)window.location.href=url;
  }
  async function openExplorerDocument(caseId,fileId){
    try{
      if(typeof window.__dokOpenCaseFile==='function')return await window.__dokOpenCaseFile(caseId,fileId);
      const item=allItems().find(entry=>entry.raw&&String(entry.raw.id)===String(fileId));
      const asset=item&&item.assets&&item.assets[0];
      if(asset&&asset.url)return window.open(asset.url,'_blank','noopener');
      throw new Error();
    }catch(_e){toastSafe('Das Dokument konnte nicht in der Leseansicht geöffnet werden.')}
  }
  async function newDoku(override){
    const ctx=await ensureSelectedActive(override);if(!ctx)return;
    try{
      if(typeof window.openDokuEntryForm!=='function')throw new Error();
      window.openDokuEntryForm(ctx.id,-1);
    }catch(_e){toastSafe('Falldokumentation nicht verfügbar.')}
  }
  function recorderClock(){
    if(!R.startedAt)return '00:00';
    const seconds=Math.max(0,Math.floor((Date.now()-R.startedAt)/1000));
    return `${String(Math.floor(seconds/60)).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}`;
  }
  function recorderRelease(keepFile){
    if(R.timer){clearInterval(R.timer);R.timer=null}
    if(R.media&&R.media.state==='recording'){
      try{R.media.onstop=null;R.media.stop()}catch(_e){}
    }
    if(R.stream){try{R.stream.getTracks().forEach(track=>track.stop())}catch(_e){}}
    R.stream=null;R.media=null;R.chunks=[];R.startedAt=0;R.busy=false;
    if(!keepFile){
      if(R.url){try{URL.revokeObjectURL(R.url)}catch(_e){}}
      R.url='';R.file=null;
    }
  }
  /* Statusteil und Knopfreihe getrennt: im Schnellaktions-Dialog gehören die Knöpfe in dessen
     Fußzeile, damit das Sprachmemo genauso aussieht wie Notiz, Anlage und Transkription. */
  function recorderPanelHtml(){
    const live=!!(R.media&&R.media.state==='recording');
    const status=`<div class="cov-recorder-status"><span class="cov-recorder-dot ${live?'is-live':''}"></span><span id="covRecorderLabel">${live?'Aufnahme läuft':(R.file?'Aufnahme bereit':'Bereit zur Aufnahme')}</span><span id="covRecorderTime" class="cov-recorder-time">${live?recorderClock():'00:00'}</span></div>${R.url?`<audio class="cov-recorder-preview" src="${a(R.url)}" controls preload="metadata"></audio>`:''}<p class="cov-recorder-hint">Die Aufnahme bleibt bis zum Speichern im Browser und wird anschließend als Audioanlage an einen neuen Dokumentationseintrag übergeben.</p>`;
    const actions=`${live?`<button class="cov-btn danger" type="button" onclick="window.__caseOverview.recorderStop()">Aufnahme stoppen</button>`:`<button class="cov-btn" type="button" onclick="window.__caseOverview.recorderStart()">${icon('mic')} ${R.file?'Neu aufnehmen':'Aufnahme starten'}</button>`}${R.file?`<button class="cov-btn primary" type="button" onclick="window.__caseOverview.recorderAttach()">${icon('plus')} In Dokumentation übernehmen</button>`:''}`;
    return {status,actions};
  }
  function renderRecorder(){
    const {status,actions}=recorderPanelHtml();
    /* Der Schnellaktions-Knopf „Aufnahme" ruft openRecorder() DIREKT (memo:openRecorder) und
       durchläuft openQuick() nie - es gibt also gar keinen Dialog, in den man zeichnen könnte.
       Deshalb hier nachbauen, statt ins alte Vollbild-Modal zu fallen. Der Guard sitzt bewusst
       in renderRecorder: so greift er für JEDEN Aufrufweg (Knopf, recorderStart, onstop, catch). */
    let overlay=document.getElementById('covActionOverlay');
    if(!overlay&&document.querySelector('#modalBody .cov-shell')){
      openQuick('memo',Q.context||undefined);
      overlay=document.getElementById('covActionOverlay');
    }
    const oBody=overlay&&overlay.querySelector('.cov-action-body');
    const oFoot=overlay&&overlay.querySelector('.cov-action-foot');
    if(oBody&&oFoot){
      oBody.innerHTML=`<div class="cov-recorder-panel">${status}</div>`;
      oFoot.innerHTML=`<button class="cov-btn" type="button" onclick="window.__caseOverview.recorderCancel()">Zurück</button>${actions}`;
      return;
    }
    /* Rückfall: eigenständiges Modal (z. B. wenn der Dialog zwischenzeitlich geschlossen wurde). */
    const body=document.getElementById('modalBody');if(!body)return;
    document.getElementById('modalTitle').textContent='';
    body.innerHTML=`<div class="cov-recorder-shell"><div class="cov-recorder-card"><h3>Sprachmemo</h3>${status}<div class="cov-recorder-actions"><button class="cov-btn" type="button" onclick="window.__caseOverview.recorderCancel()">Zurück</button>${actions}</div></div></div>`;
    document.getElementById('modal').classList.remove('hidden');
  }
  async function openRecorder(){
    const ctx=await ensureSelectedActive();if(!ctx)return;
    recorderRelease(false);renderRecorder();
  }
  async function recorderStart(){
    if(R.busy)return;
    R.busy=true;
    try{
      if(!navigator.mediaDevices||typeof navigator.mediaDevices.getUserMedia!=='function'||typeof MediaRecorder==='undefined')throw new Error('Audioaufnahme wird von diesem Browser nicht unterstützt.');
      recorderRelease(false);R.busy=true;
      const stream=await navigator.mediaDevices.getUserMedia({audio:true});
      const candidates=['audio/mp4','audio/webm;codecs=opus','audio/webm','audio/ogg;codecs=opus'];
      const mime=candidates.find(type=>MediaRecorder.isTypeSupported&&MediaRecorder.isTypeSupported(type))||'';
      R.stream=stream;R.chunks=[];R.media=new MediaRecorder(stream,mime?{mimeType:mime}:undefined);R.startedAt=Date.now();
      R.media.ondataavailable=event=>{if(event.data&&event.data.size)R.chunks.push(event.data)};
      R.media.onerror=()=>toastSafe('Die Sprachmemo-Aufnahme wurde unterbrochen.');
      R.media.onstop=()=>{
        const actualMime=R.media&&R.media.mimeType||mime||'audio/webm';
        const blob=new Blob(R.chunks,{type:actualMime});
        const extension=/mp4|m4a/i.test(actualMime)?'m4a':(/ogg/i.test(actualMime)?'ogg':'webm');
        R.file=new File([blob],`Sprachmemo.${extension}`,{type:actualMime,lastModified:Date.now()});
        if(R.url)URL.revokeObjectURL(R.url);R.url=URL.createObjectURL(blob);
        if(R.stream)R.stream.getTracks().forEach(track=>track.stop());
        R.stream=null;R.media=null;R.chunks=[];R.startedAt=0;R.busy=false;
        if(R.timer){clearInterval(R.timer);R.timer=null}
        renderRecorder();
      };
      R.media.start(500);R.busy=false;renderRecorder();
      R.timer=setInterval(()=>{const el=document.getElementById('covRecorderTime');if(el)el.textContent=recorderClock()},500);
    }catch(error){recorderRelease(false);renderRecorder();toastSafe(error.message||'Mikrofon konnte nicht geöffnet werden.')}
  }
  function recorderStop(){if(R.media&&R.media.state==='recording'){R.busy=true;R.media.stop()}}
  function recorderCancel(){
    recorderRelease(false);
    if(document.getElementById('covActionOverlay')){openQuick('memo');return}
    openCaseOverview();
  }
  async function recorderAttach(){
    const file=R.file;if(!file)return;
    recorderRelease(true);
    try{
      const ctx=await ensureSelectedActive();if(!ctx){recorderRelease(false);return}
      if(typeof window.openDokuEntryForm!=='function'||typeof window.dokuAddPhotoFilesV166!=='function')throw new Error('Falldokumentation ist nicht verfügbar.');
      closeQuick();
      window.openDokuEntryForm(ctx.id,-1);await wait(60);
      const set=(id,value)=>{const el=document.getElementById(id);if(el)el.value=value};
      set('dokuDate',todayIso());set('dokuActorGroup','Büroorganisation / interne Bearbeitung');set('dokuActor','Betreuungsbüro');
      set('dokuType','Kommunikation & Kontakt');set('dokuDetail','Sprachmemo aufgenommen');set('dokuContactType','Aktenvermerk / intern');
      set('dokuFreeDetail','Sprachmemo zum Fall aufgenommen.');
      await window.dokuAddPhotoFilesV166({files:[file],value:''});
      recorderRelease(false);
      toastSafe('Sprachmemo angehängt. Bitte den Dokumentationseintrag prüfen und speichern.');
    }catch(error){recorderRelease(false);toastSafe(error.message||'Sprachmemo konnte nicht übernommen werden.')}
  }
  function closeQuick(force=false){
    if(!force&&followMobileActive()&&followMobile.guard?.active())return followMobile.guard.leave(()=>closeQuick(true));
    followMobile.guard?.release();followMobile.guard=null;
    const overlay=document.getElementById('covActionOverlay');
    if(overlay)overlay.remove();
    Q.context=null;Q.source=null;Q.sources=[];COVQ_STATE.savePending=null;
  }
  function quickChoice(kind,title,detail,action){
    return `<button class="cov-action-choice" type="button" onclick="window.__caseOverview.quickRun('${a(action)}')">${kindIcon(kind)}<span><strong>${e(title)}</strong><small>${e(detail)}</small></span><span class="cov-icon-small">${icon('play')}</span></button>`;
  }
  /* Eine Wiedervorlage ist kein losgelöster Kalendereintrag, sondern der erneute Blick auf
     einen vorhandenen Vorgang. Deshalb wird hier bewusst nicht nur ein Freitext gespeichert:
     Der Nutzer muss ein konkretes Element des gewählten Falls auswählen. Die Kandidaten werden
     beim Öffnen einmal eingefroren, damit auch ältere Einträge ohne stabile Datenbank-ID während
     der Auswahl dieselbe interne ID behalten. Wiedervorlagen selbst werden nicht erneut als Quelle
     angeboten – so entstehen keine schwer nachvollziehbaren Wiedervorlagen-Ketten. */
  function followupSourceCandidates(ctx){
    const context=ctx&&ctx.id?ctx:null;
    if(!context)return [];
    const seen=new Set();
    return allItemsForContexts([context]).filter(item=>{
      if(!item||!text(item.id)||item.kind==='follow'||item.filterType==='follow')return false;
      const key=text(item.id);
      if(seen.has(key))return false;
      seen.add(key);
      return true;
    }).sort((left,right)=>text(right.date).localeCompare(text(left.date)));
  }
  function followupSourceSelectedHTML(){
    const item=Q.source;
    if(!item)return `<div class="cov-followup-source-selected is-empty"><span class="cov-icon-small">${icon('log-in')}</span><span><strong>Noch kein Element ausgewählt</strong><small>Die Wiedervorlage kann erst gespeichert werden, wenn ein Ursprung gewählt wurde.</small></span></div>`;
    return `<div class="cov-followup-source-selected">${kindIcon(item.kind)}<span><strong>${e(item.title)}</strong><small>${e(kindLabel(item.kind))} · ${e(deDate(item.date))}${item.body?' · '+e(item.body):''}</small></span></div>`;
  }
  function followupSourceRowsHTML(query){
    const needle=text(query).toLowerCase();
    const rows=Q.sources.filter(item=>{
      if(!needle)return true;
      return [kindLabel(item.kind),item.title,item.body,item.date,...arr(item.tags)].join(' ').toLowerCase().includes(needle);
    }).slice(0,60);
    if(!rows.length)return `<div class="cov-followup-source-empty">${needle?'Kein passendes Element gefunden.':'Für diesen Fall sind noch keine verknüpfbaren Elemente vorhanden.'}</div>`;
    return rows.map(item=>{
      const active=Q.source&&String(Q.source.id)===String(item.id);
      return `<button type="button" class="cov-followup-source-option${active?' active':''}" role="option" aria-selected="${active?'true':'false'}" onclick="window.__caseOverview.selectFollowupSource('${a(item.id)}')">${kindIcon(item.kind)}<span><strong>${e(item.title)}</strong><small>${e(kindLabel(item.kind))}${item.body?' · '+e(item.body):''}</small></span><time datetime="${a(item.date)}">${e(deDate(item.date))}</time></button>`;
    }).join('');
  }
  function followupSourcePickerHTML(){
    return `<div class="cov-field full cov-followup-source-picker"><label class="cov-followup-source-label"><span>Verknüpftes Element</span><span class="cov-required-pill">Pflichtfeld</span></label><div id="covActionFollowSourceSelected">${followupSourceSelectedHTML()}</div><input id="covActionFollowSourceSearch" class="cov-followup-source-search" type="search" autocomplete="off" placeholder="Element suchen: Dokument, Termin, Aufgabe, Notiz …" oninput="window.__caseOverview.filterFollowupSources(this.value)"><div id="covActionFollowSourceResults" class="cov-followup-source-results" role="listbox" aria-label="Element für die Wiedervorlage auswählen">${followupSourceRowsHTML('')}</div></div>`;
  }
  function filterFollowupSources(query){
    const host=document.getElementById('covActionFollowSourceResults');
    if(host)host.innerHTML=followupSourceRowsHTML(query);
  }
  function selectFollowupSource(id){
    const item=Q.sources.find(row=>String(row&&row.id)===String(id));
    if(!item)return;
    Q.source=item;
    const selected=document.getElementById('covActionFollowSourceSelected');
    if(selected)selected.innerHTML=followupSourceSelectedHTML();
    const title=document.getElementById('covActionFollowTitle');
    if(title&&!text(title.value))title.value=item.title||'';
    filterFollowupSources(quickValue('covActionFollowSourceSearch'));
  }
  function quickPopupHtml(type){
    const current=e((Q.context&&Q.context.label)||viewCaseName());
    const meta={
      note:['Schnellnotiz','note','Kurze Aktennotiz für '+current],
      followup:['Wiedervorlage','follow','Direkte Wiedervorlage für '+current],
      memo:['Aufnahme','memo','Neue Audioaufnahme für '+current],
      attachment:['Anlage','document','Fotos, Medien und Dokumente'],
      planning:['Planung','planning','Wunsch, Ziel, Bedarf, Maßnahme, Entscheidung oder Prüfung'],
      transcript:['Transkription','memo','Audio- und Videoinhalte für '+current],
      calendar:['Termin','calendar','Neuer Kalendereintrag für '+current],
      task:['Aufgabe','task','Neue Aufgabe für '+current],
      health:['Gesundheit','health','Gesundheitsdaten gezielt ergänzen'],
      deadline:['Frist','frist','Frist mit Erinnerung vor Fristablauf anlegen'],
      approval:['Genehmigung','approval','Antrag oder gerichtliche Entscheidung erfassen'],
      cash:['Handkasse','cash','Ein- und Auszahlungen des Falls'],
      asset:['Vermögensaufstellung','asset','Vermögensposition oder Schuld erfassen'],
      transfer:['Überweisung','finance','Zahlung für den ausgewählten Fall vorbereiten'],
      banking:['Banking','finance','Konten und Umsätze des ausgewählten Falls'],
      remuneration:['Vergütung und Rechnung','finance','Vergütungsantrag, Fristen und Ausgangsrechnungen'],
      communication:['E-Mail und Post','mail','Nachricht verfassen oder Posteingang öffnen'],
      contact:['Kontakt','contactmonitor','Adressbuch und Kontaktmonitor'],
      document:['Dokument','document','Dokument erstellen oder Dateiablage öffnen'],
      casecycle:['Fallbeginn und Fallabschluss','intake','Fallaufnahme oder Abschlussprozess starten'],
      livelihood:['Lebensunterhalt','finance','Einnahmen und Ausgaben ergänzen'],
      debt:['Schuldenregulierung','debt','Forderungen und Zahlungen bearbeiten'],
      mileage:['Fahrt','mileage','Fallbezogene Fahrt erfassen oder Fahrtenbuch öffnen'],
      reports:['Bericht oder Formular','document','Passendes Falldokument direkt öffnen'],
      documentation:['Dokumentation','doku','Verlaufseintrag der Falldokumentation erfassen'],
      caseSummary:['Betreuungsübersicht','list','Meldeangaben des Falls für den Meldezeitraum']
    }[type]||['Schnellaktion','note',current];
    let body='',foot=`<button class="cov-btn" type="button" onclick="window.__caseOverview.closeQuick()">Abbrechen</button>`;
    if(type==='note'){
      body=`<div class="cov-action-form"><div class="cov-field full"><label>Notiz</label><textarea id="covActionNote" placeholder="Kurze Notiz zum ausgewählten Fall ..."></textarea></div></div>`;
      foot+=`<button class="cov-btn primary" type="button" onclick="window.__caseOverview.saveActionNote()">${icon('file')} Speichern</button>`;
    }else if(type==='followup'){
      const due=new Date();due.setDate(due.getDate()+7);
      body=`<div class="cov-action-form">${quickCaseFieldHTML(false)}${followupSourcePickerHTML()}<div class="cov-field full"><label>Wiedervorlage</label><input id="covActionFollowTitle" placeholder="Was soll erneut geprüft oder nachgefasst werden?"></div><div class="cov-field"><label>Am</label><input id="covActionFollowDue" type="date" value="${due.toISOString().slice(0,10)}"></div><div class="cov-field"><label>Priorität</label><select id="covActionFollowPriority"><option value="normal">Normal</option><option value="high">Hoch</option><option value="low">Niedrig</option></select></div><div class="cov-field full"><label>Notiz</label><textarea id="covActionFollowNote" placeholder="Erwarteter Rücklauf, Ansprechpartner oder nächster Schritt"></textarea></div></div>`;
      foot+=`<button class="cov-btn primary" type="button" onclick="window.__caseOverview.saveActionFollowup()">${icon('bell')} Wiedervorlage anlegen</button>`;
    }else if(type==='memo'){
      body=`<div class="cov-action-grid">${quickChoice('memo','Audioaufnahme starten','Mikrofon öffnen und Aufnahme an die Falldokumentation anhängen','recordMemo')}</div>`;
    }else if(type==='attachment'){
      body=covqBodyHTML('attachment');foot+=covqFootHTML('attachment');
    }else if(type==='planning'){
      body=`<div class="cov-action-grid">${quickChoice('planning','Wunsch erfassen','Geäußerten oder ermittelten Wunsch dokumentieren','planning:wish')}${quickChoice('planning','Ziel erfassen','Konkretes Betreuungsziel anlegen','planning:goal')}${quickChoice('planning','Bedarf erfassen','Unterstützungs- oder Handlungsbedarf festhalten','planning:need')}${quickChoice('planning','Maßnahme erfassen','Ergriffene oder geplante Maßnahme dokumentieren','planning:measure')}${quickChoice('planning','Entscheidung erfassen','Entscheidungsprozess nachvollziehbar dokumentieren','planning:decision')}${quickChoice('planning','Prüfung erfassen','Erforderliche Prüfung oder Neubewertung anlegen','planning:review')}</div>`;
      foot+=`<button class="cov-btn" type="button" onclick="window.__caseOverview.openPlanningModule()">${icon('target')} Im Modul öffnen</button>`;
    }else if(type==='transcript'){
      body=`<div class="cov-action-form">
        ${quickCaseFieldHTML(false)}
        <div class="cov-field full"><label>Audio- oder Videodatei</label><div class="cov-transcript-picker"><div id="covTranscriptFileState" class="cov-transcript-file">Noch keine Datei ausgewählt.</div><button class="cov-btn" type="button" onclick="document.getElementById('covTranscriptFile').click()">${icon('upload')} Auswählen</button><input id="covTranscriptFile" type="file" hidden accept=".flac,.mp3,.mp4,.mpeg,.mpga,.m4a,.ogg,.wav,.webm,audio/*,video/mp4,video/webm" onchange="window.__caseOverview.selectTranscriptFile(this.files)"></div></div>
        <div class="cov-field"><label>Sprache</label><select id="covTranscriptLanguage"><option value="de" selected>Deutsch</option><option value="">Automatisch erkennen</option><option value="en">Englisch</option><option value="fr">Französisch</option><option value="it">Italienisch</option><option value="es">Spanisch</option><option value="tr">Türkisch</option><option value="ar">Arabisch</option><option value="uk">Ukrainisch</option><option value="ru">Russisch</option></select></div>
        <div class="cov-field"><label>Namen und Fachbegriffe</label><input id="covTranscriptPrompt" maxlength="400" placeholder="optional"></div>
        <div id="covTranscriptStatus" class="cov-transcript-status">Bereit.</div>
      </div>`;
      foot+=`<button id="covTranscriptStart" class="cov-btn primary" type="button" disabled onclick="window.__caseOverview.startTranscript()">${icon('mic')} Transkribieren</button>`;
    }else if(type==='calendar'){
      body=`<div class="cov-action-form">${quickCaseFieldHTML(true)}<div class="cov-field full"><label>Titel</label><input id="covActionCalendarTitle" placeholder="z. B. Termin beim Sozialamt"></div><div class="cov-field"><label>Datum</label><input id="covActionCalendarDate" type="date" value="${todayIso()}"></div><div class="cov-field"><label>Von – bis</label><div class="cov-timepair"><input id="covActionCalendarTime" type="time" value="09:00" onchange="window.__caseOverview.quickCalTimeChanged()"><input id="covActionCalendarEnd" type="time" value="10:00"></div></div><div class="cov-field"><label>Ganztägig</label><label class="cov-followup-check"><input id="covActionCalendarAllDay" type="checkbox" onchange="window.__caseOverview.quickCalAllDayChanged()"><span>ohne feste Uhrzeit</span></label></div><div class="cov-field"><label>Erinnerung</label><select id="covActionCalendarReminder"><option value="">Keine</option><option value="15">15 Minuten vorher</option><option value="60" selected>1 Stunde vorher</option><option value="1440">1 Tag vorher</option></select></div><div class="cov-field full"><label>Ort</label><input id="covActionCalendarLocation" placeholder="Ort oder Online-Termin"></div>${covTargetHTML('covCalTarget','event','Kalender')}<div class="cov-field full"><label>Notiz</label><textarea id="covActionCalendarNote" placeholder="Anlass und benötigte Unterlagen"></textarea></div></div>`;
      foot+=`<button class="cov-btn" type="button" onclick="window.__caseOverview.openActionCalendarFull()">${icon('calendar')} Mehr Optionen</button><button class="cov-btn primary" type="button" onclick="window.__caseOverview.saveActionCalendar()">${icon('calendar')} Termin speichern</button>`;
    }else if(type==='task'){
      body=`<div class="cov-action-form">${quickCaseFieldHTML(true)}<div class="cov-field full"><label>Aufgabe</label><input id="covActionTaskTitle" placeholder="Was ist zu erledigen?"></div><div class="cov-field"><label>Fällig am</label><input id="covActionTaskDue" type="date"></div><div class="cov-field"><label>Priorität</label><select id="covActionTaskPriority"><option value="normal">Normal</option><option value="high">Hoch</option><option value="low">Niedrig</option></select></div>${covTargetHTML('covTaskTarget','task','Aufgabenliste')}<div class="cov-field full"><label>Notiz</label><textarea id="covActionTaskNote" placeholder="Zusätzliche Angaben"></textarea></div></div>`;
      foot+=`<button class="cov-btn" type="button" onclick="window.__caseOverview.openActionTaskFull()">${icon('check-square')} Mehr Optionen</button><button class="cov-btn primary" type="button" onclick="window.__caseOverview.saveActionTask()">${icon('check-square')} Aufgabe anlegen</button>`;
    }else if(type==='health'){
      body=covqBodyHTML('health');foot+=covqFootHTML('health');
    }else if(type==='deadline'){
      /* Kategorien und Routing aus dem Fristenmodul lesen (window.__frCats/__frRouting), damit die
         Schnellaktion nicht auseinanderdriftet; Fallback = die bisherige Kurzliste. */
      const frCats=arr(window.__frCats).length?window.__frCats:[['widerspruch','Widerspruch / Rechtsmittel'],['antrag','Antrag / Klage'],['behoerde','Behörde / Sozialleistung'],['gesundheit','Gesundheit / Pflege'],['genehmigung','Genehmigung'],['wiedervorlage','Wiedervorlage'],['sonstige','Sonstige Frist']];
      const frRouting=arr(window.__frRouting).length?window.__frRouting:[['both','Kalender + Aufgabe'],['calendar','nur Kalender'],['todo','nur Aufgabe'],['none','nur Fristenliste']];
      body=`<div class="cov-action-form">${quickCaseFieldHTML(false)}<div class="cov-field full"><label>Titel der Frist</label><input id="covActionDeadlineTitle" placeholder="z. B. Widerspruch gegen Bescheid"></div><div class="cov-field"><label>Fällig am</label><input id="covActionDeadlineDue" type="date"></div><div class="cov-field"><label>Kategorie</label><select id="covActionDeadlineCategory">${frCats.map(c=>`<option value="${a(c[0])}">${e(c[1])}</option>`).join('')}</select></div><div class="cov-field"><label>Erinnerung vor Fristablauf</label><select id="covActionDeadlineReminder"><option value="0">Am Fristtag</option><option value="3">3 Tage vorher</option><option value="7" selected>7 Tage vorher</option><option value="14">14 Tage vorher</option><option value="30">30 Tage vorher</option></select></div><div class="cov-field"><label>Priorität</label><select id="covActionDeadlinePriority"><option value="normal">Normal</option><option value="high">Hoch</option></select></div><div class="cov-field full"><label>Eintragen in</label><select id="covActionDeadlineRouting" onchange="window.__caseOverview.quickTargetHint()">${frRouting.map(r=>`<option value="${a(r[0])}">${e(r[1])}</option>`).join('')}</select></div><div class="cov-followup-origin" id="covActionDeadlineTarget"></div><div class="cov-field full"><label>Notiz</label><textarea id="covActionDeadlineNote" placeholder="Institution, Aktenzeichen oder Handlung"></textarea></div></div>`;
      foot+=`<button class="cov-btn primary" type="button" onclick="window.__caseOverview.saveActionDeadline()">${icon('hourglass')} Frist vorbereiten</button>`;
    }else if(type==='approval'){
      body=covqBodyHTML('approval');foot+=covqFootHTML('approval');
    }else if(type==='cash'){
      body=covqBodyHTML('cash');foot+=covqFootHTML('cash');
    }else if(type==='asset'){
      body=covqBodyHTML('asset');foot+=covqFootHTML('asset');
    }else if(type==='transfer'){
      body=covqBodyHTML('transfer');foot+=covqFootHTML('transfer');
    }else if(type==='banking'){
      body=covqBodyHTML('banking');foot+=covqFootHTML('banking');
    }else if(type==='remuneration'){
      body=covqBodyHTML('remuneration');foot+=covqFootHTML('remuneration');
    }else if(type==='communication'){
      body=`<div class="cov-action-grid">${quickChoice('mail','E-Mail schreiben','Verfassen-Editor in einem eigenen Browserfenster öffnen','mailCompose')}${quickChoice('inbox','Posteingang öffnen','Tagesbezogenen Posteingang anzeigen','inboxOpen')}</div>`;
    }else if(type==='contact'){
      body=covqBodyHTML('contact');foot+=covqFootHTML('contact');
    }else if(type==='documentation'){
      body=covqBodyHTML('documentation');foot+=covqFootHTML('documentation');
    }else if(type==='caseSummary'){
      body=covqBodyHTML('caseSummary');foot+=covqFootHTML('caseSummary');
    }else if(type==='document'){
      body=covqBodyHTML('document');foot+=covqFootHTML('document');
    }else if(type==='casecycle'){
      body=`<div class="cov-action-grid">${quickChoice('intake','Fallbeginn starten','Fallaufnahme und Übernahme beginnen','caseIntake')}${quickChoice('outtake','Fallabschluss starten','Abschluss- und Übergabeprozess beginnen','caseOuttake')}</div>`;
    }else if(type==='livelihood'){
      body=covqBodyHTML('livelihood');foot+=covqFootHTML('livelihood');
    }else if(type==='debt'){
      body=covqBodyHTML('debt');foot+=covqFootHTML('debt');
    }else if(type==='mileage'){
      body=covqBodyHTML('mileage');foot+=covqFootHTML('mileage');
    }else if(type==='reports'){
      body=`<div class="cov-action-grid">${quickChoice('document','Anfangsbericht','Anfangsbericht des ausgewählten Falls öffnen','report:initial')}${quickChoice('document','Jahresbericht mit Vermögenssorge','Jahresbericht einschließlich Vermögenssorge öffnen','report:annual_assets')}${quickChoice('document','Jahresbericht ohne Vermögenssorge','Jahresbericht ohne Vermögenssorge öffnen','report:annual_noassets')}${quickChoice('document','Schlussbericht','Schlussbericht des ausgewählten Falls öffnen','report:closing')}${quickChoice('document','Freidokument','Freies fallbezogenes Schreiben öffnen','report:free_document')}</div>`;
    }
    return `<div class="cov-action-panel" role="dialog" aria-modal="true" aria-labelledby="covActionTitle"><div class="cov-action-head"><div class="cov-action-title">${kindIcon(meta[1])}<div><h3 id="covActionTitle">${e(meta[0])}</h3><p>${e(meta[2])}</p></div></div><button class="cov-action-close" type="button" title="Schließen" onclick="window.__caseOverview.closeQuick()">×</button></div><div class="cov-action-body">${body}</div><div class="cov-action-foot">${foot}</div></div>`;
  }
  function openQuick(type,override,prefill){
    if(followMobileActive()&&followMobile.guard?.active())return followMobile.guard.leave(()=>openQuick(type,override,prefill));
    const ctx=selectedActionContext(override);if(!ctx)return;
    closeQuick();
    Q.context=ctx;Q.source=prefill&&prefill.source||null;
    if(type==='followup'){
      Q.sources=followupSourceCandidates(ctx);
      if(Q.source&&!Q.sources.some(item=>String(item.id)===String(Q.source.id)))Q.sources.unshift(Q.source);
    }
    if(type==='transcript'){
      TR.file=null;TR.context=ctx;TR.text='';TR.language='de';TR.provider='';TR.busy=false;
    }
    const shell=document.querySelector('#modal:not(.hidden) .cov-shell')
      ||document.querySelector('#startPage[data-mobile-start-view="start"] #mobileStartQuickActions');
    if(!shell)return;
    const overlay=document.createElement('div');
    overlay.id='covActionOverlay';overlay.className='cov-action-overlay';overlay.innerHTML=quickPopupHtml(type);
    if(shell.id==='mobileStartQuickActions')overlay.classList.add('cov-start-action-overlay');
    overlay.addEventListener('click',event=>{if(event.target===overlay)closeQuick()});
    shell.appendChild(overlay);
    /* Speicherziel-Felder brauchen die Kalenderverbindungen. Das Markup wird synchron aus dem
       Cache gebaut; ist er noch leer, wird nachgeladen und das Feld nachgezogen. */
    if(type==='calendar')covTargetHydrate('covCalTarget','event','Kalender');
    if(type==='task')covTargetHydrate('covTaskTarget','task','Aufgabenliste');
    if(type==='deadline')quickTargetHint();
    if(COVQ[type]&&typeof COVQ[type].hydrate==='function')covqHydrate(type);
    if(type==='followup'&&prefill){
      const values={
        covActionFollowTitle:prefill.title,
        covActionFollowDue:prefill.due,
        covActionFollowPriority:prefill.priority,
        covActionFollowNote:prefill.note
      };
      Object.entries(values).forEach(([id,value])=>{
        const field=document.getElementById(id);
        if(field&&value!=null)field.value=value;
      });
    }
    if(type==='followup')followMobileAdopt(overlay);
    requestAnimationFrame(()=>{
      const field=overlay.querySelector('input:not([type="date"]):not([type="time"]),textarea,button');
      if(field)field.focus();
    });
  }
  function quickValue(id){const field=document.getElementById(id);return field?field.value:''}
  /* ==================================================================
     Schnelldialog-Bausteine: Fallauswahl + Speicherziel
     Es ist immer nur EIN Schnelldialog offen (openQuick ruft zuerst closeQuick),
     darum reicht die eine Feld-Id 'covActionCase' fuer alle vier Dialoge.
     ================================================================== */
  function quickCaseFieldHTML(allowEmpty){
    const contexts=normalizeCaseSelection(),activeId=String(currentCaseId()),sel=String((Q.context&&Q.context.id)||'');
    const opts=(allowEmpty?`<option value="" ${sel?'':'selected'}>Kein Fall zugeordnet (büroweit)</option>`:'')+
      contexts.map(ctx=>`<option value="${a(ctx.id)}" ${sel===String(ctx.id)?'selected':''}>${e(ctx.label)}${String(ctx.id)===activeId?window.__casePickerCurrentHint():''}</option>`).join('');
    return `<div class="cov-field full"><label>Fall</label><select id="covActionCase" onchange="window.__caseOverview.quickCaseChanged()">${opts}</select></div>`;
  }
  /* Gewaehlter Fall als vollwertiger Kontext - wird jeder Speicherfunktion als override
     uebergeben, damit auch ein NICHT geoeffneter Fall wirklich das Ziel ist.
     Leere Auswahl liefert bewusst {id:'',label:''} statt null: null wuerde in
     selectedActionContext() still auf den linken Fall-Picker zurueckfallen. */
  function quickCaseCtx(){
    const sel=document.getElementById('covActionCase');
    if(!sel)return Q.context;
    const cid=String(sel.value||'');
    if(!cid)return {id:'',label:'',data:{},ui:{},files:{},archives:[],reports:{},isActive:false};
    return caseContexts().find(ctx=>String(ctx.id)===cid)||Q.context;
  }
  function quickCaseChanged(){
    const ctx=quickCaseCtx(),head=document.querySelector('#covActionOverlay .cov-action-head p');
    if(head)head.textContent=(ctx&&ctx.id)?`Fall: ${ctx.label}`:'Ohne Fallzuordnung (büroweit)';
    if(document.getElementById('covActionFollowSourceResults')){
      Q.context=ctx;Q.source=null;Q.sources=followupSourceCandidates(ctx);
      const selected=document.getElementById('covActionFollowSourceSelected');
      const search=document.getElementById('covActionFollowSourceSearch');
      if(selected)selected.innerHTML=followupSourceSelectedHTML();
      if(search)search.value='';
      filterFollowupSources('');
    }
    quickTargetHint();
    /* Masken, deren Auswahllisten aus dem GEWAEHLTEN Fall stammen (COVQ.debt: Forderungsliste),
       muessen nach einem Fallwechsel neu gebaut werden - sonst zeigten sie die Forderungen des
       vorigen Falls. Alle uebrigen Masken setzen die Marke nicht und bleiben unberuehrt.
       covqRerender haelt die Fallauswahl selbst fest (keep/sel2). */
    const spec=covqSpec(COVQ_STATE.key);
    if(spec&&spec.caseDependent&&document.getElementById('covqStatus'))covqRerender(COVQ_STATE.key,covqValues(COVQ_STATE.key));
  }
  const COV_CONN_LABELS={nextcloud:'Nextcloud',icloud:'Apple iCloud',google:'Google Kalender',microsoft:'Microsoft 365 / Outlook'};
  function covConnList(){try{return arr(typeof window.__calConnList==='function'?window.__calConnList():[])}catch(_e){return []}}
  /* Standardvorgabe wie im grossen Formular: persoenlich (bueroLocal) VOR bueroweit (ui_prefs). */
  function covDefaultTarget(kind){
    if(window.__calLocalSourceEnabled?.(kind)===false)return window.__calDefaultSource?.(kind)||null;
    try{
      const fn=kind==='task'?window.__defaultTaskList:window.__defaultCalendar;
      const v=(typeof fn==='function')?fn():null;
      return (v&&v.calendarRef)?{connectionId:v.connectionId||'',calendarRef:String(v.calendarRef)}:null;
    }catch(_e){return null}
  }
  function covListOptions(connId,kind,selRef){
    const conn=covConnList().find(c=>String(c.id)===String(connId||''));
    const cals=conn?arr(conn.calendars).filter(c=>c.kind===kind):[];
    if(!cals.length)return '<option value="">(Standardliste)</option>';
    return cals.map(c=>`<option value="${a(c.remoteId)}" ${String(c.remoteId)===String(selRef||'')?'selected':''}>${e(c.name||'(ohne Name)')}</option>`).join('');
  }
  /* Zwei gekoppelte Selects wie storageSelectHTML im grossen Formular - bewusst dieselben
     Id-Endungen (…Connection / …Calendar / …CalendarField), damit der GLOBALE
     window.__storageConnChange den Verbindungswechsel uebernimmt. Nur die Optik ist cov-typisch,
     weil storageSelectHTML review-field-Markup liefert (andere Labeltypo, keine 38px-Hoehe). */
  function covTargetInner(prefix,kind,listLabel){
    const conns=covConnList().filter(c=>arr(c.calendars).some(l=>l.kind===kind)),local=window.__calLocalSourceEnabled?.(kind)!==false;
    if(!conns.length&&local)return '';
    const def=covDefaultTarget(kind),sel=(def&&def.connectionId)||(local?'local':'');
    const opts=conns.map(c=>`<option value="${a(c.id)}" ${String(c.id)===String(sel)?'selected':''}>${e((COV_CONN_LABELS[c.provider]||c.provider)+(c.displayName&&c.displayName!==c.provider?' – '+c.displayName:''))}</option>`).join('');
    return `<div><label>Speicherort</label><select id="${prefix}Connection" onchange="window.__storageConnChange('${prefix}','${kind}')">${local?`<option value="local" ${sel==='local'?'selected':''}>Lokal (nur in dieser Software)</option>`:''}${!sel?'<option value="">Online-Standardziel nicht verfügbar</option>':''}${opts}</select></div>`+
      `<div id="${prefix}CalendarField" ${sel==='local'?'style="display:none"':''}><label>${e(listLabel)}</label><select id="${prefix}Calendar">${covListOptions(sel,kind,def&&def.calendarRef)}</select></div>`;
  }
  function covTargetHTML(prefix,kind,listLabel){
    const inner=covTargetInner(prefix,kind,listLabel);
    return `<div class="cov-field full cov-target" id="${prefix}Host" ${inner?'':'style="display:none"'}>${inner}</div>`;
  }
  /* calConnectionsCache wird lazy geladen - beim ersten Oeffnen kann er leer sein.
     Dann nachladen und das Feld nachtraeglich fuellen (nie ueber Nutzereingaben schreiben). */
  async function covTargetHydrate(prefix,kind,listLabel){
    try{if(typeof window.__calLoadConnections==='function')await window.__calLoadConnections()}catch(_e){}
    const host=document.getElementById(prefix+'Host');if(!host||host.querySelector('select'))return;
    const inner=covTargetInner(prefix,kind,listLabel);
    host.innerHTML=inner;host.style.display=inner?'':'none';
  }
  function covTargetValues(prefix){
    const conn=document.getElementById(prefix+'Connection');
    if(!conn)return {};                                   /* kein Feld gebaut (offline/keine Verbindung) -> Serverautomatik wie bisher */
    const cal=document.getElementById(prefix+'Calendar'),cid=conn.value||'local';
    return {connectionId:cid,calendarRef:(cid&&cid!=='local'&&cal)?(cal.value||''):''};
  }
  /* Fristen holen ihr Ziel NICHT aus einem Feld, sondern aus __defaultFristCalendar/-TaskList
     (frTarget/frWithTarget im Fristenmodul). Deshalb hier nur ein ehrlicher Hinweis, wohin es geht. */
  function covTargetName(kind){
    let v=null;
    try{const fn=kind==='task'?window.__defaultFristTaskList:window.__defaultFristCalendar;v=(typeof fn==='function')?fn():null}catch(_e){}
    if(!v?.calendarRef&&window.__calLocalSourceEnabled?.(kind)===false)v=window.__calDefaultSource?.(kind);
    if(!v||!v.calendarRef)return 'Standardziel der Verbindung';
    const conn=covConnList().find(c=>String(c.id)===String(v.connectionId||''));
    if(!conn)return 'gespeicherte Vorgabe';
    const cal=arr(conn.calendars).find(c=>String(c.remoteId)===String(v.calendarRef));
    return `${COV_CONN_LABELS[conn.provider]||conn.provider} › ${(cal&&cal.name)||'Standardliste'}`;
  }
  function quickTargetHint(){
    const box=document.getElementById('covActionDeadlineTarget');if(!box)return;
    const r=quickValue('covActionDeadlineRouting')||'both',parts=[];
    if(r==='both'||r==='calendar')parts.push(`Kalender: ${covTargetName('event')}`);
    if(r==='both'||r==='todo')parts.push(`Aufgabenliste: ${covTargetName('task')}`);
    box.innerHTML=`<span>${e(parts.length?parts.join('  ·  '):'Nur in der Fristenliste des Falls – kein Kalender- oder Aufgabeneintrag.')}</span>`;
  }
  function transcriptHumanBytes(size){
    const bytes=Number(size)||0;
    if(bytes<1024)return `${bytes} B`;
    if(bytes<1048576)return `${(bytes/1024).toFixed(bytes<10240?1:0)} KB`;
    return `${(bytes/1048576).toFixed(bytes<10485760?1:0)} MB`;
  }
  function transcriptExtension(file){
    const match=String(file&&file.name||'').toLowerCase().match(/\.([^.]+)$/);
    return match?match[1]:'';
  }
  function transcriptSetStatus(message,busy,error){
    const status=document.getElementById('covTranscriptStatus');
    if(status){
      status.textContent=message||'';
      status.classList.toggle('busy',!!busy);
      status.classList.toggle('error',!!error);
    }
    const start=document.getElementById('covTranscriptStart');
    if(start)start.disabled=!!busy||!TR.file;
  }
  function selectTranscriptFile(fileList){
    const file=fileList&&fileList[0];
    const input=document.getElementById('covTranscriptFile');
    if(input)input.value='';
    if(!file)return;
    const ext=transcriptExtension(file);
    const supported=['flac','mp3','mp4','mpeg','mpga','m4a','ogg','wav','webm'].includes(ext)
      ||String(file.type||'').startsWith('audio/')
      ||['video/mp4','video/webm'].includes(String(file.type||''));
    if(!supported){toastSafe('Bitte eine unterstützte Audio- oder Videodatei auswählen.');return}
    if(file.size>25*1024*1024){toastSafe('Die Mediendatei darf höchstens 25 MB groß sein.');return}
    TR.file=file;TR.text='';
    const state=document.getElementById('covTranscriptFileState');
    if(state)state.innerHTML=`<strong title="${a(file.name)}">${e(file.name)}</strong>${e(transcriptHumanBytes(file.size))} · ${e(file.type||ext.toUpperCase()||'Mediendatei')}`;
    transcriptSetStatus('Bereit.',false,false);
  }
  function transcriptDataUrl(file){
    if(typeof fileToDataURL==='function')return fileToDataURL(file);
    return new Promise((resolve,reject)=>{
      const reader=new FileReader();
      reader.onload=()=>resolve(reader.result);
      reader.onerror=()=>reject(reader.error||new Error('Datei konnte nicht gelesen werden.'));
      reader.readAsDataURL(file);
    });
  }
  function transcriptInstruction(language,terms){
    const fallback='Transkribiere die beigefügte Aufnahme vollständig und möglichst wortgetreu. Erfinde nichts, erhalte Sprecherwechsel und markiere unverständliche Stellen mit [unverständlich].';
    const base=(typeof window.__aiTpl==='function'?window.__aiTpl('transcription.system'):(window.AI_PROMPT_DEFAULTS&&window.AI_PROMPT_DEFAULTS['transcription.system']))||fallback;
    const languages={de:'Deutsch',en:'Englisch',fr:'Französisch',it:'Italienisch',es:'Spanisch',tr:'Türkisch',ar:'Arabisch',uk:'Ukrainisch',ru:'Russisch'};
    const additions=['VORGEGEBENE SPRACHE: '+(languages[language]||'automatisch erkennen')];
    if(text(terms))additions.push('BEKANNTE NAMEN UND FACHBEGRIFFE: '+text(terms).slice(0,400));
    return String(base).trim()+'\n\n'+additions.join('\n');
  }
  function openAiTranscriptionBase(endpoint){
    try{
      const url=new URL(String(endpoint||'https://api.openai.com/v1/responses'));
      url.pathname=url.pathname.replace(/\/+$/,'').replace(/\/(?:responses|chat\/completions|audio\/transcriptions)$/,'');
      if(!/\/v1$/.test(url.pathname))url.pathname=url.pathname.replace(/\/+$/,'')+'/v1';
      url.search='';url.hash='';
      return url.toString().replace(/\/+$/,'');
    }catch(_e){return 'https://api.openai.com/v1'}
  }
  async function openAiTranscriptionFetch(url,headers,fields,file){
    const form=new FormData();
    form.append('file',file,file.name||'aufnahme.webm');
    Object.entries(fields).forEach(([key,value])=>{if(value!==''&&value!=null)form.append(key,String(value))});
    try{return await fetch(url,{method:'POST',headers,body:form})}
    catch(directError){
      if(window.__appMode!=='online')throw directError;
      const dataUrl=await transcriptDataUrl(file);
      let relay;
      try{
        relay=await fetch('/api/ai-relay/transcription',{
          method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({
            url,headers,fields,filename:file.name||'aufnahme.webm',
            mimeType:file.type||'application/octet-stream',
            fileBase64:String(dataUrl||'').split(',')[1]||''
          })
        });
      }catch(_e){throw directError}
      return relay;
    }
  }
  async function transcribeWithOpenAi(file,cfg,language,prompt){
    const pc=cfg.openai||{},base=openAiTranscriptionBase(pc.endpoint);
    const url=`${base}/audio/transcriptions`,headers={Authorization:`Bearer ${pc.apiKey}`};
    const models=['gpt-4o-mini-transcribe','whisper-1'];
    let lastError=null;
    for(let index=0;index<models.length;index++){
      const model=models[index],fields={model,response_format:'json',language,prompt,temperature:'0'};
      const response=await openAiTranscriptionFetch(url,headers,fields,file);
      const raw=await response.text();
      let data=null;try{data=JSON.parse(raw)}catch(_e){}
      if(response.ok){
        const value=text(data&&data.text||raw);
        if(!value)throw new Error('Der KI-Dienst hat kein Transkript zurückgegeben.');
        try{if(window.__aiRecordUsage)window.__aiRecordUsage('openai',data&&data.usage||{},model)}catch(_e){}
        return {text:value,language:language||text(data&&data.language),model};
      }
      const message=text(data&&data.error&&data.error.message||data&&data.error||raw).slice(0,600);
      lastError=new Error(`OpenAI ${response.status}: ${message||'Transkription fehlgeschlagen.'}`);
      if(index===0&&[400,404].includes(response.status)&&/model|access|not found|unsupported|does not exist/i.test(message))continue;
      throw lastError;
    }
    throw lastError||new Error('OpenAI-Transkription fehlgeschlagen.');
  }
  async function transcribeWithGemini(file,cfg,language,instruction){
    if(file.size>14*1024*1024)throw new Error('Für die direkte Gemini-Übertragung darf die Datei höchstens 14 MB groß sein.');
    if(typeof aiProcessSupplementalFileV45!=='function'||typeof providerCall!=='function')throw new Error('Die Gemini-Dateiverarbeitung ist nicht verfügbar.');
    const processed=await aiProcessSupplementalFileV45(file);
    const schema={
      type:'object',additionalProperties:false,required:['transcript','language'],
      properties:{transcript:{type:'string'},language:{type:'string'}}
    };
    window.__aiModuleKey='transcription';
    const result=await providerCall(String(instruction).trim()+'\n\nGib nur das verlangte strukturierte Ergebnis zurück.',schema,cfg,[],'analysis',[processed]);
    const value=text(result&&result.transcript);
    if(!value)throw new Error('Gemini hat kein Transkript zurückgegeben.');
    return {text:value,language:text(result&&result.language)||language,model:text(cfg.gemini&&cfg.gemini.model)};
  }
  function transcriptEffectiveConfig(cfg,provider){
    const current=cfg&&cfg[provider]||{};
    const office=window.__appMode==='online'&&window.__officeCredentials&&window.__officeCredentials.aiConfig
      ?window.__officeCredentials.aiConfig[provider]:null;
    /* Büro-Schlüssel gewinnt (30.08.2026) - dieselbe Regel wie im providerCall-Wrapper. */
    if(!office||!office.apiKey)return cfg;
    return {...cfg,[provider]:{...current,apiKey:office.apiKey,model:current.model||office.model,endpoint:current.endpoint||office.endpoint}};
  }
  function ensureTranscriptOverlay(){
    let overlay=document.getElementById('covActionOverlay');
    if(overlay)return overlay;
    const shell=document.querySelector('.cov-shell');if(!shell)return null;
    overlay=document.createElement('div');
    overlay.id='covActionOverlay';overlay.className='cov-action-overlay';
    overlay.addEventListener('click',event=>{if(event.target===overlay)closeQuick()});
    shell.appendChild(overlay);
    return overlay;
  }
  function restoreTranscriptPicker(message,error){
    const overlay=ensureTranscriptOverlay();if(!overlay)return;
    if(!document.getElementById('covTranscriptStatus'))overlay.innerHTML=quickPopupHtml('transcript');
    const language=document.getElementById('covTranscriptLanguage');if(language)language.value=TR.language||'';
    const state=document.getElementById('covTranscriptFileState');
    if(state&&TR.file)state.innerHTML=`<strong title="${a(TR.file.name)}">${e(TR.file.name)}</strong>${e(transcriptHumanBytes(TR.file.size))} · ${e(TR.file.type||transcriptExtension(TR.file).toUpperCase()||'Mediendatei')}`;
    transcriptSetStatus(message,false,!!error);
  }
  function renderTranscriptResult(){
    const overlay=ensureTranscriptOverlay();if(!overlay)return;
    const name=String(TR.file&&TR.file.name||'Aufnahme').replace(/\.[^.]+$/,'');
    const providerName=typeof providerLabel==='function'?providerLabel(TR.provider):TR.provider;
    overlay.innerHTML=`<div class="cov-action-panel" role="dialog" aria-modal="true" aria-labelledby="covActionTitle">
      <div class="cov-action-head"><div class="cov-action-title">${kindIcon('memo')}<div><h3 id="covActionTitle">Transkript prüfen</h3><p>${e(TR.file&&TR.file.name||'Aufnahme')} · ${e(providerName)}</p></div></div><button class="cov-action-close" type="button" title="Schließen" onclick="window.__caseOverview.closeQuick()">×</button></div>
      <div class="cov-action-body"><div class="cov-transcript-result">
        <div class="cov-field"><label>Titel</label><input id="covTranscriptTitle" value="${a(`Transkript: ${name}`)}"></div>
        <div class="cov-field"><label>Transkript</label><textarea id="covTranscriptText">${e(TR.text)}</textarea></div>
        <div class="cov-transcript-result-meta"><span>${e(TR.language?`Sprache: ${TR.language}`:'Sprache automatisch erkannt')}</span><label class="cov-transcript-check"><input id="covTranscriptAttachOriginal" type="checkbox" checked> Originaldatei anhängen</label></div>
      </div></div>
      <div class="cov-action-foot"><button class="cov-btn" type="button" onclick="window.__caseOverview.downloadTranscript()">${icon('file-text')} TXT</button><button class="cov-btn" type="button" onclick="window.__caseOverview.closeQuick()">Schließen</button><button class="cov-btn primary" type="button" onclick="window.__caseOverview.saveTranscriptDocumentation()">${icon('plus')} In Dokumentation übernehmen</button></div>
    </div>`;
    requestAnimationFrame(()=>document.getElementById('covTranscriptText')?.focus());
  }
  async function startTranscript(){
    if(TR.busy)return;
    const file=TR.file,ctx=TR.context||Q.context;
    if(!file){toastSafe('Bitte zuerst eine Mediendatei auswählen.');return}
    let cfg=typeof ensureAIConfig==='function'?ensureAIConfig():null;
    const provider=text(cfg&&cfg.provider).toLowerCase();
    if(!cfg||typeof aiProviderKeyConfigured!=='function'||!aiProviderKeyConfigured(provider)){
      closeQuick();
      toastSafe('Bitte zuerst den KI-Zugang in den Einstellungen prüfen.');
      if(typeof showAISettings==='function')showAISettings();
      return;
    }
    cfg=transcriptEffectiveConfig(cfg,provider);
    if(!['openai','gemini'].includes(provider)){
      const label=typeof providerLabel==='function'?providerLabel(provider):provider;
      transcriptSetStatus(`${label} unterstützt in dieser Anwendung keine Audio-Transkription. Bitte OpenAI oder Gemini auswählen.`,false,true);
      return;
    }
    TR.busy=true;TR.context=ctx;TR.provider=provider;
    const language=quickValue('covTranscriptLanguage'),terms=text(quickValue('covTranscriptPrompt'));
    const instruction=transcriptInstruction(language,terms);
    TR.language=language;
    const providerName=typeof providerLabel==='function'?providerLabel(provider):provider;
    transcriptSetStatus(`${file.name} wird mit ${providerName} transkribiert …`,true,false);
    try{window.__workToast&&window.__workToast.start('case-overview-transcript',{title:'KI: Transkription',message:'Mediendatei wird übertragen und transkribiert …',progress:.12})}catch(_e){}
    try{
      const result=provider==='openai'
        ?await transcribeWithOpenAi(file,cfg,language,instruction.slice(0,1200))
        :await transcribeWithGemini(file,cfg,language,instruction);
      TR.text=result.text;TR.language=result.language||language;TR.busy=false;
      try{window.__workToast&&window.__workToast.success('case-overview-transcript','Transkription abgeschlossen.',{title:'KI: Transkription'})}catch(_e){}
      renderTranscriptResult();
    }catch(error){
      console.error(error);TR.busy=false;
      restoreTranscriptPicker(error.message||'Transkription fehlgeschlagen.',true);
      try{window.__workToast&&window.__workToast.error('case-overview-transcript',String(error.message||error).slice(0,280),{title:'KI: Transkription'})}catch(_e){}
    }
  }
  function downloadTranscript(){
    const value=text(quickValue('covTranscriptText')||TR.text);
    if(!value)return;
    const raw=text(quickValue('covTranscriptTitle'))||'Transkript';
    const filename=raw.replace(/[\\/:*?"<>|]+/g,' ').replace(/\s+/g,' ').trim()+'.txt';
    if(typeof downloadText==='function')downloadText(filename,value,'text/plain;charset=utf-8');
  }
  /* Seit 2026-07-26 wird der Dokumentationseintrag DIREKT angelegt (__dokuQuickCreateEntry),
     statt das Modulformular zu öffnen und dessen Felder von außen zu befüllen. Der im Dialog
     gewählte Fall gilt - auch wenn er nicht geöffnet ist. */
  async function saveOverviewDocumentation(read,label,write,inline=false){
    const surface=document.getElementById('covActionOverlay')||(inline?document.getElementById('covQuickNote'):null);if(!surface)return;
    const prior=surface.__dokuWrite;
    if(prior?.busy||prior?.done||prior?.issue){toastSafe(prior.issue|| (prior.busy?'Wird bereits gespeichert.':'Der Eintrag ist bereits gespeichert. Bitte den Bestand prüfen; weitere Eingaben bleiben sichtbar.'));return}
    let input;try{input=read()}catch(error){toastSafe(error.message);return}
    const matchesSelection=value=>{const select=document.getElementById('covActionCase');return !select||String(select.value||'')===String(value.caseId||'')};
    if(!matchesSelection(input)){toastSafe('Der ausgewählte Fall ist nicht mehr verfügbar. Bitte erneut auswählen.');return}
    const signature=value=>{const {files,...rest}=value;return JSON.stringify(rest)},before=signature(input),files=[...(input.files||[])];
    const operation=surface.__dokuWrite={busy:true},button=document.getElementById('covqSave');if(button)button.disabled=true;
    const current=()=>surface===(document.getElementById('covActionOverlay')||(inline?document.getElementById('covQuickNote'):null));
    try{
      if(write)await write(input);
      else{if(typeof window.__dokuQuickCreateEntry!=='function')throw new Error('Die Falldokumentation ist nicht verfügbar.');await window.__dokuQuickCreateEntry(input)}
      operation.busy=false;operation.done=true;
    }catch(error){
      operation.busy=false;
      if(error?.dokuUnconfirmed)operation.issue=error.message;else delete surface.__dokuWrite;
      if(current()){if(button)button.disabled=false;covqStatus(error.message||'Speichern fehlgeschlagen.',false,true)}
      toastSafe(error.message||'Die Dokumentation konnte nicht gespeichert werden.');return;
    }
    if(!current())return;
    if(button)button.disabled=false;
    let unchanged=false;try{const now=read();unchanged=matchesSelection(now)&&signature(now)===before&&(now.files||[]).length===files.length&&files.every((f,i)=>f===now.files[i])}catch(_e){}
    if(!unchanged){toastSafe('Eintrag gespeichert. Neuere Eingaben bleiben sichtbar; bitte mit dem gespeicherten Eintrag abgleichen.');return}
    if(document.getElementById('covActionOverlay')===surface)closeQuick();else surface.value='';
    toastSafe((label||'Eintrag')+' gespeichert.');
    try{render();await refreshExternal()}catch(error){toastSafe('Eintrag gespeichert; die Anzeige konnte nicht vollständig aktualisiert werden.')}
  }
  async function saveTranscriptDocumentation(){
    return saveOverviewDocumentation(()=>{
      const ctx=quickCaseCtx()||TR.context||Q.context;
      if(!ctx?.id)throw new Error('Bitte einen Fall auswählen.');
      const transcript=text(quickValue('covTranscriptText'));if(!transcript)throw new Error('Das Transkript ist leer.');
      const providerName=typeof providerLabel==='function'?providerLabel(TR.provider):TR.provider;
      return {caseId:ctx.id,files:(document.getElementById('covTranscriptAttachOriginal')?.checked&&TR.file)?[TR.file]:[],
        fields:{date:todayIso(),detail:text(quickValue('covTranscriptTitle'))||'Transkript',freeDetail:transcript,
          type:'Kommunikation & Kontakt',contactType:'Aktenvermerk / intern',note:'KI-Transkription mit '+providerName+'. Inhalt vor Verwendung fachlich prüfen.'}};
    },'Transkript');
  }
  /* Schnellaktionen „Fähigkeiten“ und „Wohnen“ (Nutzerwunsch 15.08.2026): öffnen die
     beiden Menüs für den in der Fallübersicht gewählten Fall. */
  async function quickFaehigkeiten(){
    const ctx=await ensureSelectedActive();if(!ctx)return;
    closeQuick();
    try{
      if(typeof window.openFunctionalProfileHubV255!=='function')throw new Error();
      if(typeof window.closeModal==='function')window.closeModal();
      window.openFunctionalProfileHubV255();
    }catch(_e){toastSafe('Das Fähigkeiten-Menü konnte nicht geöffnet werden.')}
  }
  async function quickWohnen(){
    const ctx=await ensureSelectedActive();if(!ctx)return;
    closeQuick();
    try{
      if(typeof window.openHousingModal!=='function')throw new Error();
      window.openHousingModal();
    }catch(_e){toastSafe('Das Wohnen-Menü konnte nicht geöffnet werden.')}
  }
  async function quickHealth(){
    const ctx=await ensureSelectedActive();if(!ctx)return;
    closeQuick();
    try{
      if(typeof window.openHealthModal!=='function')throw new Error();
      window.openHealthModal();
    }catch(_e){toastSafe('Gesundheitsmodul konnte nicht geöffnet werden.')}
  }  /* Einnahme/Ausgabe entstehen in COVQ.livelihood; hier bleiben Übersicht und Leistungsübernahme. */
  async function quickLivelihood(action){
    const ctx=await ensureSelectedActive();if(!ctx)return;
    closeQuick();
    try{
      if(typeof window.openLebensunterhaltModal!=='function')throw new Error();
      window.openLebensunterhaltModal();await wait(50);
      if(action==='benefits'&&typeof window.__luLoadBenefits==='function')window.__luLoadBenefits();
    }catch(_e){toastSafe('Lebensunterhalt konnte nicht geöffnet werden.')}
  }  async function quickDebt(action){
    const ctx=await ensureSelectedActive();if(!ctx)return;
    closeQuick();
    try{
      if(typeof window.openSchuldenModal!=='function')throw new Error();
      window.openSchuldenModal();await wait(50);
      if(action==='new'&&typeof window.__srAdd==='function')window.__srAdd();
      if(action==='analyze'){
        const input=document.getElementById('srDocFile');
        if(input)input.click();else toastSafe('Dokumentenanalyse ist nicht verfügbar.');
      }
      if(action==='payment')toastSafe('Bitte die betreffende Forderung auswählen und dort „Zahlung erfassen“ öffnen.');
    }catch(_e){toastSafe('Schuldenregulierung konnte nicht geöffnet werden.')}
  }
  async function quickDeadline(prefill,override){
    /* Fristen schreiben in state.caseData des AKTIVEN Falls - der im Dialog gewaehlte Fall
       muss daher wirklich geoeffnet werden (nicht nur als Payload-Feld mitreisen). */
    const ctx=await ensureSelectedActive(override);if(!ctx)return;
    closeQuick();
    try{
      if(typeof window.openFristenModal!=='function')throw new Error();
      await window.openFristenModal();if(typeof window.__frNew==='function')window.__frNew();await wait(60);
      const values={frF_title:prefill.title,frF_dueDate:prefill.due,frF_category:prefill.category,frF_remindDays:prefill.reminder,frF_priority:prefill.priority,frF_routing:prefill.routing,frF_note:prefill.note};
      Object.entries(values).forEach(([id,value])=>{const field=document.getElementById(id);if(field&&value!=null)field.value=value});
      const title=document.getElementById('frF_title');if(title)title.focus();
    }catch(_e){toastSafe('Fristenmodul konnte nicht geöffnet werden.')}
  }
  /* Anträge und Entscheidungen entstehen in COVQ.approval - hier bleibt der Modulsprung. */
  async function quickApproval(){
    const ctx=await ensureSelectedActive();if(!ctx)return;
    closeQuick();
    try{
      if(typeof window.openApprovalsModal!=='function')throw new Error();
      window.openApprovalsModal();
    }catch(_e){toastSafe('Genehmigungsmodul konnte nicht geöffnet werden.')}
  }  /* Buchungen entstehen in COVQ.cash - hier bleibt der Modulsprung. */
  async function quickCash(){
    const ctx=await ensureSelectedActive();if(!ctx)return;
    closeQuick();
    try{
      if(typeof window.openHandkasseModal!=='function')throw new Error();
      window.openHandkasseModal();
    }catch(_e){toastSafe('Handkasse konnte nicht geöffnet werden.')}
  }  /* Positionen entstehen in COVQ.asset - hier bleibt der Modulsprung. */
  async function quickAsset(){
    const ctx=await ensureSelectedActive();if(!ctx)return;
    closeQuick();
    try{
      if(typeof window.openVermoegenModal!=='function')throw new Error();
      window.openVermoegenModal();
    }catch(_e){toastSafe('Vermögensaufstellung konnte nicht geöffnet werden.')}
  }  /* Zahlungsentwürfe entstehen in COVQ.transfer (Banking-Auftragsliste) - hier bleibt der
     Sprung in das Finanzmodul, das die fallbezogenen Buchungen führt. */
  async function quickTransfer(){
    const ctx=await ensureSelectedActive();if(!ctx)return;
    closeQuick();
    try{
      if(typeof window.openFinanceModal!=='function')throw new Error();
      window.openFinanceModal();
    }catch(_e){toastSafe('Finanzmodul konnte nicht geöffnet werden.')}
  }  /* Ein bereits geoeffnetes leeres Pop-up wieder schliessen, wenn der Editor doch nicht kommt. */
  function mailPopClose(w){try{if(w&&!w.closed)w.close()}catch(_e){}}
  /* popWin = das vom Klick-Stack geoeffnete Fenster (siehe quickRun). Der Fallbezug entsteht dadurch,
     dass ensureSelectedActive() den im Dialog gewaehlten Fall VORHER aktiv schaltet - openCompose
     belegt caseCtx aus window.state, der Pop-out-Fallwechsler zeigt ihn dann sofort an. */
  async function quickCommunication(action,popWin){
    const ctx=await ensureSelectedActive(Q.context||null);
    if(!ctx){mailPopClose(popWin);return}
    closeQuick();
    try{
      if(action==='mail'&&typeof window.__mxQuickCompose==='function')return await window.__mxQuickCompose(popWin||undefined);
      if(action==='mail'&&typeof window.openMailApp==='function'){mailPopClose(popWin);return window.openMailApp()}
      if(action==='inbox'&&typeof window.openInboxModal==='function')return window.openInboxModal();
      throw new Error();
    }catch(_e){mailPopClose(popWin);toastSafe(action==='mail'?'Das Verfassen-Fenster konnte nicht geöffnet werden.':'Posteingang konnte nicht geöffnet werden.')}
  }
  /* Kontakte und § 1863-Kontakte entstehen in COVQ.contact - hier bleiben die Listenansichten. */
  async function quickContact(action){
    const ctx=await ensureSelectedActive();if(!ctx)return;
    closeQuick();
    try{
      if(action==='addressbook'&&typeof window.showImportedAddressbook==='function')return window.showImportedAddressbook();
      if(action==='monitor'&&typeof window.openKontaktMonitor==='function'){
        await window.openKontaktMonitor();await wait(50);
        if(typeof window.__kmFilter==='function')window.__kmFilter(ctx.id);
        return;
      }
      throw new Error();
    }catch(_e){toastSafe('Kontaktfunktion konnte nicht geöffnet werden.')}
  }  /* Der Kurzentwurf entsteht in COVQ.document - hier bleibt die Dokumentenablage. */
  async function quickDocument(action){
    const ctx=await ensureSelectedActive();if(!ctx)return;
    closeQuick();
    try{
      if(action==='folder'&&typeof window.openOrdnergeneratorModal==='function')return window.openOrdnergeneratorModal();
      throw new Error();
    }catch(_e){toastSafe('Dokumentenfunktion konnte nicht geöffnet werden.')}
  }  async function quickCasecycle(action){
    const ctx=await ensureSelectedActive();if(!ctx)return;
    closeQuick();
    try{
      if(action==='intake'&&typeof window.openCaseIntake==='function'){
        const person=currentData().person||{},care=currentData().care||{};
        return window.openCaseIntake({firstName:person.firstName,lastName:person.lastName,birthDate:person.birthDate,startDate:care.startDate});
      }
      if(action==='outtake'&&typeof window.openCaseOuttake==='function')return window.openCaseOuttake();
      throw new Error();
    }catch(_e){toastSafe('Fallbeginn oder Fallabschluss konnte nicht geöffnet werden.')}
  }
  /* Planung wird seit 2026-07-26 IM Schnelldialog angelegt (vorher riss closeQuick() das Popup
     weg und das Vollbild-Modul uebernahm). Zweistufig bleibt richtig: die Kachelauswahl benennt
     die fuenf Arten mit Erlaeuterung, das Formular danach erscheint IM SELBEN Overlay. Die Art
     ist dort weiterhin umstellbar - die Feldbeschriftungen wechseln mit, genau wie im Modul. */
  const PLAN_TYPES=[['wish','Wunsch'],['goal','Ziel'],['need','Bedarf'],['measure','Maßnahme'],['decision','Entscheidung'],['review','Prüfung']];
  const PLAN_FALLBACK={
    areas:['Persönliche Wünsche','Gesundheit & Pflege','Wohnen','Finanzen & Vermögen','Arbeit, Bildung & Teilhabe','Soziales Umfeld','Behörden & Recht','Vorsorge','Alltag & Selbstständigkeit','Sonstiges'],
    statuses:['Entwurf','Offen','In Bearbeitung','Zur Entscheidung','Zur Prüfung','Zurückgestellt','Erreicht','Abgeschlossen','Verworfen'],
    priorities:['Niedrig','Normal','Hoch','Dringend']
  };
  /* Listen und Beschriftungen kommen aus dem Modul (dort haengen sie an __finComboData).
     Ist das Modul noch nicht geladen, greifen die Vorgabelisten oben. */
  function covPlanOptions(){
    const out={types:PLAN_TYPES,areas:PLAN_FALLBACK.areas,statuses:PLAN_FALLBACK.statuses,priorities:PLAN_FALLBACK.priorities,copy:{}};
    try{
      const api=window.__goalDecisionPlanning;
      if(!api||typeof api.quickOptions!=='function')return out;
      const src=api.quickOptions()||{};
      if(arr(src.types).length)out.types=src.types;
      if(arr(src.areas).length)out.areas=src.areas;
      if(arr(src.statuses).length)out.statuses=src.statuses;
      if(arr(src.priorities).length)out.priorities=src.priorities;
      if(src.copy&&typeof src.copy==='object')out.copy=src.copy;
    }catch(_e){}
    return out;
  }
  function covPlanTypeLabel(type){const hit=covPlanOptions().types.find(entry=>entry[0]===type);return hit?hit[1]:'Eintrag'}
  function covPlanOptionList(list,current,empty){
    const head=empty?`<option value="">${e(empty)}</option>`:'';
    return head+arr(list).map(v=>`<option value="${a(v)}"${String(current||'')===String(v)?' selected':''}>${e(v)}</option>`).join('');
  }
  function covPlanFormHtml(type,values){
    const opt=covPlanOptions(),c=(opt.copy&&opt.copy[type])||{},v=values||{};
    const contexts=caseContexts();
    const caseId=text(v.caseId)||text(Q.context&&Q.context.id)||String(currentCaseId());
    return `<div class="cov-action-form">
      <div class="cov-field"><label>Art</label><select id="covPlanType" onchange="window.__caseOverview.planningSetType(this.value)">${opt.types.map(entry=>`<option value="${a(entry[0])}"${entry[0]===type?' selected':''}>${e(entry[1])}</option>`).join('')}</select></div>
      <div class="cov-field"><label>Fall</label><select id="covPlanCase">${contexts.map(ctx=>`<option value="${a(ctx.id)}"${String(ctx.id)===String(caseId)?' selected':''}>${e(ctx.label)}</option>`).join('')}</select></div>
      <div class="cov-field full"><label>${e(c.title||'Bezeichnung *')}</label><input id="covPlanTitle" value="${a(v.title||'')}" placeholder="${a(c.titlePlaceholder||'Kurz und eindeutig benennen')}"></div>
      <div class="cov-field full"><label>${e(c.description||'Beschreibung *')}</label><textarea id="covPlanDescription" placeholder="${a(c.descriptionPlaceholder||'Sachverhalt beschreiben')}">${e(v.description||'')}</textarea></div>
      <div class="cov-field"><label>Lebensbereich</label><select id="covPlanArea">${covPlanOptionList(opt.areas,v.area,'Ohne Zuordnung')}</select></div>
      <div class="cov-field"><label>Status</label><select id="covPlanStatus">${covPlanOptionList(opt.statuses,v.status||'Offen','')}</select></div>
      <div class="cov-field"><label>${e(c.priority||'Priorität')}</label><select id="covPlanPriority">${covPlanOptionList(opt.priorities,v.priority||'Normal','')}</select></div>
      <div class="cov-field"><label>${e(c.responsible||'Verantwortlich')}</label><input id="covPlanResponsible" value="${a(v.responsible||'')}" placeholder="Person oder Stelle"></div>
      <div class="cov-field"><label>${e(c.targetDate||'Zieldatum')}</label><input id="covPlanTargetDate" type="date" value="${a(v.targetDate||'')}"></div>
      <div class="cov-field"><label>${e(c.reviewDate||'Prüftermin')}</label><input id="covPlanReviewDate" type="date" value="${a(v.reviewDate||'')}"></div>
    </div>`;
  }
  function covPlanValues(){
    if(!document.getElementById('covPlanTitle'))return null;
    return {caseId:quickValue('covPlanCase'),title:quickValue('covPlanTitle'),description:quickValue('covPlanDescription'),
      area:quickValue('covPlanArea'),status:quickValue('covPlanStatus'),priority:quickValue('covPlanPriority'),
      responsible:quickValue('covPlanResponsible'),targetDate:quickValue('covPlanTargetDate'),reviewDate:quickValue('covPlanReviewDate')};
  }
  function covPlanRender(type,values){
    const overlay=document.getElementById('covActionOverlay');if(!overlay)return;
    const body=overlay.querySelector('.cov-action-body'),foot=overlay.querySelector('.cov-action-foot');
    if(!body||!foot)return;
    const kind=covPlanOptions().types.some(entry=>entry[0]===type)?type:'goal';
    body.innerHTML=covPlanFormHtml(kind,values);
    foot.innerHTML=`<button class="cov-btn" type="button" onclick="window.__caseOverview.closeQuick()">Abbrechen</button>`
      +`<button class="cov-btn" type="button" onclick="window.__caseOverview.openPlanningModule()">${icon('target')} Im Modul öffnen</button>`
      +`<button id="covPlanSave" class="cov-btn primary" type="button" onclick="window.__caseOverview.savePlanningEntry()">${icon('check-square')} Eintrag speichern</button>`;
    const sub=overlay.querySelector('.cov-action-head p');
    if(sub)sub.textContent=`${covPlanTypeLabel(kind)} anlegen · Fall im Formular wählbar`;
    requestAnimationFrame(()=>{const field=document.getElementById('covPlanTitle');if(field)field.focus()});
  }
  function planningSetType(type){covPlanRender(type,covPlanValues())}
  function quickPlanning(type){
    if(!selectedActionContext(Q.context))return;
    covPlanRender(type,null);
  }
  async function savePlanningEntry(){
    const values=covPlanValues();
    if(!values){toastSafe('Bitte zuerst eine Art auswählen.');return}
    const type=quickValue('covPlanType')||'goal';
    const title=text(values.title),description=text(values.description);
    if(!title){toastSafe('Bitte eine Bezeichnung eingeben.');return}
    if(!description){toastSafe('Bitte eine Beschreibung eingeben.');return}
    const ctx=caseContexts().find(item=>String(item.id)===String(values.caseId))||Q.context;
    if(!ctx){toastSafe('Bitte einen Fall auswählen.');return}
    const button=document.getElementById('covPlanSave');
    if(button)button.disabled=true;
    const payload={type,title,description,area:values.area,status:values.status||'Offen',priority:values.priority||'Normal',
      responsible:values.responsible,targetDate:values.targetDate,reviewDate:values.reviewDate,source:'Schnellaktion Fallübersicht'};
    try{
      const api=window.__goalDecisionPlanning;
      if(!api||typeof api.quickCreate!=='function')throw new Error('Wünsche, Ziele und Entscheidungen sind nicht verfügbar.');
      let created=null;
      /* Fremder Fall online: __withCaseWrite oeffnet ihn, schreibt, flusht sofort, zieht den
         Cache nach und kehrt zurueck. Lokal (und beim aktiven Fall) wuerde derselbe Helfer OHNE
         Fallwechsel mutieren - deshalb dort der ausdrueckliche Wechsel ueber activateCaseContext. */
      const fremd=String(ctx.id)!==String(currentCaseId());
      if(fremd&&window.__appMode==='online'&&typeof window.__withCaseWrite==='function'){
        await window.__withCaseWrite(ctx.id,async()=>{created=api.quickCreate(payload)});
      }else{
        if(!(await activateCaseContext(ctx)))throw new Error('Der ausgewählte Fall konnte nicht geöffnet werden.');
        created=api.quickCreate(payload);
      }
      if(!created)throw new Error('Der Eintrag konnte nicht gespeichert werden.');
      closeQuick();
      toastSafe(`${covPlanTypeLabel(type)} „${title}“ in „${ctx.label||'Fall'}“ gespeichert.`);
      render();
      await refreshExternal();
    }catch(error){
      console.error(error);
      if(button)button.disabled=false;
      toastSafe(error.message||'Der Eintrag konnte nicht gespeichert werden.');
    }
  }
  /* Sekundaerer Weg: das vollstaendige Modul mit allen Feldern (SMART, Entscheidungsfindung,
     Verknuepfungen, Verlauf). Bereits gewaehlte Art und Fall werden mitgenommen. */
  async function openPlanningModule(){
    const values=covPlanValues(),type=quickValue('covPlanType');
    const target=values&&text(values.caseId)?caseContexts().find(item=>String(item.id)===String(values.caseId)):null;
    const ctx=await ensureSelectedActive(target||Q.context);if(!ctx)return;
    closeQuick();
    try{
      if(typeof window.openGoalDecisionPlanning!=='function')throw new Error();
      window.openGoalDecisionPlanning();await wait(80);
      if(!window.__goalDecisionPlanning||typeof window.__goalDecisionPlanning.edit!=='function')throw new Error();
      if(text(type))window.__goalDecisionPlanning.edit(type,'');
    }catch(_e){toastSafe('Wünsche, Ziele und Entscheidungen konnten nicht geöffnet werden.')}
  }
  /* Fahrten entstehen in COVQ.mileage (mit echter Fahrzeug-/Fahrerliste statt Namensraten) -
     hier bleibt der Sprung ins Fahrtenbuch. */
  async function quickMileageAction(){
    const ctx=await ensureSelectedActive();if(!ctx)return;
    closeQuick();
    try{
      if(typeof window.openMileageModal!=='function')throw new Error();
      await window.openMileageModal();
    }catch(_e){toastSafe('Fahrtenbuch konnte nicht geöffnet werden.')}
  }  /* Der Umsatzabruf läuft in COVQ.banking im Dialog - hier bleibt der Modulsprung. */
  async function quickBanking(){
    const ctx=await ensureSelectedActive();if(!ctx)return;
    closeQuick();
    try{
      if(typeof window.openBankingModal!=='function')throw new Error();
      window.openBankingModal();
    }catch(_e){toastSafe('Banking konnte nicht geöffnet werden.')}
  }  /* Ausgangsrechnungen entstehen in COVQ.remuneration; Vergütungsantrag und Fristen bleiben
     bewusst im Modul (Korb B). enterWorkspace() fehlte bisher - ohne den Wechsel landete der
     Nutzer nach closeModal() auf der leeren Startseite. */
  async function quickRemuneration(action){
    const ctx=await ensureSelectedActive();if(!ctx)return;
    closeQuick();
    try{
      if(action==='report'){
        const fn=window.openReport||(typeof openReport==='function'?openReport:null);
        if(typeof fn!=='function')throw new Error();
        if(typeof enterWorkspace==='function')enterWorkspace();
        if(typeof closeModal==='function')closeModal();
        return fn('remuneration');
      }
      if(action==='deadlines'){
        if(typeof window.__frOpenVerguetung!=='function')throw new Error();
        return window.__frOpenVerguetung();
      }
      if(typeof window.openInvoiceModal!=='function')throw new Error();
      await window.openInvoiceModal();
    }catch(_e){toastSafe('Vergütung oder Ausgangsrechnungen konnten nicht geöffnet werden.')}
  }  /* enterWorkspace() fehlte: nach closeModal() zeigte die Anwendung sonst die leere Startseite,
     statt den Berichtseditor. Der Bericht selbst bleibt Korb B (amtlicher Vordruck). */
  async function quickReport(reportId){
    const ctx=await ensureSelectedActive();if(!ctx)return;
    closeQuick();
    try{
      const fn=window.openReport||(typeof openReport==='function'?openReport:null);
      if(typeof fn!=='function')throw new Error();
      if(typeof enterWorkspace==='function')enterWorkspace();
      if(typeof closeModal==='function')closeModal();
      fn(reportId);
    }catch(_e){toastSafe('Bericht oder Formular konnte nicht geöffnet werden.')}
  }  async function quickMore(action){
    const ctx=await ensureSelectedActive();if(!ctx)return;
    closeQuick();
    try{
      if(action==='overview'){
        if(typeof window.openBetreuungsuebersichtModal!=='function')throw new Error();
        return window.openBetreuungsuebersichtModal();
      }
      if(action==='documentation'){
        if(typeof window.openDocumentationView!=='function')throw new Error();
        return window.openDocumentationView();
      }
      if(action==='reports')return openQuick('reports',ctx);
      if(action==='chronicle'){
        if(typeof window.openDokumenteModal!=='function')throw new Error();
        await window.openDokumenteModal();await wait(120);
        if(!window.__dok||typeof window.__dok.pfadWahl!=='function')throw new Error();
        return window.__dok.pfadWahl(['11 - Betreuungsführung','Falldokumentation']);
      }
      throw new Error();
    }catch(_e){toastSafe('Die gewünschte Fallfunktion konnte nicht geöffnet werden.')}
  }
  async function saveQuickNote(value){
    const field=document.getElementById('covActionNote')||document.getElementById('covQuickNote'),supplied=value!=null?text(value):null;
    return saveOverviewDocumentation(()=>{
      const ctx=quickCaseCtx()||Q.context||selectedActionContext(),val=text(field?.value??value);
      if(!ctx?.id)throw new Error('Bitte einen Fall auswählen.');
      if(!(supplied??val))throw new Error('Bitte erst eine Notiz eintragen.');
      return {caseId:ctx.id,files:[],fields:{date:todayIso(),actorGroup:'Büroorganisation / interne Bearbeitung',actor:'Betreuungsbüro',type:'Betreuungsspezifischer Vorgang',detail:'Aktennotiz erstellt',contactType:'Aktenvermerk / intern',freeDetail:val,note:'',source:'falluebersicht'}};
    },'Schnellnotiz',input=>window.__dokuQuickCreateEntry({...input,fields:{...input.fields,freeDetail:supplied??input.fields.freeDetail}}),true);
  }
  function wait(ms){return new Promise(resolve=>setTimeout(resolve,ms))}
  function prefillCaseSelect(id){
    const select=document.getElementById(id);if(!select)return;
    const caseName=currentCaseName(),wanted=caseName.toLowerCase();
    let option=[...select.options].find(o=>String(o.value||o.textContent||'').toLowerCase()===wanted)
      ||[...select.options].find(o=>String(o.value||o.textContent||'').toLowerCase().includes(wanted));
    if(!option&&caseName&&caseName!=='Aktueller Fall'){option=new Option(caseName,caseName);select.add(option)}
    if(option)select.value=option.value;
  }
  /* „Mehr Optionen" darf die Eingaben des Schnelldialogs nicht verlieren. Das grosse Formular
     baut den Speicherort per storageSelectHTML mit __defaultCalendar/__defaultTaskList vor -
     wer im Schnelldialog bewusst einen anderen Kalender/eine andere Liste gewählt hat, landete
     sonst still in der Standardvorgabe (Nutzerfund 2026-07-26). Deshalb: erst rendern lassen,
     dann die Auswahl des Dialogs daraufschreiben. */
  function applyQuickStorageTarget(idPrefix,kind,prefill){
    if(!prefill||prefill.connectionId==null)return;            /* kein Feld im Dialog gebaut -> Formular-Vorgabe stehen lassen */
    const conn=document.getElementById(idPrefix+'Connection');if(!conn)return;
    const want=String(prefill.connectionId||'local');
    if([...conn.options].some(o=>String(o.value)===want))conn.value=want;
    /* Listen-Dropdown haengt an der Verbindung - erst neu befuellen, dann den Ref setzen. */
    if(typeof window.__storageConnChange==='function')window.__storageConnChange(idPrefix,kind);
    const list=document.getElementById(idPrefix+'Calendar'),ref=String(prefill.calendarRef||'');
    if(list&&ref&&[...list.options].some(o=>String(o.value)===ref))list.value=ref;
  }
  /* Minuten-vorher aus dem Schnelldialog -> datetime-local des grossen Formulars.
     Gleiche Konvention wie saveActionCalendar/__calSyncReminder: ganztaegig = 9 Uhr am Vortag. */
  function quickReminderStamp(prefill){
    const date=prefill&&prefill.date;
    if(!prefill||!prefill.reminder||!date)return '';
    const p=n=>String(n).padStart(2,'0');
    if(prefill.allDay){
      const b=new Date(date+'T09:00:00');if(isNaN(b))return '';
      b.setDate(b.getDate()-1);
      return b.getFullYear()+'-'+p(b.getMonth()+1)+'-'+p(b.getDate())+'T09:00';
    }
    const b=new Date(date+'T'+(prefill.time||'09:00')+':00');if(isNaN(b))return '';
    b.setMinutes(b.getMinutes()-(Number(prefill.reminder)||0));
    return b.getFullYear()+'-'+p(b.getMonth()+1)+'-'+p(b.getDate())+'T'+p(b.getHours())+':'+p(b.getMinutes());
  }
  function applyQuickCalExtras(prefill){
    const all=document.getElementById('calNewAllDay');
    if(all&&prefill.allDay!=null)all.checked=!!prefill.allDay;
    const rem=document.getElementById('calNewReminder');
    if(rem&&prefill.reminder!==undefined){
      rem.value=quickReminderStamp(prefill);
      rem.dataset.auto='0';                                    /* bewusste Nutzerwahl: __calSyncReminder darf nicht nachrechnen */
    }
    applyQuickStorageTarget('calNew','event',prefill);
  }
  async function newTask(prefill,override){
    const ctx=await ensureSelectedActive(override);if(!ctx)return;
    try{
      if(typeof window.openTodoFullView!=='function')throw new Error();
      await window.openTodoFullView();
      if(typeof window.__todoShowNewForm==='function')window.__todoShowNewForm(prefill&&prefill.itemType?{itemType:prefill.itemType}:null);
      await wait(120);
      prefillCaseSelect('todoNewCaseLabel');
      if(prefill){
        const values={todoNewTitle:prefill.title,todoNewDescription:prefill.description,todoNewDue:prefill.due,todoNewPriority:prefill.priority};
        Object.entries(values).forEach(([id,value])=>{const field=document.getElementById(id);if(field&&value!=null)field.value=value});
        const form=document.getElementById('todoFullNewForm');
        if(form&&prefill.itemType)form.dataset.itemType=prefill.itemType;
        applyQuickStorageTarget('todoNew','task',prefill);      /* gewaehlte Aufgabenliste schlaegt __defaultTaskList */
      }
    }catch(_e){toastSafe('Aufgabenmodul konnte nicht geöffnet werden.')}
  }
  async function newCalendar(prefill,override){
    if(prefill&&prefill.id){override=prefill;prefill=null}
    const ctx=await ensureSelectedActive(override);if(!ctx)return;
    try{
      if(typeof window.openCalendarFullView!=='function')throw new Error();
      await window.openCalendarFullView();
      if(typeof window.__calendarShowNewForm==='function')await window.__calendarShowNewForm();
      await wait(80);
      prefillCaseSelect('calNewCaseLabel');
      if(prefill){
        const start=prefill.time||'09:00';
        const parts=start.split(':').map(Number),endHour=((parts[0]||9)+1)%24;
        /* Bis-Zeit aus dem Schnelldialog schlaegt die Automatik Start+1h. */
        const end=prefill.endTime||`${String(endHour).padStart(2,'0')}:${String(parts[1]||0).padStart(2,'0')}`;
        const values={calNewTitle:prefill.title,calNewStartDate:prefill.date,calNewEndDate:prefill.endDate||prefill.date,calNewStartTime:start,calNewEndTime:end,calNewLocation:prefill.location,calNewDescription:prefill.note};
        Object.entries(values).forEach(([id,value])=>{const field=document.getElementById(id);if(field&&value!=null)field.value=value});
        applyQuickCalExtras(prefill);                           /* Ganztags + Erinnerung + Kalender/Verbindung */
      }
    }catch(_e){toastSafe('Kalender konnte nicht geöffnet werden.')}
  }
  function saveActionNote(){
    return saveQuickNote(quickValue('covActionNote'));
  }
  /* Die Schnellaktion speichert jetzt SELBST (wie die Wiedervorlage). Der Umweg ueber das volle
     Modul bleibt als „Mehr Optionen" erhalten - dort liegen Bearbeitungsstart, Serie und Anlagen. */
  async function saveActionTask(){
    const title=text(quickValue('covActionTaskTitle'));
    if(!title){toastSafe('Bitte einen Aufgabentitel eingeben.');return}
    const ctx=quickCaseCtx()||Q.context;if(!ctx)return;
    const due=quickValue('covActionTaskDue');
    const payload=Object.assign({
      title,
      description:text(quickValue('covActionTaskNote')),
      dueAt:due?(typeof composeLocalIso==='function'?composeLocalIso(due,'00:00'):`${due}T00:00:00`):'',
      startAt:'',done:false,
      priority:quickValue('covActionTaskPriority')||'normal',
      recurrenceRule:'',
      caseId:ctx.id||'',caseLabel:ctx.label||'',
      itemType:'task',                               /* explizit: sonst raet normalizeItemType am Titel */
      source:'Fallübersicht',sourceModule:'case-overview'
    },covTargetValues('covTaskTarget'));             /* connectionId + calendarRef, Vorgabe __defaultTaskList */
    try{
      if(typeof window.__todoCreateItem!=='function')throw new Error('Aufgaben-Schnittstelle ist nicht verfügbar.');
      await window.__todoCreateItem(payload);
      closeQuick();
      toastSafe(ctx.id?`Aufgabe in „${ctx.label}“ angelegt.`:'Aufgabe ohne Fallbezug angelegt.');
      await refreshExternal();
    }catch(error){console.error(error);toastSafe(error.message||'Aufgabe konnte nicht angelegt werden.')}
  }
  function openActionTaskFull(){
    const ctx=quickCaseCtx();
    /* covTargetValues liefert connectionId+calendarRef der im Dialog gewaehlten Aufgabenliste
       (leeres Objekt, wenn gar kein Speicherort-Feld gebaut wurde) - NACH closeQuick ist der
       Dialog weg, deshalb hier einsammeln. */
    const prefill=Object.assign({title:quickValue('covActionTaskTitle'),due:quickValue('covActionTaskDue'),priority:quickValue('covActionTaskPriority')||'normal',description:quickValue('covActionTaskNote')},covTargetValues('covTaskTarget'));
    closeQuick();return newTask(prefill,(ctx&&ctx.id)?ctx:null);
  }
  async function createFollowup(prefill,override,source){
    const ctx=selectedActionContext(override);if(!ctx)return;
    const rawTitle=text(prefill&&prefill.title);
    const title=/^wiedervorlage\s*:/i.test(rawTitle)?rawTitle:`Wiedervorlage: ${rawTitle}`;
    const due=text(prefill&&prefill.due);
    const sourceId=text(source&&(source.raw&&source.raw.id||source.id));
    const sourceType=text(source&&source.kind);
    const sourceRef=text(source&&source.id);
    if(!source||!sourceId||!sourceType||!sourceRef){
      toastSafe('Bitte zuerst das Element auswählen, das wieder vorgelegt werden soll.');
      document.getElementById('covActionFollowSourceSearch')?.focus();
      return;
    }
    const payload={
      title,
      description:text(prefill&&prefill.description),
      dueAt:due?(typeof composeLocalIso==='function'?composeLocalIso(due,'00:00'):`${due}T00:00:00`):'',
      startAt:'',
      done:false,
      priority:text(prefill&&prefill.priority)||'normal',
      recurrenceRule:'',
      caseId:ctx.id||'',
      caseLabel:ctx.label||'',
      itemType:'followup',
      source:`Fallübersicht · ${kindLabel(sourceType)}`,
      sourceModule:'case-overview',
      sourceId,
      sourceType,
      sourceRef,
      linkedActionKind:'followup',
      followupKind:'followup'
    };
    try{
      if(typeof window.__todoCreateItem!=='function')throw new Error('Wiedervorlagen-Schnittstelle ist nicht verfügbar.');
      const created=await window.__todoCreateItem(payload);
      closeQuick(true);
      toastSafe('Wiedervorlage angelegt.');
      await refreshExternal();
      return created;
    }catch(error){
      console.error(error);
      toastSafe(error.message||'Wiedervorlage konnte nicht angelegt werden.');
    }
  }
  function saveActionFollowup(){
    const title=text(quickValue('covActionFollowTitle'));
    if(!title){toastSafe('Bitte einen Titel für die Wiedervorlage eingeben.');return}
    if(!Q.source||!text(Q.source.id)){
      toastSafe('Bitte zuerst das Element auswählen, das wieder vorgelegt werden soll.');
      document.getElementById('covActionFollowSourceSearch')?.focus();
      return;
    }
    if(followMobileActive()&&!quickValue('covActionFollowDue')){toastSafe('Bitte ein Wiedervorlagedatum angeben.');return}
    const prefill={title,due:quickValue('covActionFollowDue'),priority:quickValue('covActionFollowPriority')||'normal',description:`[Wiedervorlage]\n${quickValue('covActionFollowNote')||''}`,itemType:'followup'};
    /* Der im Dialog gewaehlte Fall schlaegt den linken Fall-Picker - createFollowup uebernimmt
       ctx.id/ctx.label direkt in caseId/caseLabel, ein Fallwechsel ist dafuer nicht noetig. */
    return createFollowup(prefill,quickCaseCtx()||Q.context,Q.source);
  }
  function isoPlusDays(iso,days){
    const d=new Date(`${iso}T12:00:00`);d.setDate(d.getDate()+Number(days||0));   /* 12:00 als Anker: sommerzeitfest */
    const p=n=>String(n).padStart(2,'0');
    return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`;
  }
  function quickCalTimeChanged(){
    const from=quickValue('covActionCalendarTime'),to=document.getElementById('covActionCalendarEnd');
    if(!from||!to)return;
    if(!to.value||to.value<=from){const p=from.split(':').map(Number);to.value=`${String(((p[0]||0)+1)%24).padStart(2,'0')}:${String(p[1]||0).padStart(2,'0')}`}
  }
  function quickCalAllDayChanged(){
    const on=!!(document.getElementById('covActionCalendarAllDay')||{}).checked;
    ['covActionCalendarTime','covActionCalendarEnd'].forEach(id=>{const f=document.getElementById(id);if(f){f.disabled=on;f.style.opacity=on?'.5':''}});
  }
  async function saveActionCalendar(){
    const title=text(quickValue('covActionCalendarTitle'));
    if(!title){toastSafe('Bitte einen Termintitel eingeben.');return}
    const ctx=quickCaseCtx()||Q.context;if(!ctx)return;
    const date=quickValue('covActionCalendarDate')||todayIso();
    const allDay=!!(document.getElementById('covActionCalendarAllDay')||{}).checked;
    const from=quickValue('covActionCalendarTime')||'09:00';
    let to=quickValue('covActionCalendarEnd')||'';
    if(!allDay&&(!to||to<=from)){const p=from.split(':').map(Number);to=`${String(((p[0]||0)+1)%24).padStart(2,'0')}:${String(p[1]||0).padStart(2,'0')}`}
    const iso=(d,t)=>(typeof composeLocalIso==='function')?composeLocalIso(d,t):`${d}T${t||'00:00'}:00`;
    /* Ganztags exklusiv speichern (Ende = Folgetag 00:00) - gleiche Konvention wie __calendarSaveForm. */
    const startAt=iso(date,allDay?'00:00':from);
    const endAt=allDay?iso(isoPlusDays(date,1),'00:00'):iso(date,to);
    /* Erinnerung: Minuten vor Beginn; bei Ganztags-Terminen 9 Uhr am Vortag (wie __calSyncReminder). */
    let reminderAt='';const rem=quickValue('covActionCalendarReminder');
    if(rem){
      if(allDay)reminderAt=iso(isoPlusDays(date,-1),'09:00');
      else{const b=new Date(startAt);b.setMinutes(b.getMinutes()-Number(rem));const p=n=>String(n).padStart(2,'0');reminderAt=iso(`${b.getFullYear()}-${p(b.getMonth()+1)}-${p(b.getDate())}`,`${p(b.getHours())}:${p(b.getMinutes())}`)}
    }
    /* Die Fall-ID ist autoritativ; das Label bleibt nur die lesbare Anzeige. */
    const payload=Object.assign({
      title,description:text(quickValue('covActionCalendarNote')),location:text(quickValue('covActionCalendarLocation')),
      onlineUrl:'',color:'',startAt,endAt,allDay,reminderAt,recurrenceRule:'',caseId:ctx.id||'',caseLabel:ctx.label||''
    },covTargetValues('covCalTarget'));
    try{
      if(typeof window.__calCreateItem!=='function')throw new Error('Kalender-Schnittstelle ist nicht verfügbar.');
      await window.__calCreateItem(payload);
      closeQuick();
      toastSafe(ctx.id?`Termin in „${ctx.label}“ gespeichert.`:'Termin gespeichert.');
      await refreshExternal();
    }catch(error){console.error(error);toastSafe(error.message||'Termin konnte nicht gespeichert werden.')}
  }
  function openActionCalendarFull(){
    const ctx=quickCaseCtx();
    const allDay=!!(document.getElementById('covActionCalendarAllDay')||{}).checked;
    const date=quickValue('covActionCalendarDate')||todayIso();
    const from=quickValue('covActionCalendarTime')||'09:00';
    let to=quickValue('covActionCalendarEnd')||'';
    if(!to||to<=from){const p=from.split(':').map(Number);to=`${String(((p[0]||0)+1)%24).padStart(2,'0')}:${String(p[1]||0).padStart(2,'0')}`}
    /* Alles VOR closeQuick lesen - danach existieren die Felder nicht mehr. covTargetValues
       liefert den gewaehlten Kalender (connectionId+calendarRef). */
    const prefill=Object.assign({title:quickValue('covActionCalendarTitle'),date,time:from,endTime:to,allDay,reminder:quickValue('covActionCalendarReminder')||'',location:quickValue('covActionCalendarLocation'),note:quickValue('covActionCalendarNote')},covTargetValues('covCalTarget'));
    closeQuick();return newCalendar(prefill,(ctx&&ctx.id)?ctx:null);
  }
  function saveActionDeadline(){
    const title=text(quickValue('covActionDeadlineTitle')),due=quickValue('covActionDeadlineDue');
    if(!title&&!due){toastSafe('Bitte mindestens Titel oder Fälligkeitsdatum angeben.');return}
    const prefill={title,due,category:quickValue('covActionDeadlineCategory')||'sonstige',reminder:quickValue('covActionDeadlineReminder')||'0',priority:quickValue('covActionDeadlinePriority')||'normal',routing:quickValue('covActionDeadlineRouting')||'both',note:quickValue('covActionDeadlineNote')};
    return quickDeadline(prefill,quickCaseCtx()||Q.context);
  }
  /* ==================================================================
     Schnellmasken-Motor (covq*) - Nutzerwunsch 2026-07-26:
     „Bevorzugt ein Pop-Up-Menue, welches sich ueber das Falluebersichtmenue oeffnet."
     Muster: covPlanFormHtml / covPlanRender / savePlanningEntry (Planungs-Schnellaktion).
     EIN Eintrag je Maske in COVQ; Aufbau, Fallauswahl, Speichern und der sekundaere Knopf
     „Im Modul oeffnen" laufen fuer ALLE Masken durch dieselben Funktionen.
     Gespeichert wird ausschliesslich ueber die kopflosen …QuickCreate der Fachmodule -
     die Feldnamen werden hier NIE nachgebaut.
     ================================================================== */
  const COVQ_STATE={key:'',variant:'',pending:null,extra:null,extraKey:''};
  function covqCombo(key){
    try{
      const groups=(window.__finComboData&&window.__finComboData[key])||[],out=[];
      groups.forEach(g=>{(Array.isArray(g)&&Array.isArray(g[1])?g[1]:[]).forEach(v=>{if(v)out.push(String(v))})});
      return [...new Set(out)].sort((x,y)=>x.localeCompare(y,'de',{sensitivity:'base'}));
    }catch(_e){return []}
  }
  /* doku_*-Listen entstehen erst, wenn die Falldokumentation ihre Vorgabewerte aufgebaut hat.
     Ohne diesen Anstoss blieben die Comboboxen im Schnelldialog leer. */
  function covqComboReady(key){
    if(String(key||'').indexOf('doku_')===0){
      try{if(typeof window.__dokuEnsureSuggestionDefaults==='function')window.__dokuEnsureSuggestionDefaults()}catch(_e){}
    }
  }
  function covqFieldHTML(f){
    const id='covq_'+f.id,v=f.value==null?'':String(f.value),cls='cov-field'+(f.full?' full':'');
    let inner='';
    if(f.type==='select'){
      inner='<select id="'+id+'"'+(f.onchange?' onchange="'+a(f.onchange)+'"':'')+'>'+arr(f.options).map(o=>{
        const val=Array.isArray(o)?o[0]:o,lab=Array.isArray(o)?o[1]:o;
        return '<option value="'+a(val)+'"'+(String(val)===v?' selected':'')+'>'+e(lab)+'</option>';
      }).join('')+'</select>';
    }else if(f.type==='textarea'){
      inner='<textarea id="'+id+'" placeholder="'+a(f.placeholder||'')+'">'+e(v)+'</textarea>';
    }else if(f.type==='file'){
      inner='<input id="'+id+'" type="file"'+(f.multiple?' multiple':'')+(f.accept?' accept="'+a(f.accept)+'"':'')+'>';
    }else if(f.type==='checkbox'){
      inner='<label class="cov-followup-check"><input id="'+id+'" type="checkbox"'+(f.value?' checked':'')+'><span>'+e(f.hint||'')+'</span></label>';
    }else{
      /* Kuratierte Listen: das fin-combo-Panel klinkt sich ueber data-combo ein (voller Text,
         gruppiert). Ist es nicht geladen, bleibt eine native datalist als Rueckfall. */
      if(f.combo)covqComboReady(f.combo);
      const useCombo=!!(f.combo&&window.__finComboInit),list=(f.combo&&!useCombo)?covqCombo(f.combo):[];
      inner='<input id="'+id+'" type="'+a(f.type||'text')+'"'+(f.step?' step="'+a(f.step)+'"':'')
        +' value="'+a(v)+'" placeholder="'+a(f.placeholder||'')+'"'
        +(useCombo?' data-combo="'+a(f.combo)+'" autocomplete="off"':'')
        +(list.length?' list="'+id+'_dl"':'')+'>';
      if(list.length)inner+='<datalist id="'+id+'_dl">'+list.map(x=>'<option value="'+a(x)+'"></option>').join('')+'</datalist>';
    }
    return '<div class="'+cls+'"><label>'+e(f.label||'')+(f.required?' *':'')+'</label>'+inner+'</div>';
  }
  function covqSpec(key){return COVQ[key]||null}
  function covqFieldList(key,values){
    const spec=covqSpec(key);
    return spec?arr(spec.fields(COVQ_STATE.variant,values||{})):[];
  }
  function covqValues(key){
    const out={};
    covqFieldList(key,{}).forEach(f=>{
      const el=document.getElementById('covq_'+f.id);if(!el)return;
      out[f.id]=f.type==='checkbox'?!!el.checked:(f.type==='file'?[...(el.files||[])]:el.value);
    });
    return out;
  }
  function covqBodyHTML(key,values){
    const spec=covqSpec(key);if(!spec)return '';
    COVQ_STATE.key=key;
    /* Nachgeladene Auswahllisten gehoeren immer zu GENAU einer Maske. */
    if(COVQ_STATE.extraKey!==key){COVQ_STATE.extra=null;COVQ_STATE.extraKey=key}
    /* Einmalige Variantenvorgabe aus covqOpen; sonst startet die Maske bei ihrer ersten Art. */
    if(COVQ_STATE.pending!=null){COVQ_STATE.variant=String(COVQ_STATE.pending);COVQ_STATE.pending=null}
    if(spec.variants){if(!spec.variants.some(v=>v[0]===COVQ_STATE.variant))COVQ_STATE.variant=spec.variants[0][0]}
    else COVQ_STATE.variant='';
    const v=values||{};
    const head=spec.variants?covqFieldHTML({id:'__variant',label:spec.variantLabel||'Art',type:'select',full:true,
      options:spec.variants,value:COVQ_STATE.variant,onchange:'window.__caseOverview.covqVariant(this.value)'}):'';
    /* Fallauswahl ist Pflichtbestandteil JEDER Maske - bewusst der vorhandene Baustein,
       damit quickCaseCtx() unveraendert weiterarbeitet (auch fuer NICHT geoeffnete Faelle). */
    return '<div class="cov-action-form">'+head+quickCaseFieldHTML(false)
      +covqFieldList(key,v).map(covqFieldHTML).join('')
      +(spec.hint?'<div class="cov-followup-origin"><span>'+e(spec.hint)+'</span></div>':'')
      +'<div class="cov-transcript-status" id="covqStatus" style="display:none"></div></div>';
  }
  function covqFootHTML(key){
    const spec=covqSpec(key);if(!spec)return '';
    return (spec.extraButton?'<button class="cov-btn" type="button" onclick="window.__caseOverview.covqExtra(\'' +a(key)+ '\')">'+icon('play')+' '+e(spec.extraButton)+'</button>':'')
      +'<button class="cov-btn" type="button" onclick="window.__caseOverview.covqOpenModule(\'' +a(key)+ '\')">'+icon('folder')+' '+e(spec.moduleLabel||'Im Modul öffnen')+'</button>'
      +(spec.save?'<button id="covqSave" class="cov-btn primary" type="button" onclick="window.__caseOverview.covqSave(\'' +a(key)+ '\')">'+icon('file')+' '+e(spec.saveLabel||'Speichern')+'</button>':'');
  }
  function covqStatus(msg,busy,error){
    const box=document.getElementById('covqStatus');if(!box)return;
    box.style.display=msg?'':'none';box.textContent=msg||'';
    box.classList.toggle('busy',!!busy);box.classList.toggle('error',!!error);
  }
  function covqRerender(key,values){
    const overlay=document.getElementById('covActionOverlay');if(!overlay)return;
    const body=overlay.querySelector('.cov-action-body'),foot=overlay.querySelector('.cov-action-foot');
    if(!body||!foot)return;
    const sel=document.getElementById('covActionCase'),keep=sel?sel.value:'';
    body.innerHTML=covqBodyHTML(key,values||{});
    foot.innerHTML='<button class="cov-btn" type="button" onclick="window.__caseOverview.closeQuick()">Abbrechen</button>'+covqFootHTML(key);
    const sel2=document.getElementById('covActionCase');if(sel2&&keep)sel2.value=keep;
  }
  function covqVariant(v){
    const key=COVQ_STATE.key,keep=covqValues(key);   /* erst lesen, dann umschalten */
    COVQ_STATE.variant=String(v||'');
    covqRerender(key,keep);
  }
  /* Nachladen von Auswahllisten (Fahrzeuge, Fahrer, Konten, Rechnungsnummer) - gleiche Technik
     wie covTargetHydrate: Markup synchron bauen, Liste nachziehen. */
  async function covqHydrate(key){
    const spec=covqSpec(key);if(!spec||typeof spec.hydrate!=='function')return;
    try{
      const patch=await spec.hydrate();
      if(!document.getElementById('covActionOverlay'))return;
      if(COVQ_STATE.key!==key)return;
      COVQ_STATE.extra=patch||null;COVQ_STATE.extraKey=key;
      covqRerender(key,covqValues(key));
    }catch(_e){}
  }
  /* Fallwechsel-Regel wortgleich aus savePlanningEntry: fremder Fall online ueber __withCaseWrite,
     sonst ausdruecklicher Wechsel. Masken, die NICHT in den Fall-Blob schreiben (Rechnung, Fahrt,
     Betreuungsuebersicht, Banking, Kontakt, Kontaktmonitor, Falldoku-Route), setzen blobless:true
     und laufen ohne jeden Fallwechsel. */
  async function covqWithCase(ctx,fn){
    const fremd=String(ctx.id)!==String(currentCaseId());
    if(fremd&&window.__appMode==='online'&&typeof window.__withCaseWrite==='function'){
      let out=null;await window.__withCaseWrite(ctx.id,async()=>{out=await fn()});return out;
    }
    if(!(await activateCaseContext(ctx)))throw new Error('Der ausgewählte Fall konnte nicht geöffnet werden.');
    return await fn();
  }
  async function covqSave(key){
    const spec=covqSpec(key);if(!spec||!spec.save)return;
    if(key==='documentation'||key==='attachment')return saveOverviewDocumentation(()=>{
      const values=covqValues(key),ctx=quickCaseCtx()||Q.context,variant=COVQ_STATE.variant;
      if(!ctx?.id)throw new Error('Bitte einen Fall auswählen.');
      const problem=spec.validate?spec.validate(variant,values,ctx):'';if(problem)throw new Error(problem);
      return {caseId:ctx.id,variant,fields:values,files:arr(values.files)};
    },spec.doneLabel,input=>spec.save(input.variant,input.fields,{id:input.caseId}));
    const values=covqValues(key),ctx=quickCaseCtx()||Q.context;
    if(!ctx||!ctx.id){toastSafe('Bitte einen Fall auswählen.');return}
    const problem=spec.validate?spec.validate(COVQ_STATE.variant,values,ctx):'';
    if(problem){toastSafe(problem);covqStatus(problem,false,true);return}
    const button=document.getElementById('covqSave');if(button)button.disabled=true;
    covqStatus('Wird gespeichert …',true,false);
    try{
      const fingerprint=JSON.stringify([key,COVQ_STATE.variant,ctx.id,values]);
      const run=async()=>{
        const pending=COVQ_STATE.savePending;
        if(pending?.saveFingerprint&&pending.saveFingerprint!==fingerprint)throw new Error('Bitte zuerst den noch ausstehenden Eintrag mit unveränderten Angaben erneut speichern.');
        const created=pending?.saveFingerprint?pending.created:await spec.save(COVQ_STATE.variant,values,ctx);
        if(!spec.blobless&&created!==false&&created!=null){
          COVQ_STATE.savePending={saveFingerprint:fingerprint,created};
          await window.__saveCaseNow?.();
        }
        return created;
      };
      const created=spec.blobless?await run():await covqWithCase(ctx,run);
      if(created===false||created==null)throw new Error('Der Eintrag konnte nicht gespeichert werden.');
      closeQuick();
      toastSafe((spec.doneLabel||'Eintrag')+' in „'+(ctx.label||'Fall')+'“ gespeichert.');
      render();
      await refreshExternal();
    }catch(error){
      console.error(error);
      if(button)button.disabled=false;
      covqStatus(error.message||'Speichern fehlgeschlagen.',false,true);
      toastSafe(error.message||'Der Eintrag konnte nicht gespeichert werden.');
    }
  }
  async function covqExtra(key){
    const spec=covqSpec(key);if(!spec||typeof spec.extra!=='function')return;
    const values=covqValues(key),ctx=quickCaseCtx()||Q.context;
    covqStatus('Wird ausgeführt …',true,false);
    try{
      const msg=spec.extraBlobless?await spec.extra(COVQ_STATE.variant,values,ctx):await covqWithCase(ctx,()=>spec.extra(COVQ_STATE.variant,values,ctx));
      covqStatus(String(msg||'Fertig.'),false,false);
    }catch(error){console.error(error);covqStatus(error.message||'Fehlgeschlagen.',false,true)}
  }
  /* Sekundaerer Weg - unveraendert der bisherige Modulsprung, nur jetzt als Wahl statt als Zwang. */
  async function covqOpenModule(key){
    const spec=covqSpec(key);if(!spec)return;
    const values=covqValues(key),variant=COVQ_STATE.variant;
    const wahl=quickCaseCtx()||Q.context;
    let ctx=wahl;
    if(wahl&&wahl.id){ctx=await ensureSelectedActive(wahl);if(!ctx)return}
    closeQuick();
    try{await spec.open(variant,values,ctx)}
    catch(_e){toastSafe('Das Modul konnte nicht geöffnet werden.')}
  }
  /* Einstieg von aussen (alte Kachel-Aktionen, Posteingang, Dashboard). */
  function covqOpen(type,variant,override){
    COVQ_STATE.pending=String(variant==null?'':variant);
    openQuick(type,override||Q.context||undefined);
  }

  /* Ein Eintrag je Schnellmaske. fields() liefert das Formular, validate() die Fehlermeldung,
     save() ruft AUSSCHLIESSLICH eine kopflose …QuickCreate des Fachmoduls, open() ist der
     unveraenderte Modulsprung als sekundaerer Weg. blobless:true = schreibt nicht in den
     Fall-Blob (Serverroute oder bueroweiter Speicher) und braucht deshalb keinen Fallwechsel. */
  const COVQ={
    /* ---------- A1 Handkasse ---------- */
    cash:{doneLabel:'Buchung',saveLabel:'Buchung speichern',variantLabel:'Art der Buchung',
      moduleLabel:'Handkasse öffnen',
      variants:[['ausgabe','Auszahlung (Ausgabe)'],['einnahme','Einzahlung (Einnahme)']],
      hint:'Die Buchung entsteht erst beim Speichern – kein leerer Eintrag im Kassenbuch.',
      fields:(v,x)=>[
        {id:'date',label:'Datum',type:'date',value:x.date||todayIso(),required:true},
        {id:'amount',label:'Betrag in EUR',type:'number',step:'0.01',value:x.amount||'',required:true},
        {id:'recipient',label:v==='einnahme'?'Einzahler':'Empfänger',value:x.recipient||'',full:true},
        {id:'purpose',label:'Verwendungszweck',value:x.purpose||'',required:true,full:true},
        {id:'category',label:'Kategorie',value:x.category||'',placeholder:'z. B. Taschengeld'}],
      validate:(v,x)=>!text(x.purpose)?'Bitte einen Verwendungszweck angeben.'
        :(!(parseFloat(String(x.amount||'').replace(',','.'))>0)?'Bitte einen Betrag größer als 0 eingeben.':''),
      save:(v,x)=>{
        if(typeof window.__hkQuickCreate!=='function')throw new Error('Die Handkasse ist nicht verfügbar.');
        return window.__hkQuickCreate({date:x.date,type:v,recipient:x.recipient,purpose:x.purpose,category:x.category,amount:x.amount});
      },
      open:()=>{if(typeof window.openHandkasseModal!=='function')throw new Error();window.openHandkasseModal()}},

    /* ---------- A2 Vermoegensaufstellung ---------- */
    asset:{doneLabel:'Position',saveLabel:'Position speichern',variantLabel:'Bereich',
      moduleLabel:'Vermögensaufstellung öffnen',
      variants:[['begin','Anfangsvermögen'],['end','Abschlussvermögen'],['debtsBegin','Schulden zu Beginn'],['debtsEnd','Schulden am Ende']],
      hint:'Schulden bitte möglichst in der Schuldenregulierung erfassen – von dort spiegeln sie schreibgeschützt hierher.',
      fields:(v,x)=>[
        {id:'category',label:/debts/.test(v)?'Schuldenart':'Vermögensart',combo:/debts/.test(v)?'vaDebtCats':'vaAssetCats',value:x.category||'',required:true,full:true},
        {id:'details',label:'Details',value:x.details||'',placeholder:'Kontonummer, Gegenstand …',full:true},
        {id:'institution',label:/debts/.test(v)?'Gläubiger':'Institut',value:x.institution||''},
        {id:'amount',label:'Wert in EUR',type:'number',step:'0.01',value:x.amount||'',required:true}],
      validate:(v,x)=>!text(x.category)?'Bitte eine Kategorie wählen.':(text(x.amount)===''?'Bitte einen Wert eingeben.':''),
      save:(v,x)=>{
        if(typeof window.__vaQuickCreate!=='function')throw new Error('Die Vermögensaufstellung ist nicht verfügbar.');
        return window.__vaQuickCreate(v,{category:x.category,details:x.details,institution:x.institution,amount:x.amount});
      },
      open:()=>{if(typeof window.openVermoegenModal!=='function')throw new Error();window.openVermoegenModal()}},

    /* ---------- A3 Lebensunterhalt ---------- */
    livelihood:{doneLabel:'Eintrag',saveLabel:'Eintrag speichern',variantLabel:'Art',
      moduleLabel:'Lebensunterhalt öffnen',
      variants:[['income','Einnahme'],['expenses','Ausgabe']],
      extraButton:'Leistungen aus Stammdaten laden',
      fields:(v,x)=>[
        {id:'category',label:'Kategorie',combo:v==='income'?'luIncomeCats':'luExpenseCats',value:x.category||'',required:true,full:true},
        {id:'description',label:'Bezeichnung',value:x.description||'',full:true},
        {id:'party',label:v==='income'?'Leistungsträger':'Gläubiger',value:x.party||''},
        {id:'frequency',label:'Frequenz',type:'select',value:x.frequency||'monatlich',
          options:(((window.__suggestionDefaultsV1||{}).freq)||['einmalig','täglich','wöchentlich','14-tägig','monatlich','vierteljährlich','halbjährlich','jährlich'])},
        {id:'monthly',label:'Monatlich in EUR',type:'number',step:'0.01',value:x.monthly||'',required:true}],
      validate:(v,x)=>!text(x.category)?'Bitte eine Kategorie wählen.':(text(x.monthly)===''?'Bitte den monatlichen Betrag eingeben.':''),
      save:(v,x)=>{
        if(typeof window.__luQuickCreate!=='function')throw new Error('Der Lebensunterhalt ist nicht verfügbar.');
        const base={category:x.category,description:x.description,frequency:x.frequency,monthly:x.monthly,total:''};
        if(v==='income')base.provider=x.party;else base.creditor=x.party;
        return window.__luQuickCreate(v,base);
      },
      extra:()=>{
        if(typeof window.__luLoadBenefits!=='function')throw new Error('Die Übernahme ist nicht verfügbar.');
        window.__luLoadBenefits();
        return 'Sozialleistungen aus den Stammdaten übernommen.';
      },
      open:()=>{if(typeof window.openLebensunterhaltModal!=='function')throw new Error();window.openLebensunterhaltModal()}},

    /* ---------- A4 Genehmigungen ---------- */
    approval:{doneLabel:'Genehmigungsvorgang',saveLabel:'Vorgang speichern',variantLabel:'Anlass',
      moduleLabel:'Genehmigungen öffnen',
      variants:[['beantragt','Genehmigung beantragen'],['genehmigt','Entscheidung erfassen']],
      fields:(v,x)=>[
        {id:'date',label:'Antragsdatum',type:'date',value:x.date||todayIso()},
        {id:'category',label:'Art des Geschäfts',combo:'apCats',value:x.category||'',required:true,full:true},
        {id:'matter',label:'Vorgang / Details',type:'textarea',value:x.matter||'',required:true,full:true},
        {id:'wille',label:'Wille der betroffenen Person',type:'select',value:x.wille||'',
          options:[['','ohne Angabe'],'Einwilligung','Widerstand','Beratungsbedarf','Einwilligung nach Beratung','Widerstand nach Beratung']},
        {id:'status',label:'Status',type:'select',value:x.status||v,
          options:[['beabsichtigt','beabsichtigt / Entwurf'],['erwogen','erwogen'],['beantragt','beantragt'],['genehmigt','genehmigt'],['abgelehnt','abgelehnt'],['erledigt','erledigt / vollzogen'],['nicht_erforderlich','nicht erforderlich']]},
        {id:'decisionDate',label:'Beschluss am',type:'date',value:x.decisionDate||''},
        {id:'note',label:'Notiz / rechtliche Einschätzung',type:'textarea',value:x.note||'',full:true}],
      validate:(v,x)=>!text(x.category)?'Bitte die Art des Geschäfts wählen.':(!text(x.matter)?'Bitte den Vorgang beschreiben.':''),
      save:(v,x)=>{
        if(typeof window.__apQuickCreate!=='function')throw new Error('Die Genehmigungen sind nicht verfügbar.');
        return window.__apQuickCreate({date:x.date,category:x.category,matter:x.matter,wille:x.wille,
          status:x.status,decisionDate:x.decisionDate,note:x.note,sourceModule:'case-overview'});
      },
      open:()=>{if(typeof window.openApprovalsModal!=='function')throw new Error();window.openApprovalsModal()}},

    /* ---------- A5 Gesundheit ---------- */
    health:{doneLabel:'Gesundheitseintrag',saveLabel:'Eintrag speichern',variantLabel:'Art des Eintrags',
      moduleLabel:'Gesundheitsübersicht öffnen',
      variants:[['appointments','Arzttermin'],['hospital','Klinik / Pflege'],['procedures','Behandlung / Eingriff'],['diagnoses','Diagnose'],['medications','Medikation']],
      hint:'Termin, Klinik und Eingriff werden automatisch in die Falldokumentation gespiegelt.',
      fields:(v,x)=>{
        if(v==='diagnoses')return [
          {id:'icd',label:'ICD/DSM-Code',value:x.icd||'',placeholder:'z. B. F32.1'},
          {id:'text',label:'Erkrankung',value:x.text||'',required:true,full:true},
          {id:'since',label:'seit',type:'date',value:x.since||''}];
        if(v==='medications')return [
          {id:'name',label:'Medikament',value:x.name||'',required:true,full:true},
          {id:'dose',label:'Dosis / Stärke',value:x.dose||''},
          {id:'schedule',label:'Einnahme',value:x.schedule||'',placeholder:'z. B. 1-0-1'}];
        if(v==='hospital')return [
          {id:'clinic',label:'Klinik',value:x.clinic||'',required:true,full:true},
          {id:'reason',label:'Grund',value:x.reason||'',full:true},
          {id:'from',label:'Aufnahme',type:'date',value:x.from||todayIso(),required:true},
          {id:'to',label:'Entlassung',type:'date',value:x.to||''},
          {id:'note',label:'Notiz',type:'textarea',value:x.note||'',full:true},
          {id:'recommendation',label:'Ärztliche Empfehlung',type:'textarea',value:x.recommendation||'',full:true}];
        if(v==='procedures')return [
          {id:'procedure',label:'Eingriff',value:x.procedure||'',required:true,full:true},
          {id:'doctor',label:'Arzt',value:x.doctor||'',full:true},
          {id:'from',label:'Datum',type:'date',value:x.from||todayIso(),required:true},
          {id:'to',label:'bis (optional)',type:'date',value:x.to||''},
          {id:'note',label:'Notiz',type:'textarea',value:x.note||'',full:true},
          {id:'recommendation',label:'Ärztliche Empfehlung',type:'textarea',value:x.recommendation||'',full:true}];
        return [
          {id:'doctor',label:'Arzt',value:x.doctor||'',required:true,full:true},
          {id:'reason',label:'Anlass',value:x.reason||'',full:true},
          {id:'from',label:'Datum',type:'date',value:x.from||todayIso(),required:true},
          {id:'to',label:'bis (optional)',type:'date',value:x.to||''},
          {id:'note',label:'Notiz',type:'textarea',value:x.note||'',full:true},
          {id:'recommendation',label:'Ärztliche Empfehlung',type:'textarea',value:x.recommendation||'',full:true}];
      },
      validate:(v,x)=>{
        if(v==='diagnoses')return text(x.text)?'':'Bitte die Erkrankung eintragen.';
        if(v==='medications')return text(x.name)?'':'Bitte das Medikament eintragen.';
        if(v==='hospital')return text(x.clinic)?'':'Bitte die Klinik eintragen.';
        if(v==='procedures')return text(x.procedure)?'':'Bitte den Eingriff eintragen.';
        return text(x.doctor)?'':'Bitte den Arzt eintragen.';
      },
      save:(v,x)=>{
        if(typeof window.__hiQuickCreate!=='function')throw new Error('Die Gesundheitsdaten sind nicht verfügbar.');
        if(v==='diagnoses')return window.__hiQuickCreate(v,{icd:x.icd,text:x.text,since:x.since});
        if(v==='medications')return window.__hiQuickCreate(v,{name:x.name,dose:x.dose,schedule:x.schedule});
        const zeit={from:x.from,to:x.to,note:x.note,recommendation:x.recommendation};
        if(v==='hospital')return window.__hiQuickCreate(v,Object.assign({clinic:x.clinic,reason:x.reason},zeit));
        if(v==='procedures')return window.__hiQuickCreate(v,Object.assign({procedure:x.procedure,doctor:x.doctor},zeit));
        return window.__hiQuickCreate('appointments',Object.assign({doctor:x.doctor,reason:x.reason},zeit));
      },
      open:()=>{if(typeof window.openHealthModal!=='function')throw new Error();window.openHealthModal()}},

    /* ---------- A6 Falldokumentation ---------- */
    documentation:{doneLabel:'Dokumentationseintrag',saveLabel:'Eintrag speichern',blobless:true,
      moduleLabel:'Falldokumentation öffnen',
      fields:(v,x)=>[
        {id:'date',label:'Datum',type:'date',value:x.date||todayIso()},
        {id:'contactType',label:'Kontaktart',combo:'doku_contactType',value:x.contactType||'Aktenvermerk / intern'},
        {id:'actorGroup',label:'Akteursgruppe',combo:'doku_actorGroup',value:x.actorGroup||'Büroorganisation / interne Bearbeitung',full:true},
        {id:'actor',label:'Akteursdetails',combo:'doku_actor',value:x.actor||'Betreuungsbüro',full:true},
        {id:'type',label:'Vorgangsart',combo:'doku_type',value:x.type||'Kommunikation & Kontakt',full:true},
        {id:'detail',label:'Vorgangsdetails',combo:'doku_detail',value:x.detail||'',full:true},
        {id:'freeDetail',label:'Was ist geschehen',type:'textarea',value:x.freeDetail||'',required:true,full:true}],
      validate:(v,x)=>text(x.freeDetail)?'':'Bitte beschreiben, was geschehen ist.',
      save:(v,x,ctx)=>{
        if(typeof window.__dokuQuickCreateEntry!=='function')throw new Error('Die Falldokumentation ist nicht verfügbar.');
        return window.__dokuQuickCreateEntry({caseId:ctx.id,files:[],fields:{date:x.date,contactType:x.contactType,
          actorGroup:x.actorGroup,actor:x.actor,type:x.type,detail:x.detail,freeDetail:x.freeDetail}});
      },
      open:()=>{if(typeof window.openDocumentationView!=='function')throw new Error();window.openDocumentationView()}},

    /* ---------- A7 Anlage ---------- */
    attachment:{doneLabel:'Anlage',saveLabel:'Anlage speichern',blobless:true,
      moduleLabel:'Falldokumentation öffnen',variantLabel:'Art der Anlage',
      variants:[['image','Foto oder Bild'],['document','PDF oder Office-Dokument'],['media','Audio oder Video']],
      hint:'Die Datei wird als Anlage eines neuen Dokumentationseintrags gespeichert.',
      fields:(v,x)=>[
        {id:'files',label:'Datei(en)',type:'file',multiple:true,full:true,required:true,
          accept:v==='image'?'image/*':(v==='media'?'audio/*,video/*':'.pdf,.doc,.docx,.odt,.xls,.xlsx,.ods,.ppt,.pptx,.txt,.rtf')},
        {id:'date',label:'Datum',type:'date',value:x.date||todayIso()},
        {id:'detail',label:'Kurzbezeichnung',value:x.detail||'',full:true,placeholder:'z. B. Bescheid Sozialamt vom 12.03.'},
        {id:'freeDetail',label:'Beschreibung',type:'textarea',value:x.freeDetail||'',full:true}],
      validate:(v,x)=>(arr(x.files).length?'':'Bitte mindestens eine Datei auswählen.'),
      save:(v,x,ctx)=>{
        if(typeof window.__dokuQuickCreateEntry!=='function')throw new Error('Die Falldokumentation ist nicht verfügbar.');
        return window.__dokuQuickCreateEntry({caseId:ctx.id,files:arr(x.files),fields:{
          date:x.date,detail:x.detail||'Anlage hinzugefügt',freeDetail:x.freeDetail||'Anlage zur Fallakte genommen.',
          type:'Kommunikation & Kontakt',contactType:'Aktenvermerk / intern'}});
      },
      open:()=>{if(typeof window.openDocumentationView!=='function')throw new Error();window.openDocumentationView()}},

    /* ---------- A9 Fahrt ---------- */
    mileage:{doneLabel:'Fahrt',saveLabel:'Fahrt speichern',blobless:true,moduleLabel:'Fahrtenbuch öffnen',
      extraButton:'Entfernung berechnen',extraBlobless:true,
      hydrate:async()=>(typeof window.__mileageQuickLists==='function'?await window.__mileageQuickLists():{vehicles:[],drivers:[]}),
      fields:(v,x)=>{
        const ex=COVQ_STATE.extra||{},veh=arr(ex.vehicles),drv=arr(ex.drivers);
        return [
          {id:'vehicleId',label:'Fahrzeug',type:'select',required:true,value:x.vehicleId||'',
            options:veh.length?veh.map(o=>[o.id,(o.kennzeichen||o.herstellerModell||'Fahrzeug')]):[['','(wird geladen …)']]},
          {id:'fahrerUserId',label:'Fahrer',type:'select',value:x.fahrerUserId||'',
            options:[['','— nicht zugeordnet —']].concat(drv.map(o=>[o.id,(o.name||'Fahrer')]))},
          {id:'datum',label:'Datum',type:'date',value:x.datum||todayIso(),required:true},
          {id:'fahranlass',label:'Fahranlass',value:x.fahranlass||'',full:true,placeholder:'z. B. Hausbesuch'},
          {id:'startAdresse',label:'Startadresse',value:x.startAdresse||'',full:true},
          {id:'zielAdresse',label:'Zieladresse',value:x.zielAdresse||'',full:true},
          {id:'kilometer',label:'Strecke in km',type:'number',step:'0.1',value:x.kilometer||'',required:true}];
      },
      validate:(v,x)=>!text(x.vehicleId)?'Bitte ein Fahrzeug wählen (im Fahrtenbuch anlegen).'
        :(!text(x.datum)?'Bitte das Datum angeben.'
        :(!(parseFloat(String(x.kilometer||'').replace(',','.'))>0)?'Bitte die gefahrenen Kilometer eintragen.':'')),
      extra:async(v,x)=>{
        if(typeof window.__mileageDistanceKm!=='function')throw new Error('Die Entfernungsberechnung ist nicht verfügbar.');
        const km=await window.__mileageDistanceKm(x.startAdresse,x.zielAdresse);
        const el=document.getElementById('covq_kilometer');if(el&&km)el.value=km;
        return km?('Entfernung übernommen: '+km+' km.'):'Es konnte keine Entfernung ermittelt werden.';
      },
      save:(v,x,ctx)=>{
        if(typeof window.__mileageQuickCreate!=='function')throw new Error('Das Fahrtenbuch ist nicht verfügbar.');
        return window.__mileageQuickCreate({vehicleId:x.vehicleId,datum:x.datum,fahrerUserId:x.fahrerUserId,
          fahranlass:x.fahranlass,caseLabel:ctx.label||'',startAdresse:x.startAdresse,zielAdresse:x.zielAdresse,kilometer:x.kilometer});
      },
      open:async()=>{if(typeof window.openMileageModal!=='function')throw new Error();await window.openMileageModal()}},

    /* ---------- A10 Ausgangsrechnung ---------- */
    remuneration:{doneLabel:'Ausgangsrechnung',saveLabel:'Rechnung anlegen',blobless:true,
      moduleLabel:'Rechnungen öffnen',
      hint:'Der Vergütungsantrag selbst bleibt im Editor – hier entsteht nur die Ausgangsrechnung.',
      hydrate:async()=>({reNummer:(typeof window.__invoiceNextNumber==='function'?await window.__invoiceNextNumber():'')}),
      fields:(v,x)=>[
        {id:'reDatum',label:'Rechnungsdatum',type:'date',value:x.reDatum||todayIso()},
        {id:'reNummer',label:'Rechnungsnummer',value:x.reNummer||(COVQ_STATE.extra&&COVQ_STATE.extra.reNummer)||'',required:true},
        {id:'empfaenger',label:'Rechnungsempfänger',value:x.empfaenger||'',full:true,placeholder:'Landeskasse oder betreute Person'},
        {id:'rechnungszeitraum',label:'Rechnungszeitraum',value:x.rechnungszeitraum||'',full:true},
        {id:'summe',label:'Summe in EUR',type:'number',step:'0.01',value:x.summe||'',required:true},
        {id:'verwendungszweck',label:'Verwendungszweck',value:x.verwendungszweck||'',full:true}],
      validate:(v,x)=>!text(x.reNummer)?'Bitte eine Rechnungsnummer angeben.':(text(x.summe)===''?'Bitte die Summe eintragen.':''),
      save:(v,x,ctx)=>{
        if(typeof window.__invoiceQuickCreate!=='function')throw new Error('Die Ausgangsrechnungen sind nicht verfügbar.');
        /* ctx.id lag hier immer schon vor und wurde bisher weggeworfen - siehe COVQ.documentation,
           die sie als caseId weiterreicht. reportId:'remuneration' benennt die Dokumentart, aus
           der die Rechnung stammt; der Antrag selbst bleibt dabei unberuehrt im Editor. */
        return window.__invoiceQuickCreate({reDatum:x.reDatum,reNummer:x.reNummer,empfaenger:x.empfaenger,
          rechnungszeitraum:x.rechnungszeitraum,summe:x.summe,verwendungszweck:x.verwendungszweck,
          caseLabel:ctx.label||'',caseId:ctx.id||'',reportId:'remuneration'});
      },
      open:async()=>{if(typeof window.openInvoiceModal!=='function')throw new Error();await window.openInvoiceModal()}},

    /* ---------- A11 Ueberweisung (fallbezogener Zahlungsentwurf im Banking) ---------- */
    /* V1.59.2 (Nachtrags-Audit N2a): caseDependent fehlte - die Maske wurde nach einem Fallwechsel
       IM DIALOG nicht neu gebaut. Gemessen: "Von Konto" blieb beim alten Fall, gespeichert wurde
       trotzdem mit sourceRef des NEUEN Falls (COVQ.debt hatte die Marke bereits). */
    transfer:{doneLabel:'Zahlungsentwurf',saveLabel:'Zahlungsentwurf anlegen',blobless:true,caseDependent:true,
      moduleLabel:'Banking öffnen',
      hint:'Der Entwurf landet in der Auftragsliste des Bankings und wird dort freigegeben und eingereicht.',
      hydrate:async()=>{
        try{
          if(window.__demoModus&&window.__bankDemoApi){const d=await window.__bankDemoApi('GET','/api/bank/accounts')||{};return {accounts:arr(d.accounts)};}
          const res=await fetch('/api/bank/accounts',{credentials:'same-origin'});
          if(!res.ok)return {accounts:[]};
          const out=await res.json();
          return {accounts:arr(out&&out.accounts)};
        }catch(_e){return {accounts:[]}}
      },
      fields:(v,x)=>{
        const ex=COVQ_STATE.extra||{};
        /* V1.59.2 (Nachtrags-Audit N2b): /api/bank/accounts liefert ALLE fuer die Nutzerin
           sichtbaren Konten - auch die FREMDER Klienten (server/routes/bank.js /accounts liefert
           caseId/caseLabel gleich mit). Serverseitig leitet createOrder die case_id aus der
           Konto-IBAN ab: ein fremdes Konto haengt den Auftrag an den FREMDEN Fall, waehrend Toast
           und sourceRef den hier gewaehlten Fall nennen - die Meldung war aktiv irrefuehrend.
           Gemessen stand das Girokonto eines anderen Klienten in der Liste. Deshalb: Konten
           fremder Faelle gar nicht erst anbieten; fallfreie Konten (Buerokonto) nur ausdruecklich
           beschriftet und nie an erster Stelle, damit der Browser sie nicht still vorauswaehlt. */
        const ctxV1592=quickCaseCtx()||{};
        const fallIdV1592=String(ctxV1592.id||'');
        const konten=arr(ex.accounts).filter(k=>k&&k.iban);
        const eigenV1592=fallIdV1592?konten.filter(k=>String(k.caseId||'')===fallIdV1592):[];
        const fremdV1592=konten.filter(k=>text(k.caseId)&&String(k.caseId||'')!==fallIdV1592);
        const freiV1592=konten.filter(k=>!text(k.caseId));
        const fall=arr((ctxV1592.data||{}).banks).filter(b=>b&&b.iban);
        const beschriftungV1592=(k)=>((k.name||k.bezeichnung||'Konto')+' · '+String(k.iban));
        let quelle=eigenV1592.length
          ?eigenV1592.map(k=>[String(k.iban),beschriftungV1592(k)])
          :fall.map(b=>[String(b.iban),((b.bankName||b.institution||'Konto')+' · '+String(b.iban))]);
        if(freiV1592.length)quelle=quelle.concat(freiV1592.map(k=>[String(k.iban),beschriftungV1592(k)+' – Büro-/fallfreies Konto']));
        if(!quelle.length)quelle=[['','(kein Bankkonto dieses Falls verfügbar'+(fremdV1592.length?'; Konten anderer Fälle werden bewusst nicht angeboten':'')+')']];
        else if(!eigenV1592.length&&!fall.length)quelle=[['','(kein Konto dieses Falls – bitte bewusst wählen)']].concat(quelle);
        return [
          {id:'kontoIban',label:'Von Konto',type:'select',required:true,full:true,value:x.kontoIban||'',
            options:quelle.length?quelle:[['','(kein Bankkonto verfügbar)']]},
          {id:'empfaengerName',label:'Empfänger',value:x.empfaengerName||'',required:true,full:true},
          {id:'empfaengerIban',label:'Empfänger-IBAN',value:x.empfaengerIban||'',required:true,full:true},
          {id:'betrag',label:'Betrag in EUR',type:'number',step:'0.01',value:x.betrag||'',required:true},
          {id:'termin',label:'Ausführung am',type:'date',value:x.termin||todayIso()},
          {id:'zweck',label:'Verwendungszweck',value:x.zweck||'',required:true,full:true}];
      },
      validate:(v,x)=>!text(x.kontoIban)?'Bitte ein Bankkonto wählen.'
        :(!text(x.empfaengerName)?'Bitte den Empfänger angeben.'
        :(!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(String(x.empfaengerIban||'').replace(/\s+/g,'').toUpperCase())?'Bitte eine gültige IBAN eingeben.'
        :(!(parseFloat(String(x.betrag||'').replace(',','.'))>0)?'Bitte einen Betrag größer als 0 eingeben.'
        :(!text(x.zweck)?'Bitte einen Verwendungszweck angeben.':'')))),
      save:async(v,x,ctx)=>{
        /* Das Banken-Modul stammt vom Nutzer und wird nicht angefasst - die Route wird direkt
           gerufen, mit exakt dem Payload aus A.paySpeichern. */
        const body={kontoIban:x.kontoIban,empfaengerName:x.empfaengerName,
          empfaengerIban:String(x.empfaengerIban||'').replace(/\s+/g,'').toUpperCase(),empfaengerBic:'',
          betragCents:Math.round(parseFloat(String(x.betrag).replace(',','.'))*100),
          zweck:x.zweck,termin:x.termin,source:'case-overview',sourceRef:String(ctx.id||'')};
        if(window.__demoModus&&window.__bankDemoApi)return await window.__bankDemoApi('POST','/api/bank/orders',body);
        const res=await fetch('/api/bank/orders',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
        if(!res.ok){let m='Zahlungsentwurf konnte nicht angelegt werden.';try{m=(await res.json()).error||m}catch(_e){}throw new Error(m)}
        return await res.json();
      },
      open:()=>{if(typeof window.openBankingModal!=='function')throw new Error();window.openBankingModal()}},

    /* ---------- A12 Umsaetze abrufen (Vorgang, kein Datensatz) ---------- */
    banking:{doneLabel:'',moduleLabel:'Banking öffnen',blobless:true,save:null,
      extraButton:'Umsätze jetzt abrufen',extraBlobless:true,
      hint:'Der Abruf läuft hier im Dialog – die Übersicht mit Salden und Aufträgen bleibt im Modul.',
      fields:(v,x)=>[{id:'days',label:'Zeitraum',type:'select',full:true,value:x.days||'30',
        options:[['7','letzte 7 Tage'],['30','letzte 30 Tage'],['90','letzte 90 Tage'],['365','letztes Jahr']]}],
      extra:async(v,x)=>{
        if(window.__demoModus&&window.__bankDemoApi){const dOut=await window.__bankDemoApi('POST','/api/bank/sync',{days:Number(x.days)||30});return (((dOut&&(dOut.neu||dOut.count))||0)+' neue Umsätze übernommen.');}
        const res=await fetch('/api/bank/sync',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({days:Number(x.days)||30})});
        if(!res.ok){let m='Der Abruf ist fehlgeschlagen.';try{m=(await res.json()).error||m}catch(_e){}throw new Error(m)}
        const out=await res.json();
        return (((out&&(out.neu||out.count))||0)+' neue Umsätze übernommen.');
      },
      open:()=>{if(typeof window.openBankingModal!=='function')throw new Error();window.openBankingModal()}},

    /* ---------- A13 Kontakt / Kontaktmonitor ---------- */
    contact:{doneLabel:'Kontakt',saveLabel:'Speichern',blobless:true,moduleLabel:'Adressbuch öffnen',
      variantLabel:'Was soll erfasst werden?',
      variants:[['contact','Kontakt anlegen'],['monitor','Persönlichen Kontakt dokumentieren (§ 1863)']],
      fields:(v,x)=>v==='monitor'?[
        {id:'kmDate',label:'Datum',type:'date',value:x.kmDate||todayIso(),required:true},
        {id:'kmArt',label:'Art des Kontakts',type:'select',full:true,value:x.kmArt||'',
          options:(typeof window.__kmArtenList==='function'?window.__kmArtenList():['Hausbesuch','Persönliches Gespräch','Besuch in der Einrichtung','Telefonischer Kontakt','Angehörigen-/Betreuungsgespräch','Helferkonferenz / Fallbesprechung'])},
        {id:'kmNote',label:'Notiz für den Betreuungsverlauf',type:'textarea',value:x.kmNote||'',full:true}]:[
        {id:'_category',label:'Kategorie',type:'select',required:true,full:true,value:x._category||'',
          options:(typeof ADDRESSBOOK_CATEGORIES!=='undefined'?ADDRESSBOOK_CATEGORIES.map(c=>[c.id,c.label]):[])},
        {id:'role',label:'Rolle',combo:'ab_role',value:x.role||''},
        {id:'firstName',label:'Vorname',value:x.firstName||''},
        {id:'lastName',label:'Nachname',value:x.lastName||''},
        {id:'institution',label:'Institution',value:x.institution||'',full:true},
        {id:'phone',label:'Telefon',value:x.phone||''},
        {id:'email',label:'E-Mail',type:'email',value:x.email||''}],
      validate:(v,x)=>v==='monitor'?(text(x.kmArt)?'':'Bitte die Art des Kontakts wählen.')
        :((text(x.lastName)||text(x.institution))?'':'Bitte Nachname oder Institution angeben.'),
      save:(v,x,ctx)=>{
        if(v==='monitor'){
          if(typeof window.__kmLogContact!=='function')throw new Error('Der Kontaktmonitor ist nicht verfügbar.');
          return Promise.resolve(window.__kmLogContact(ctx.id,ctx.label||'',x.kmDate,x.kmArt,x.kmNote)).then(()=>true);
        }
        if(typeof window.__abQuickCreateContact!=='function')throw new Error('Das Adressbuch ist nicht verfügbar.');
        return window.__abQuickCreateContact(ctx.id,{_category:x._category,role:x.role,firstName:x.firstName,
          lastName:x.lastName,institution:x.institution,phone:x.phone,email:x.email});
      },
      open:async(v)=>{
        if(v==='monitor'){
          if(typeof window.openKontaktMonitor!=='function')throw new Error();
          await window.openKontaktMonitor();
          return;
        }
        if(typeof window.showImportedAddressbook!=='function')throw new Error();
        window.showImportedAddressbook();
      }},

    /* ---------- A14 Betreuungsuebersicht ---------- */
    caseSummary:{doneLabel:'Meldeangabe',saveLabel:'Angaben speichern',blobless:true,
      moduleLabel:'Gesamtübersicht öffnen',
      hint:'Gericht, Aktenzeichen, Name und Beginn kommen aus den Stammdaten und werden hier nicht doppelt geführt.',
      fields:(v,x)=>[
        {id:'periodStart',label:'Meldezeitraum ab',type:'date',value:x.periodStart||'',required:true},
        {id:'aenderungsart',label:'Änderungsart',type:'select',full:true,value:x.aenderungsart||'',
          options:(typeof AENDERUNGSART_OPTIONS!=='undefined'?AENDERUNGSART_OPTIONS.map(o=>[o,o||'—'])
            :[['','—'],['Neuaufnahme','Neuaufnahme'],['Abgabe','Abgabe'],['Aufhebung','Aufhebung'],['Betreuerwechsel','Betreuerwechsel']])},
        {id:'uebergabeAn',label:'Übergabe an',value:x.uebergabeAn||'',full:true}],
      validate:(v,x)=>text(x.periodStart)?'':'Bitte den Meldezeitraum angeben.',
      save:(v,x,ctx)=>{
        if(typeof window.__buSaveValues!=='function')throw new Error('Die Betreuungsübersicht ist nicht verfügbar.');
        return window.__buSaveValues({caseId:ctx.id,periodStart:x.periodStart,aenderungsart:x.aenderungsart,uebergabeAn:x.uebergabeAn});
      },
      open:()=>{if(typeof window.openBetreuungsuebersichtModal!=='function')throw new Error();window.openBetreuungsuebersichtModal()}},

    /* ---------- A15 Dokument (Kurzentwurf Freidokument) ---------- */
    document:{doneLabel:'Dokumententwurf',saveLabel:'Entwurf speichern',moduleLabel:'Im Editor öffnen',
      hint:'Formatierung, KI-Bausteine, Anlagen, PDF und Versand bleiben dem Editor vorbehalten.',
      fields:(v,x)=>[
        {id:'free_subject',label:'Betreff',value:x.free_subject||'',full:true},
        {id:'free_reference',label:'Betreff des Schreibens',value:x.free_reference||'',full:true},
        {id:'free_text',label:'Dokumenttext',type:'textarea',value:x.free_text||'',required:true,full:true}],
      validate:(v,x)=>text(x.free_text)?'':'Bitte einen Dokumenttext eingeben.',
      save:(v,x)=>{
        covqSeedFreeDocument(x.free_subject,x.free_reference,x.free_text);
        return true;
      },
      open:(v,x)=>{
        covqSeedFreeDocument(x.free_subject,x.free_reference,x.free_text);
        if(typeof enterWorkspace==='function')enterWorkspace();   /* fehlte im bisherigen Weg */
        if(typeof closeModal==='function')closeModal();
        const fn=window.openReport||(typeof openReport==='function'?openReport:null);
        if(typeof fn!=='function')throw new Error();
        fn('free_document');
      }},

    /* ---------- A16 Schuldenregulierung ---------- */
    debt:{doneLabel:'Schuldeneintrag',saveLabel:'Speichern',variantLabel:'Was soll erfasst werden?',
      moduleLabel:'Schuldenregulierung öffnen',caseDependent:true,
      variants:[['forderung','Forderung anlegen'],['zahlung','Zahlung erfassen']],
      hint:'Forderungshöhe und Restschuld spiegeln sich von hier schreibgeschützt in Vermögensaufstellung und Lebensunterhalt; bar geleistete Zahlungen zusätzlich in die Handkasse.',
      fields:(v,x)=>{
        if(v==='zahlung'){
          /* Forderungsliste des im Dialog GEWAEHLTEN Falls - auch eines nicht geoeffneten:
             ctx.data ist dessen Stammdaten-Blob (gleiche Quelle wie COVQ.transfer bei den Konten). */
          const debts=arr(((quickCaseCtx()||{}).data||{}).schuldenregulierung).filter(Boolean);
          return [
            {id:'debtId',label:'Forderung',type:'select',required:true,full:true,value:x.debtId||'',
              options:debts.length?debts.map(d=>[String(d.id),((d.glaeubiger||'(ohne Gläubiger)')+(d.aktenzeichen?(' · '+d.aktenzeichen):''))]):[['','(keine Forderung erfasst)']]},
            {id:'datum',label:'Datum',type:'date',value:x.datum||todayIso(),required:true},
            {id:'betrag',label:'Betrag in EUR',type:'number',step:'0.01',value:x.betrag||'',required:true},
            {id:'hinweis',label:'Hinweis',value:x.hinweis||'',full:true,placeholder:'z. B. Einmalzahlung'},
            {id:'ausHandkasse',label:'Aus der Handkasse',type:'checkbox',value:!!x.ausHandkasse,
              hint:'bar geleistet – wird als Ausgabe in die Handkasse gebucht (Überweisungen nicht ankreuzen)'}];
        }
        return [
          {id:'glaeubiger',label:'Inkasso / Gläubiger',value:x.glaeubiger||'',required:true,full:true},
          {id:'kategorie',label:'Schuldenart / Kategorie',combo:'vaDebtCats',value:x.kategorie||'',full:true},
          {id:'aktenzeichen',label:'Aktenzeichen',value:x.aktenzeichen||''},
          {id:'forderungsbeginn',label:'Forderungsbeginn',type:'date',value:x.forderungsbeginn||''},
          {id:'hauptforderung',label:'Hauptforderung in EUR',type:'number',step:'0.01',value:x.hauptforderung||'',required:true},
          {id:'mahnkosten',label:'Mahnkosten in EUR',type:'number',step:'0.01',value:x.mahnkosten||''},
          {id:'bearbeitungskosten',label:'Bearbeitungskosten in EUR',type:'number',step:'0.01',value:x.bearbeitungskosten||''},
          {id:'prozesskosten',label:'Prozesskosten in EUR',type:'number',step:'0.01',value:x.prozesskosten||''},
          {id:'basisGezahlt',label:'Basis bereits gezahlt in EUR',type:'number',step:'0.01',value:x.basisGezahlt||''},
          {id:'ratenhoehe',label:'Rate in EUR',type:'number',step:'0.01',value:x.ratenhoehe||''},
          {id:'ratenintervall',label:'Intervall',type:'select',value:x.ratenintervall||'monatlich',
            options:(arr(window.__srIntervals).length?window.__srIntervals:[['monatlich','monatlich']])},
          {id:'status',label:'Status',type:'select',value:x.status||'offen',
            options:(arr(window.__srStatus).length?window.__srStatus:[['offen','Offen']])},
          {id:'kontoinhaber',label:'Kontoinhaber (Zahlungsempfänger)',value:x.kontoinhaber||'',full:true},
          {id:'iban',label:'IBAN',value:x.iban||''},
          {id:'bic',label:'BIC',value:x.bic||''},
          {id:'bank',label:'Bank',value:x.bank||''},
          {id:'verwendungszweck',label:'Verwendungszweck',value:x.verwendungszweck||'',full:true},
          {id:'notizen',label:'Notizen',type:'textarea',value:x.notizen||'',full:true}];
      },
      validate:(v,x)=>{
        if(v==='zahlung')return !text(x.debtId)?'Bitte die Forderung wählen – dafür muss im Fall mindestens eine Forderung erfasst sein.'
          :(!(parseFloat(String(x.betrag||'').replace(',','.'))>0)?'Bitte einen Betrag größer als 0 eingeben.':'');
        return !text(x.glaeubiger)?'Bitte den Gläubiger angeben.'
          :(!(parseFloat(String(x.hauptforderung||'').replace(',','.'))>0)?'Bitte die Hauptforderung eingeben.':'');
      },
      save:(v,x)=>{
        if(v==='zahlung'){
          if(typeof window.__srQuickPayment!=='function')throw new Error('Die Schuldenregulierung ist nicht verfügbar.');
          return window.__srQuickPayment(x.debtId,{datum:x.datum,betrag:x.betrag,hinweis:x.hinweis,ausHandkasse:x.ausHandkasse});
        }
        if(typeof window.__srQuickCreate!=='function')throw new Error('Die Schuldenregulierung ist nicht verfügbar.');
        return window.__srQuickCreate({glaeubiger:x.glaeubiger,kategorie:x.kategorie,aktenzeichen:x.aktenzeichen,
          forderungsbeginn:x.forderungsbeginn,hauptforderung:x.hauptforderung,mahnkosten:x.mahnkosten,
          bearbeitungskosten:x.bearbeitungskosten,prozesskosten:x.prozesskosten,basisGezahlt:x.basisGezahlt,
          ratenhoehe:x.ratenhoehe,ratenintervall:x.ratenintervall,status:x.status,
          verwendungszweck:x.verwendungszweck,notizen:x.notizen,
          bankverbindung:{kontoinhaber:x.kontoinhaber,iban:x.iban,bic:x.bic,bank:x.bank}});
      },
      open:()=>{if(typeof window.openSchuldenModal!=='function')throw new Error();window.openSchuldenModal()}}
  };
  /* Ein Schreibweg fuer Speichern UND Editor-Sprung - sonst driften beide auseinander. */
  function covqSeedFreeDocument(subject,reference,body){
    if(typeof ensureState==='function')ensureState();
    if(typeof seedReport==='function')seedReport('free_document');
    if(typeof setReportValue!=='function')throw new Error('Der Dokumenteneditor ist nicht verfügbar.');
    setReportValue('free_document','free_subject',subject||'','manual',true,false);
    setReportValue('free_document','free_reference',reference||'','manual',true,false);
    setReportValue('free_document','free_text',body||'','manual',true,false);
  }
  function quickRun(action){
    /* Dialog NICHT schließen: der Recorder zeichnet in denselben Dialog (Kopf + Fußzeile
       bleiben stehen). Vorher zerstörte closeQuick() den Rahmen, und renderRecorder fiel
       jedes Mal auf das alte Vollbild-Modal zurück (Nutzerfund 2026-07-26). */
    if(action==='recordMemo')return openRecorder();
    if(action==='attachImage')return covqOpen('attachment','image');
    if(action==='attachDocument')return covqOpen('attachment','document');
    if(action==='attachMedia')return covqOpen('attachment','media');
    if(action==='transcribe')return startTranscript()
    if(action.startsWith('planning:'))return quickPlanning(action.split(':')[1]);
    if(action==='mileageNew')return covqOpen('mileage','');
    if(action==='mileageOpen')return quickMileageAction(false);
    if(action==='bankingOpen')return quickBanking('open');
    if(action==='bankingSync')return covqOpen('banking','');
    if(action==='remunerationReport')return quickRemuneration('report');
    if(action==='remunerationDeadlines')return quickRemuneration('deadlines');
    if(action==='invoiceNew')return covqOpen('remuneration','');
    if(action==='invoiceOpen')return quickRemuneration('open');
    if(action==='caseDocumentationOpen')return covqOpen('documentation','');
    if(action==='caseSummaryOpen')return covqOpen('caseSummary','');
    if(action==='reportsOpen')return quickMore('reports');
    if(action==='caseChronicleOpen')return quickMore('chronicle');
    if(action.startsWith('report:'))return quickReport(action.split(':')[1]);
    if(action==='healthAppointment')return covqOpen('health','appointments');
    if(action==='healthDiagnosis')return covqOpen('health','diagnoses');
    if(action==='healthMedication')return covqOpen('health','medications');
    if(action==='healthProcedure')return covqOpen('health','procedures');
    if(action==='healthHospital')return covqOpen('health','hospital');
    if(action==='healthOverview')return quickHealth('');
    if(action==='abilityOpen')return quickFaehigkeiten();
    if(action==='housingOpen')return quickWohnen();
    if(action==='livelihoodIncome')return covqOpen('livelihood','income');
    if(action==='livelihoodExpense')return covqOpen('livelihood','expenses');
    if(action==='livelihoodBenefits')return quickLivelihood('benefits');
    if(action==='livelihoodOverview')return quickLivelihood('');
    if(action==='debtNew')return covqOpen('debt','forderung');
    if(action==='debtAnalyze')return quickDebt('analyze');
    if(action==='debtPayment')return covqOpen('debt','zahlung');
    if(action==='debtOverview')return quickDebt('');
    if(action==='approvalRequest')return covqOpen('approval','beantragt');
    if(action==='approvalDecision')return covqOpen('approval','genehmigt');
    if(action==='approvalOpen')return quickApproval('open');
    if(action==='cashWithdrawal')return covqOpen('cash','ausgabe');
    if(action==='cashDeposit')return covqOpen('cash','einnahme');
    if(action==='cashOpen')return quickCash('open');
    if(action==='assetBegin')return covqOpen('asset','begin');
    if(action==='assetDebt')return covqOpen('asset','debtsBegin');
    if(action==='assetEnd')return covqOpen('asset','end');
    if(action==='assetOpen')return quickAsset('');
    if(action==='transferNew')return covqOpen('transfer','');
    if(action==='transferOpen')return quickTransfer(false);
    if(action==='mailCompose'){
      /* Nutzerwunsch 2026-07-26: „E-Mail schreiben" oeffnet den vorhandenen Pop-out-Editor in einem
         EIGENEN Browserfenster. Das Fenster MUSS synchron im Klick-Stack aufgehen, sonst greift der
         Popup-Blocker (Safari) - der Editor wird danach asynchron hineingeschrieben (gleiche Technik
         wie __dok.perMail). Ohne den Mail-Baustein bleibt der bisherige Weg (Mail-Modul) uebrig. */
      let __covMailPopWin=null;
      if(typeof window.__mxQuickCompose==='function'){
        try{__covMailPopWin=window.open('','','width=900,height=800')}catch(_e){__covMailPopWin=null}
        if(!__covMailPopWin){closeQuick();toastSafe('Das Pop-up-Fenster wurde blockiert. Bitte Pop-ups für diese Seite erlauben.');return}
      }
      return quickCommunication('mail',__covMailPopWin);
    }
    if(action==='inboxOpen')return quickCommunication('inbox');
    if(action==='contactNew')return covqOpen('contact','contact');
    if(action==='contactMonitor')return covqOpen('contact','monitor');
    if(action==='addressbookOpen')return quickContact('addressbook');
    if(action==='documentNew')return covqOpen('document','');
    if(action==='documentFolder')return quickDocument('folder');
    if(action==='caseIntake')return quickCasecycle('intake');
    if(action==='caseOuttake')return quickCasecycle('outtake');
  }
  /* ===== Wiedervorlagen: eigenes mobiles Modulpaket mit Ursprung ===== */
  const followMobile={segment:'due',query:'',searchOpen:false,due:'all',priority:'all',origin:'all',selected:null,scroll:0,guard:null,busy:false};
  function followMobileActive(){return document.documentElement.classList.contains('mobile-online-active')&&!!window.__mobileUI}
  function followMobileItems(){return allItemsForContexts(caseContexts()).filter(it=>it.kind==='follow')}
  function followMobileFilter(items,filter={...followMobile,caseId:S.caseId}){
    const today=todayIso(),week=isoPlusDays(today,7),q=text(filter.query).toLocaleLowerCase('de');
    return items.filter(it=>{
      const done=it.status==='done',date=it.date,raw=it.raw||{};
      if(filter.caseId!==ALL_CASES&&String(it.caseId)!==String(filter.caseId))return false;
      if(filter.segment==='due'&&(done||!date||date>today)||filter.segment==='planned'&&(done||(date&&date<=today))||filter.segment==='done'&&!done)return false;
      if(filter.due==='today'&&date!==today||filter.due==='overdue'&&(!date||date>=today||done)||filter.due==='next7'&&(!date||date<today||date>week))return false;
      if(filter.priority!=='all'&&(raw.priority||it.prio||'normal')!==filter.priority)return false;
      if(filter.origin!=='all'&&followupSourceLabel(raw)!==filter.origin)return false;
      return !q||[it.title,it.body,it.caseLabel,followupSourceLabel(raw)].join(' ').toLocaleLowerCase('de').includes(q);
    }).sort((a,b)=>text(a.date||'9999').localeCompare(text(b.date||'9999')));
  }
  function followMobileRender(){
    if(document.getElementById('covActionOverlay')||document.querySelector('[data-mobile-chat-layer]'))return;
    if(followMobile.selected){const selected=followMobileItems().find(it=>it.id===followMobile.selected);if(selected)return followMobileDetail(selected);followMobile.selected=null}
    followMobileList();
  }
  function followMobileList(){
    const ui=window.__mobileUI;followMobile.selected=null;
    const rows=ui.node('div','mobile-module-rows cov-follow-list');
    const view=ui.mount('followups',ui.createView({kind:'list',title:'Wiedervorlagen',subtitle:S.caseId===ALL_CASES?'Alle Fälle':viewCaseName(),onBack:()=>window.__caseOverview.setMobileTab('list'),body:rows,actions:[
      {label:'Wiedervorlagen durchsuchen',icon:'search',iconOnly:true,onClick:()=>{followMobile.searchOpen=!followMobile.searchOpen;followMobileList();document.getElementById('followMobileSearch')?.focus()}},
      {label:'Wiedervorlagen filtern',icon:'filter',iconOnly:true,onClick:followMobileFilterSheet},
      {label:'Weitere Wiedervorlagenaktionen',icon:'more',iconOnly:true,onClick:followMobileMore}
    ]}),'cov-shell follow-mobile-view');view.root.dataset.mobileTab='followups';
    const controls=ui.node('div','mobile-module-controls');view.header.after(controls);
    if(followMobile.searchOpen||followMobile.query){const search=ui.node('div','mobile-module-search'),input=ui.node('input');input.type='search';input.id='followMobileSearch';input.value=followMobile.query;input.placeholder='Titel, Notiz, Ursprung oder Fall';input.setAttribute('aria-label','Wiedervorlagen durchsuchen');input.oninput=()=>{followMobile.query=input.value;draw()};search.append(input,ui.button({label:'Suche löschen',icon:'close',iconOnly:true,onClick:()=>{input.value='';followMobile.query='';draw();input.focus()}}));controls.append(search)}
    const segments=ui.node('div','mobile-module-segments');[['due','Fällig'],['planned','Geplant'],['done','Erledigt'],['all','Alle']].forEach(([value,label])=>{const button=ui.button({label,onClick:()=>{followMobile.segment=value;followMobile.scroll=0;followMobileList()}});button.setAttribute('aria-pressed',String(followMobile.segment===value));segments.append(button)});controls.append(segments);
    const count=ui.node('span','mobile-module-count');count.setAttribute('role','status');controls.append(count);
    function draw(){const items=followMobileFilter(followMobileItems());S.lastItems=items;rows.replaceChildren();count.textContent=S.loading?'Wiedervorlagen werden geladen …':items.length+' Wiedervorlagen · nach Fälligkeit';
      for(const it of items){const row=ui.node('button','mobile-module-row');row.type='button';row.dataset.followupKey=it.id;row.setAttribute('aria-label','Details: '+followupPlainTitle(it.title));row.onclick=()=>{followMobile.scroll=view.content.scrollTop;followMobileDetail(it)};const copy=ui.node('span','mobile-module-row-copy');copy.append(ui.node('strong','',followupPlainTitle(it.title)),ui.node('small','',[it.caseLabel,followupSourceLabel(it.raw)].filter(Boolean).join(' · ')),ui.node('small','',followupPlainNote(it.body).slice(0,160)));const date=ui.node('time',it.date<todayIso()&&it.status!=='done'?'mobile-module-overdue':'',it.date===todayIso()?'Heute':deDate(it.date));date.append(ui.node('small','',it.raw?.priority==='high'?'Hoch':it.raw?.priority==='low'?'Niedrig':it.status==='done'?'Erledigt':''));row.append(copy,date);rows.append(row)}
      if(!items.length)rows.append(ui.node('p','mobile-module-empty',S.loading?'Die Übersicht wird geladen.':'Keine Wiedervorlagen für diese Auswahl. Unter „Geplant“ stehen spätere Termine.'));
    }draw();view.content.scrollTop=followMobile.scroll;
    const add=ui.button({label:'Neue Wiedervorlage',icon:'plus',iconOnly:true,primary:true,onClick:()=>openQuick('followup',selectedSingleContext()||activeActionContext())});add.classList.add('mobile-module-fab');view.root.append(add);
  }
  function followMobileFilterSheet(){
    const ui=window.__mobileUI,body=ui.node('div','mobile-module-filter'),draft={...followMobile,caseId:S.caseId};let apply;
    function count(){if(apply){apply.textContent='Anwenden · '+followMobileFilter(followMobileItems(),draft).length+' Wiedervorlagen';apply.setAttribute('aria-label',apply.textContent)}}
    function draw(){body.replaceChildren();
      ui.field(body,'Anzeigen',[['due','Fällig'],['planned','Geplant'],['done','Erledigt'],['all','Alle']],draft.segment,v=>{draft.segment=v;count()});
      ui.field(body,'Fälligkeit',[['all','Alle Termine'],['today','Heute'],['overdue','Überfällig'],['next7','Nächste 7 Tage']],draft.due,v=>{draft.due=v;count()});
      ui.field(body,'Ursprung',[['all','Alle Ursprünge'],...[...new Set(followMobileItems().map(it=>followupSourceLabel(it.raw)))].sort().map(l=>[l,l])],draft.origin,v=>{draft.origin=v;count()});
      ui.field(body,'Priorität',[['all','Alle Prioritäten'],['normal','Normal'],['high','Hoch'],['low','Niedrig']],draft.priority,v=>{draft.priority=v;count()});
      ui.field(body,'Fall',[[ALL_CASES,'Alle Fälle'],...caseContexts().map(c=>[c.id,c.label])],draft.caseId,v=>{draft.caseId=v;count()});
    }draw();ui.openFilter({title:'Wiedervorlagen filtern',content:body,applyLabel:'Anwenden',onReset:()=>{Object.assign(draft,{segment:'all',due:'all',origin:'all',priority:'all',caseId:ALL_CASES,query:''});draw();count()},onApply:()=>{for(const k of ['segment','due','origin','priority','query'])followMobile[k]=draft[k];S.caseId=draft.caseId;followMobile.scroll=0;followMobileList();refreshExternal()}});apply=document.querySelector('#mobileOnlineSheet .mobile-ui-actions .primary');count();
  }
  function followMobileOrigin(it){
    const raw=it.raw||{},candidates=allItemsForContexts(caseContexts()).filter(x=>x.kind!=='follow'&&String(x.caseId)===String(it.caseId));
    return candidates.find(x=>x.id===raw.sourceRef)||candidates.find(x=>x.kind===raw.sourceType&&text(x.raw?.id)===text(raw.sourceId)&&text(raw.sourceId));
  }
  function followMobileDetail(it){
    const ui=window.__mobileUI,raw=it.raw||{},id=text(raw.id||raw.todoId),origin=followMobileOrigin(it);followMobile.selected=it.id;S.lastItems=[it,...S.lastItems.filter(x=>x.id!==it.id)];
    const body=ui.node('div');body.append(ui.section(followupPlainTitle(it.title),[['Fall',it.caseLabel||'Ohne Fall'],['Fällig',deDate(it.date)],['Priorität',{normal:'Normal',high:'Hoch',low:'Niedrig'}[raw.priority||it.prio]||'Normal'],['Status',it.status==='done'?'Erledigt':'Offen']]),ui.section('Ursprung',[['Bereich',followupSourceLabel(raw)],['Verknüpfter Vorgang',origin?.title||raw.sourceRef||raw.sourceId||it.source]]),ui.section('Notiz',[['Inhalt',followupPlainNote(it.body||raw.description)]]));
    if(it.assets?.length){const assets=ui.node('div','mobile-module-section');assets.innerHTML=assetsHtml(it);body.append(assets)}
    if(!origin&&id)body.append(ui.node('p','mobile-module-notice','Der Ursprung ist in den geladenen Vorgängen nicht verfügbar. Die gespeicherte Verknüpfung bleibt erhalten.'));
    const footer=[{label:'Ursprung',icon:'arrow',disabled:!origin&&!(!id&&it.action),onClick:()=>openSource(origin?.id||it.id)}];
    if(id)footer.push({label:'+14 Tage',onClick:()=>followMobileRun(()=>snoozeFollowup(id,it.date,14))},{label:it.status==='done'?'Wieder öffnen':'Beenden',primary:true,onClick:()=>followMobileRun(()=>setFollowupDone(id,it.status!=='done'))});
    const actions=id?[{label:'Wiedervorlage bearbeiten',icon:'file',iconOnly:true,onClick:()=>openFollowupEditor(id)},{label:'Weitere Aktionen',icon:'more',iconOnly:true,onClick:()=>followMobileMore(it)}]:[];
    const view=ui.mount('followups',ui.createView({kind:'detail',title:'Wiedervorlage',subtitle:it.caseLabel||'Ohne Fall',onBack:followMobileList,body,actions,footer}),'cov-shell follow-mobile-view');view.root.dataset.mobileTab='followups';
  }
  function followMobileMore(it){
    const ui=window.__mobileUI;ui.openSheet(it?'Wiedervorlage':'Wiedervorlagenaktionen',body=>{body.classList.add('mobile-module-menu');const id=text(it?.raw?.id||it?.raw?.todoId);
      if(id){body.append(ui.button({label:'Bearbeiten mit Anlagen und Wiederholung',onClick:async()=>{ui.closeSheet();await window.openTodoFullView();await window.__todoShowEditForm(id)}}),ui.button({label:'Wiedervorlage löschen',onClick:async()=>{ui.closeSheet();await followMobileRun(()=>removeFollowup(id))}}))}
      body.append(ui.button({label:'Aktualisieren',onClick:()=>{ui.closeSheet();refreshExternal()}}),ui.button({label:'Fallübersicht öffnen',onClick:()=>{ui.closeSheet();followMobile.selected=null;S.mobileTab='list';render()}}),ui.button({label:'Schnellaktionen öffnen',onClick:()=>{ui.closeSheet();S.mobileTab='quick';render()}}));
    });
  }
  async function followMobileRun(action){
    if(followMobile.busy)return;followMobile.busy=true;const guard=followMobile.guard;if(guard)guard.busy=true;
    const buttons=[...document.querySelectorAll('.follow-mobile-view button,.follow-mobile-form button')];buttons.forEach(b=>b.disabled=true);
    try{return await action()}finally{followMobile.busy=false;if(guard)guard.busy=false;buttons.forEach(b=>b.disabled=false)}
  }
  function followMobileAdopt(overlay){
    if(!followMobileActive())return;
    const ui=window.__mobileUI,head=overlay.querySelector('.cov-action-head'),body=overlay.querySelector('.cov-action-body'),foot=overlay.querySelector('.cov-action-foot');if(!body||!foot)return;
    const title=head?.querySelector('h3')?.textContent||'Wiedervorlage',subtitle=head?.querySelector('p')?.textContent||'';
    const buttons=[...foot.querySelectorAll('button')],secondary=buttons.filter(b=>!/closeQuick|saveActionFollowup|saveFollowupEditor/.test(b.getAttribute('onclick')||''));
    secondary.forEach(b=>b.remove());
    const view=ui.createView({kind:'form',title,subtitle,onBack:()=>closeQuick(),body,footer:[foot],actions:secondary.length?[{label:'Weitere Formularaktionen',icon:'more',iconOnly:true,onClick:()=>ui.openSheet('Wiedervorlage bearbeiten',content=>{content.classList.add('mobile-module-menu');secondary.forEach(original=>content.append(ui.button({label:original.textContent.trim(),onClick:()=>{ui.closeSheet();original.click()}})))})}]:[]});
    overlay.classList.add('follow-mobile-form');overlay.replaceChildren(view.root);
    // Originalfeld-IDs, Quellenauswahl und Fallwechsel bleiben erhalten.
    body.querySelectorAll('.cov-field').forEach(field=>{const label=field.querySelector('label'),input=field.querySelector('input,select,textarea');if(label&&input?.id)label.htmlFor=input.id});
    for(const id of ['covFollowupEditTitle','covFollowupEditDue','covActionFollowTitle','covActionFollowDue']){const input=body.querySelector('#'+id);if(input)input.required=true}
    followMobile.guard=ui.guardForm({root:overlay,extra:()=>Q.source?.id||'',discard:()=>{followMobile.guard=null}});
    const after=overlay.querySelector('.mobile-ui-heading h2');if(after)after.id='covActionTitle';
  }
  /* ===== Ende Wiedervorlagen-Modulpaket ===== */

  function followupPlainTitle(value){
    return text(value).replace(/^\s*wiedervorlage\s*:\s*/i,'').trim();
  }
  function followupPlainNote(value){
    return String(value||'').replace(/^\s*\[wiedervorlage\]\s*/i,'').trim();
  }
  function followupSourceLabel(todo){
    const type=text(todo&&todo.sourceType).toLowerCase();
    const module=text(todo&&todo.sourceModule).toLowerCase();
    const labels={document:'Datei-Explorer / Dokument',calendar:'Kalendereintrag',task:'Aufgabe',frist:'Frist',deadline:'Frist',doku:'Falldokumentation',note:'Notiz',memo:'Sprachaufnahme',mail:'E-Mail',inbox:'Posteingang',finance:'Finanzen',cash:'Handkasse',debt:'Schuldenregulierung',asset:'Vermögensaufstellung',approval:'Genehmigung',health:'Gesundheit',contact:'Kontakt',contactmonitor:'Kontaktmonitor',intake:'Fallbeginn',outtake:'Fallabschluss',invoice:'Ausgangsrechnung',mileage:'Fahrt',planning:'Wunsch, Ziel oder Entscheidung'};
    if(labels[type])return labels[type];
    if(/deadline|frist/.test(type+' '+module))return 'Gesetzliche oder fachliche Frist';
    if(/intake|fallbeginn/.test(type+' '+module))return 'Fallbeginn';
    if(/remuneration|vergütung|verguetung/.test(type+' '+module))return 'Vergütung';
    if(module==='case-overview')return 'Fallübersicht';
    return text(todo&&todo.source)||'Wiedervorlagen-System';
  }
  async function openFollowupEditor(id){
    if(followMobileActive()&&followMobile.guard?.active())return followMobile.guard.leave(()=>openFollowupEditor(id));
    try{
      if(typeof window.__followupItemsAll!=='function')throw new Error('Wiedervorlagen-Schnittstelle ist nicht verfügbar.');
      const todo=(await window.__followupItemsAll()).find(item=>String(item&&item.id)===String(id));
      if(!todo)throw new Error('Wiedervorlage wurde nicht gefunden.');
      closeQuick();
      const shell=document.querySelector('.cov-shell');
      if(!shell)throw new Error('Die Fallübersicht ist nicht geöffnet.');
      const overlay=document.createElement('div');
      const due=text(todo.dueAt).slice(0,10);
      const overviewItem=[...S.lastItems,...allItems()].find(entry=>
        entry.kind==='follow'&&entry.raw&&String(entry.raw.id||entry.raw.todoId||'')===String(id)
      );
      const overviewContext=contextForItem(overviewItem);
      const caseId=text(todo.caseId)||text(overviewItem&&overviewItem.caseId)||text(overviewContext&&overviewContext.id);
      const caseLabel=text(todo.caseLabel)||text(overviewItem&&overviewItem.caseLabel)||text(overviewContext&&overviewContext.label)||'Kein Fall zugeordnet';
      const sourceLabel=followupSourceLabel(todo);
      const sourceDetail=todo.sourceType==='document'
        ?'Fälligkeit und Notiz bleiben mit dem verknüpften Dokument synchron.'
        :'Diese Wiedervorlage bleibt mit ihrem ausgewählten Ursprung verknüpft.';
      overlay.id='covActionOverlay';
      overlay.className='cov-action-overlay';
      overlay.dataset.followupId=String(todo.id);
      overlay.dataset.followupCaseId=caseId;
      overlay.dataset.followupCaseLabel=caseLabel==='Kein Fall zugeordnet'?'':caseLabel;
      overlay.dataset.followupDone=todo.done?'true':'false';
      overlay.innerHTML=`<div class="cov-action-panel" role="dialog" aria-modal="true" aria-labelledby="covActionTitle">
        <div class="cov-action-head"><div class="cov-action-title">${kindIcon('follow')}<div><h3 id="covActionTitle">Wiedervorlage bearbeiten</h3><p>${e(caseLabel)}</p></div></div><button class="cov-action-close" type="button" title="Schließen" onclick="window.__caseOverview.closeQuick()">×</button></div>
        <div class="cov-action-body"><div class="cov-action-form">
          <div class="cov-field full"><label>Titel</label><input id="covFollowupEditTitle" value="${a(followupPlainTitle(todo.title))}" placeholder="Was soll erneut geprüft oder nachgefasst werden?"></div>
          <div class="cov-field"><label>Wiedervorlage am</label><input id="covFollowupEditDue" type="date" value="${a(due)}"></div>
          <div class="cov-field"><label>Priorität</label><select id="covFollowupEditPriority"><option value="normal" ${todo.priority==='normal'||!todo.priority?'selected':''}>Normal</option><option value="high" ${todo.priority==='high'?'selected':''}>Hoch</option><option value="low" ${todo.priority==='low'?'selected':''}>Niedrig</option></select></div>
          <div class="cov-field"><label>Status</label><label class="cov-followup-check"><input id="covFollowupEditDone" type="checkbox" ${todo.done?'checked':''}><span>Wiedervorlage beendet</span></label></div>
          <div class="cov-field"><label>Fall</label><select id="covFollowupEditCase" onchange="window.__caseOverview.followupCaseChanged(this.value)">${followupCaseOptions(caseId)}</select></div>
          <div class="cov-field full"><label>Notiz</label><textarea id="covFollowupEditNote" placeholder="Erwarteter Rücklauf, Ansprechpartner oder nächster Prüfschritt">${e(followupPlainNote(todo.description))}</textarea></div>
          <div class="cov-followup-origin"><span class="cov-icon-small">${icon('log-in')}</span><span><strong>Herkunft: ${e(sourceLabel)}</strong>${e(sourceDetail)}</span></div>
        </div></div>
        <div class="cov-action-foot"><button class="cov-btn danger" style="margin-right:auto" type="button" onclick="window.__caseOverview.deleteFollowupEditor()">${icon('trash')} Löschen</button><button class="cov-btn" type="button" onclick="window.__caseOverview.finishFollowupEditor(${todo.done?'false':'true'})">${icon('check-square')} ${todo.done?'Wieder öffnen':'Wiedervorlage beenden'}</button><button class="cov-btn" type="button" title="Schiebt die Wiedervorlage um 14 Tage nach hinten – bei überfälligen Einträgen ab heute, sonst ab dem eingetragenen Termin" onclick="window.__caseOverview.extendFollowupEditor(14)">${icon('bell')} Verlängern (14 Tage)</button><button class="cov-btn" type="button" onclick="window.__caseOverview.closeQuick()">Abbrechen</button><button class="cov-btn primary" type="button" onclick="window.__caseOverview.saveFollowupEditor()">${icon('check-square')} Speichern</button></div>
      </div>`;
      overlay.addEventListener('click',event=>{if(event.target===overlay)closeQuick()});
      shell.appendChild(overlay);
      followMobileAdopt(overlay);
      requestAnimationFrame(()=>document.getElementById('covFollowupEditTitle')?.focus());
    }catch(error){
      console.error(error);
      toastSafe(error.message||'Wiedervorlage konnte nicht geöffnet werden.');
    }
  }
  async function saveFollowupEditor(meldung){
    const overlay=document.getElementById('covActionOverlay');
    const id=overlay&&overlay.dataset.followupId;
    const title=followupPlainTitle(quickValue('covFollowupEditTitle'));
    const due=quickValue('covFollowupEditDue');
    if(!id)return;
    if(!title){toastSafe('Bitte einen Titel für die Wiedervorlage eingeben.');return}
    if(!due){toastSafe('Bitte ein Wiedervorlagedatum angeben.');return}
    const payload={
      title:`Wiedervorlage: ${title}`,
      description:quickValue('covFollowupEditNote'),
      dueAt:typeof composeLocalIso==='function'?composeLocalIso(due,'00:00'):`${due}T00:00:00`,
      priority:quickValue('covFollowupEditPriority')||'normal',
      done:!!document.getElementById('covFollowupEditDone')?.checked,
      itemType:'followup'
    };
    /* Fallzuordnung aus dem Auswahlfeld - leere Auswahl loest die Bindung bewusst ganz
       (beide Felder leer senden, sonst bliebe das alte Label am Eintrag haengen). */
    const selCase=document.getElementById('covFollowupEditCase');
    if(selCase){
      const cid=String(selCase.value||'');
      const ctx=cid?normalizeCaseSelection().find(x=>String(x.id)===cid):null;
      payload.caseId=cid;
      payload.caseLabel=ctx?String(ctx.label||''):'';
    }else{
      if(overlay.dataset.followupCaseId)payload.caseId=overlay.dataset.followupCaseId;
      if(overlay.dataset.followupCaseLabel)payload.caseLabel=overlay.dataset.followupCaseLabel;
    }
    try{
      if(typeof window.__todoUpdateItem!=='function')throw new Error('Wiedervorlagen-Schnittstelle ist nicht verfügbar.');
      await window.__todoUpdateItem(id,payload);
      closeQuick(true);
      toastSafe(meldung||'Wiedervorlage aktualisiert.');
      await refreshExternal();
      if(typeof scheduleMiniRender==='function')scheduleMiniRender();
    }catch(error){
      console.error(error);
      toastSafe(error.message||'Wiedervorlage konnte nicht gespeichert werden.');
    }
  }
  /* Verlaengerungs-Datum: +N Tage. Bei einem BEREITS ÜBERFÄLLIGEN Termin ab heute rechnen -
     sonst landet die Verlaengerung wieder in der Vergangenheit und der Knopf waere nutzlos.
     EINE Regel fuer beide Bedienwege (Editor-Knopf + Schnellknopf in der Liste). */
  function verlaengertesDatum(isoAlt,tage){
    const n=Number(tage)||14;
    const heute=new Date();heute.setHours(0,0,0,0);
    const roh=String(isoAlt||'').slice(0,10);
    const alt=/^\d{4}-\d{2}-\d{2}$/.test(roh)?new Date(roh+'T00:00:00'):null;
    const basis=(alt&&!isNaN(alt.getTime())&&alt.getTime()>heute.getTime())?alt:heute;
    const neu=new Date(basis.getTime());neu.setDate(neu.getDate()+n);
    return neu.getFullYear()+'-'+String(neu.getMonth()+1).padStart(2,'0')+'-'+String(neu.getDate()).padStart(2,'0');
  }
  /* Schnellknopf in der Wiedervorlagen-Liste: verlaengern ohne den Editor zu oeffnen. */
  async function snoozeFollowup(id,isoAlt,tage){
    if(!id)return;
    const iso=verlaengertesDatum(isoAlt,tage);
    try{
      if(typeof window.__todoUpdateItem!=='function')throw new Error('Wiedervorlagen-Schnittstelle ist nicht verfügbar.');
      await window.__todoUpdateItem(id,{dueAt:typeof composeLocalIso==='function'?composeLocalIso(iso,'00:00'):(iso+'T00:00:00'),done:false,itemType:'followup'});
      toastSafe('Wiedervorlage auf '+deDate(iso)+' verlängert.');
      await refreshExternal();
      if(typeof scheduleMiniRender==='function')scheduleMiniRender();
    }catch(error){toastSafe(error.message||'Wiedervorlage konnte nicht verlängert werden.')}
  }
  /* Editor-Knopf: setzt das Feld und speichert das GANZE Formular mit (zwischenzeitliche
     Titel-/Notizaenderungen bleiben so nicht auf der Strecke). */
  async function extendFollowupEditor(tage){
    const feld=document.getElementById('covFollowupEditDue');
    if(!feld)return;
    const iso=verlaengertesDatum(feld.value,tage);
    feld.value=iso;
    const doneBox=document.getElementById('covFollowupEditDone');
    if(doneBox)doneBox.checked=false;   /* verlaengern heisst: bleibt offen */
    await saveFollowupEditor('Wiedervorlage auf '+deDate(iso)+' verlängert.');
  }
  /* Kopfzeile des Dialogs mitziehen, damit Auswahl und Anzeige nicht auseinanderlaufen. */
  function followupCaseChanged(val){
    const sel=document.getElementById('covFollowupEditCase');
    const p=document.querySelector('#covActionTitle')&&document.querySelector('#covActionTitle').parentElement.querySelector('p');
    if(p&&sel)p.textContent=(sel.options[sel.selectedIndex]||{}).text||'';
  }
  async function finishFollowupEditor(done){
    if(followMobileActive()&&document.getElementById('covFollowupEditDone')){document.getElementById('covFollowupEditDone').checked=!!done;return saveFollowupEditor()}
    const overlay=document.getElementById('covActionOverlay');
    const id=overlay&&overlay.dataset.followupId;
    if(!id)return;
    try{
      if(typeof window.__todoUpdateItem!=='function')throw new Error('Wiedervorlagen-Schnittstelle ist nicht verfügbar.');
      await window.__todoUpdateItem(id,{done:!!done,itemType:'followup'});
      closeQuick(true);
      toastSafe(done?'Wiedervorlage beendet.':'Wiedervorlage wieder geöffnet.');
      await refreshExternal();
      if(typeof scheduleMiniRender==='function')scheduleMiniRender();
    }catch(error){
      console.error(error);
      toastSafe(error.message||'Wiedervorlage konnte nicht aktualisiert werden.');
    }
  }
  async function deleteFollowupEditor(){
    const overlay=document.getElementById('covActionOverlay');
    const id=overlay&&overlay.dataset.followupId;
    if(!id||!confirm('Diese Wiedervorlage wirklich löschen?'))return;
    try{
      if(typeof window.__todoRemoveItem!=='function')throw new Error('Wiedervorlagen-Schnittstelle ist nicht verfügbar.');
      await window.__todoRemoveItem(id);
      closeQuick(true);
      toastSafe('Wiedervorlage gelöscht.');
      await refreshExternal();
      if(typeof scheduleMiniRender==='function')scheduleMiniRender();
    }catch(error){
      console.error(error);
      toastSafe(error.message||'Wiedervorlage konnte nicht gelöscht werden.');
    }
  }
  async function openTodo(id){
    try{
      if(typeof window.__followupItemsAll==='function'){
        const followup=(await window.__followupItemsAll()).find(item=>String(item&&item.id)===String(id));
        if(followup)return openFollowupEditor(id);
      }
      if(typeof window.openTodoFullView!=='function')throw new Error();
      await window.openTodoFullView();
      if(typeof window.__todoShowEditForm==='function')await window.__todoShowEditForm(id);
    }catch(_e){toastSafe('Aufgabe konnte nicht geöffnet werden.')}
  }
  async function setFollowupDone(id,done){
    try{
      if(typeof window.__todoUpdateItem!=='function')throw new Error('Aufgaben-Schnittstelle ist nicht verfügbar.');
      await window.__todoUpdateItem(id,{done:!!done});
      toastSafe(done?'Wiedervorlage erledigt.':'Wiedervorlage wieder geöffnet.');
      await refreshExternal();
    }catch(error){toastSafe(error.message||'Wiedervorlage konnte nicht aktualisiert werden.')}
  }
  async function removeFollowup(id){
    if(!confirm('Diese Wiedervorlage wirklich löschen?'))return;
    try{
      if(typeof window.__todoRemoveItem!=='function')throw new Error('Aufgaben-Schnittstelle ist nicht verfügbar.');
      await window.__todoRemoveItem(id);
      toastSafe('Wiedervorlage gelöscht.');
      await refreshExternal();
    }catch(error){toastSafe(error.message||'Wiedervorlage konnte nicht gelöscht werden.')}
  }
  async function openCalendar(id){
    try{
      if(typeof window.__calendarOpenFromMini==='function')await window.__calendarOpenFromMini(id);
      else{
        if(typeof window.openCalendarFullView!=='function')throw new Error();
        await window.openCalendarFullView();
        if(typeof window.__calendarShowEditForm==='function')await window.__calendarShowEditForm(id);
      }
    }catch(_e){toastSafe('Kalendereintrag konnte nicht geöffnet werden.')}
  }
  async function openInvoice(id){
    try{
      if(typeof window.openInvoiceModal!=='function')throw new Error();
      await window.openInvoiceModal();await wait(80);
      if(id&&typeof window.__invoiceEdit==='function')window.__invoiceEdit(id);
    }catch(_e){toastSafe('Ausgangsrechnung konnte nicht geöffnet werden.')}
  }
  async function openMileage(id){
    try{
      if(typeof window.openMileageModal!=='function')throw new Error();
      await window.openMileageModal();await wait(80);
      if(id&&typeof window.__mileageEdit==='function')window.__mileageEdit(id);
    }catch(_e){toastSafe('Fahrt konnte nicht geöffnet werden.')}
  }
  function addFollowUp(id){
    const it=[...allItems(),...S.lastItems].find(x=>x.id===id);
    const ctx=contextForItem(it)||selectedSingleContext();
    if(!ctx){toastSafe('Für diesen Vorgang ist kein Fall zugeordnet. Bitte zuerst einen einzelnen Fall auswählen.');return}
    const due=new Date();due.setDate(due.getDate()+7);
    const note=it?`Aus der Fallübersicht übernommen: ${kindLabel(it.kind)} vom ${deDate(it.date)}.\n${it.body||''}`:'';
    openQuick('followup',ctx,{title:it&&it.title||'',due:due.toISOString().slice(0,10),priority:it&&it.overdue?'high':'normal',note,source:it||null});
  }
  function pdfText(v){
    return String(v==null?'':v).replace(/[–—]/g,'-').replace(/[„“”‚‘’]/g,'"').replace(/…/g,'...').replace(/[^\x00-\xFF]/g,'?');
  }
  function pdfLines(value,width,font,size,maxLines){
    const words=pdfText(value).replace(/\s+/g,' ').trim().split(' ').filter(Boolean),lines=[];let line='';
    words.forEach(word=>{
      const trial=line?line+' '+word:word;
      if(line&&font.widthOfTextAtSize(trial,size)>width){lines.push(line);line=word}else line=trial;
    });
    if(line)lines.push(line);
    const limited=lines.slice(0,maxLines||99);
    if(lines.length>limited.length&&limited.length){
      let last=limited.length-1,txt=limited[last];
      while(txt.length&&font.widthOfTextAtSize(txt+'...',size)>width)txt=txt.slice(0,-1);
      limited[last]=txt+'...';
    }
    return limited.length?limited:[''];
  }
  function downloadBytes(bytes,name,type){
    const url=URL.createObjectURL(new Blob([bytes],{type:type||'application/octet-stream'})),link=document.createElement('a');
    link.href=url;link.download=name;document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),3000);
  }
  async function officeName(){
    try{
      let profile=(window.__officeProfile&&typeof window.__officeProfile.fetchProfile==='function')?await window.__officeProfile.fetchProfile():null;
      profile=profile||window.officeProfile||(window.bueroLocal&&window.bueroLocal.officeProfile)||null;
      const value=profile&&(profile.companyName||profile.company||profile.name);if(value)return text(value);
    }catch(_e){}
    try{return text(window.OFFICE&&window.OFFICE.name)}catch(_e){return ''}
  }
  async function exportOverview(){
    try{
      if(S.loading)throw new Error('Die Übersicht wird noch geladen. Bitte danach erneut exportieren.');
      if(S.types.has('contacts')&&S.contactMonitorError)throw new Error(S.contactMonitorError+' Bitte vor dem Export aktualisieren.');
      if(!window.PDFLib)throw new Error('PDF-Funktion ist nicht verfügbar.');
      const items=filteredItems(),{PDFDocument,StandardFonts,rgb}=window.PDFLib;
      const pdf=await PDFDocument.create(),font=await pdf.embedFont(StandardFonts.Helvetica),bold=await pdf.embedFont(StandardFonts.HelveticaBold);
      const company=await officeName(),W=595.28,H=841.89,margin=42,blue=rgb(.12,.31,.47),ink=rgb(.12,.18,.23),muted=rgb(.38,.45,.51),line=rgb(.82,.87,.90),pale=rgb(.96,.98,.99);
      let page,y,pageNo=0;
      const footer=pg=>{
        const label=[company,`Seite ${pageNo}`].filter(Boolean).join('  |  ');
        if(label)pg.drawText(pdfText(label),{x:margin,y:22,size:7.5,font,color:muted});
      };
      const newPage=()=>{
        if(page)footer(page);
        page=pdf.addPage([W,H]);pageNo++;y=H-48;
        page.drawText('Fallübersicht',{x:margin,y,size:18,font:bold,color:blue});y-=19;
        page.drawText(pdfText(viewCaseName()),{x:margin,y,size:10.5,font:bold,color:ink});y-=15;
        const filterLabel=`Stand: ${new Date().toLocaleString('de-DE')} | ${items.length} Einträge | ${activeTypeSummary()}${S.hidePlanning?' | Planung ausgeblendet':''}`;
        page.drawText(pdfText(filterLabel),{x:margin,y,size:8.2,font,color:muted});y-=17;
        page.drawLine({start:{x:margin,y},end:{x:W-margin,y},thickness:.8,color:line});y-=15;
      };
      newPage();
      if(!items.length)page.drawText('Keine Einträge entsprechen den gesetzten Filtern.',{x:margin,y,size:10,font,color:muted});
      items.forEach(it=>{
        const titleLines=pdfLines(it.title,330,bold,9.2,2),detail=pdfLines(it.body||it.tags.join(' | '),330,font,8,1);
        const rowHeight=Math.max(38,titleLines.length*11+detail.length*10+8);
        if(y-rowHeight<48)newPage();
        page.drawRectangle({x:margin-5,y:y-rowHeight+5,width:W-(margin*2)+10,height:rowHeight,color:pale});
        page.drawText(pdfText(deDate(it.date)),{x:margin,y:y-8,size:8.4,font:bold,color:blue});
        const sourceLabel=allCasesSelected()?`${it.caseLabel||'Ohne Fallzuordnung'} · ${kindLabel(it.kind)}`:kindLabel(it.kind);
        const sourceLines=pdfLines(sourceLabel,78,bold,8.1,2);
        sourceLines.forEach((txt,i)=>page.drawText(txt,{x:margin+75,y:y-8-(i*9),size:8.1,font:bold,color:ink}));
        titleLines.forEach((txt,i)=>page.drawText(txt,{x:margin+158,y:y-8-(i*11),size:9.2,font:bold,color:ink}));
        const detailY=y-9-(titleLines.length*11);
        detail.forEach((txt,i)=>page.drawText(txt,{x:margin+158,y:detailY-(i*10),size:8,font,color:muted}));
        y-=rowHeight+5;
      });
      footer(page);
      const bytes=await pdf.save(),now=new Date(),pad=n=>String(n).padStart(2,'0');
      const stamp=`${String(now.getFullYear()).slice(-2)}${pad(now.getMonth()+1)}${pad(now.getDate())} ${pad(now.getHours())}${pad(now.getMinutes())}`;
      const safeName=viewCaseName().replace(/[\\/:*?"<>|]+/g,' ').replace(/\s+/g,' ').trim();
      downloadBytes(bytes,`${stamp} ${safeName} Falluebersicht.pdf`,'application/pdf');
      toastSafe('Gefilterte Fallübersicht als PDF exportiert.');
    }catch(error){console.error(error);toastSafe('PDF konnte nicht erstellt werden: '+(error.message||error))}
  }
  function installMenu(){
    document.querySelectorAll('.sidebar-bottom').forEach(box=>{
      if(!box.querySelector('[data-case-overview-menu]')){
        const btn=document.createElement('button');
        btn.type='button';btn.className='service-accounts-btn no-print nav-ok';btn.setAttribute('data-case-overview-menu','');
        btn.onclick=()=>window.openCaseOverview();
        btn.innerHTML=`<span style="display:flex;align-items:center;gap:9px"><span class="nav-icon-svg">${icon('list')}</span><span>Fallübersicht</span></span><span class="ai-status-indicator" data-case-overview-count title="Vorgänge in der Fallübersicht des ausgewählten Falls" aria-label="Vorgänge in der Fallübersicht des ausgewählten Falls" style="margin-left:auto"></span>`;
        const doku=box.querySelector('[data-doku-menu]');
        if(doku&&doku.parentNode===box)box.insertBefore(btn,doku);else{
          const body=box.querySelector('[data-group-body="fallakte"]')||box;
          const first=body.firstElementChild;first?body.insertBefore(btn,first):body.appendChild(btn);
        }
      }
    });
    updateMenuCount();
  }
  function updateMenuCount(){
    try{
      const count=allItems().length;
      const scope=viewCaseName();
      const info=count
        ?`${count} ${count===1?'Vorgang':'Vorgänge'} in der Fallübersicht für ${scope}`
        :`Keine Vorgänge in der Fallübersicht für ${scope}`;
      document.querySelectorAll('[data-case-overview-count]').forEach(x=>{
        x.textContent=S.contactMonitorError?'?':String(count||'');
        x.title=S.contactMonitorError||info;
        x.setAttribute('aria-label',S.contactMonitorError||info);
      });
    }catch(_e){}
    try{updateFallakteFollowupCount()}catch(_e){}
  }
  window.__caseOverview={
    workspaceContext(){const contexts=caseContexts();return {cases:contexts.map(x=>({id:x.id,label:x.label})),deadlineTodoIds:contexts.flatMap(x=>arr(x.data?.fristen).map(f=>String(f.todoId||''))).filter(Boolean)}},
    async workspaceData(){
      const preload=window.__onlineCaseSync?.preloadCache||window.__onlinePreloadCases;
      if(window.__appMode==='online'&&typeof preload==='function')await preload();
      const contexts=caseContexts();
      const [todos,documents,inbox,mail,intakes]=await Promise.all([
        window.__todoItemsAll({strict:true}),loadCaseDocuments(contexts),externalList(window.__inboxDocsGet),loadCaseMail(contexts),externalList(window.__ciStoreLoad)
      ]);
      const bureauDocuments=[];
      if(window.__appMode==='online')for(const area of ['office',...(window.__currentUser?.isAdmin?['management']:[])]){
        try{const response=await fetch('/api/documents/ordner-dateien?area='+area,{credentials:'same-origin'});if(response.ok)arr((await response.json()).files).forEach(d=>bureauDocuments.push({...d,area,caseId:''}))}catch(_){}
      }
      const previous=S.external;
      try{
        S.external={...previous,todos,documents,inbox,mail,intakes};
        S.workspaceCollect=true;
        const sources=allItemsForContexts(contexts).filter(x=>x.kind!=='follow'&&x.filterType!=='follow'&&x.action);
        for(const doc of bureauDocuments){sources.push(makeItem('document',doc.updatedAt,doc.name,{id:`${doc.area}::document-${doc.id}`,caseId:'',caseLabel:'Ohne Fallzuordnung',body:doc.pfad||'Bürodokument',raw:doc,action:`window.__dokOpenCaseFile('','${a(doc.id)}','${a(doc.area)}')`}))}
        S.workspaceSources=sources;
        return {cases:contexts.map(x=>({id:x.id,label:x.label})),sources,todos,
          deadlineTodoIds:contexts.flatMap(x=>arr(x.data?.fristen).map(f=>String(f.todoId||''))).filter(Boolean)};
      }finally{S.external=previous;S.workspaceCollect=false}
    },
    /* Schnellmasken-Motor (covq*) - Nutzerwunsch 2026-07-26 */
    covqSave,covqVariant,covqExtra,covqOpenModule,covqOpen,
    setMobileTab(tab){
      if(!['list','followups','quick'].includes(tab))return;
      S.mobileTab=tab;
      if(followMobileActive()&&(tab==='followups'||document.querySelector('.follow-mobile-view'))){followMobile.selected=null;render();return}
      const shell=document.querySelector('#modalBody .cov-shell');if(!shell)return;
      shell.dataset.mobileTab=tab;
      const mobileShell=document.getElementById('mobileOnlineShell');
      if(mobileShell)mobileShell.classList.remove('is-hidden');
      shell.querySelectorAll('[data-cov-mobile-tab]').forEach(button=>{
        const active=button.dataset.covMobileTab===tab;
        button.classList.toggle('is-active',active);
        button.setAttribute('aria-selected',active?'true':'false');
      });
    },
    setCase(v){
      const contexts=caseContexts(),next=String(v||'');
      if(next!==ALL_CASES&&!contexts.some(ctx=>ctx.id===next)){
        toastSafe('Der ausgewählte Fall ist nicht mehr verfügbar.');
        normalizeCaseSelection();
      }else S.caseId=next;
      S.openIds.clear();
      render({resetListScroll:true});
      updateFallakteFollowupCount();
      refreshExternal();
    },
    setQuery(v){S.query=v;render({focusSearch:true,resetListScroll:true})},
    toggleFilters(){S.filtersOpen=!S.filtersOpen;scheduleFilterPrefsSave();render()},
    selectAllTypes(){
      const allActive=S.types.size===TYPE_IDS.length&&TYPE_IDS.every(id=>S.types.has(id));
      S.types=allActive?new Set():new Set(TYPE_IDS);
      scheduleFilterPrefsSave();
      render({resetListScroll:true});
    },
    toggleType(v){
      if(!TYPE_IDS.includes(v))return;
      S.types.has(v)?S.types.delete(v):S.types.add(v);
      scheduleFilterPrefsSave();
      render({resetListScroll:true});
    },
    setModule(v){S.types=v==='all'?new Set(TYPE_IDS):new Set(TYPE_IDS.includes(v)?[v]:TYPE_IDS);scheduleFilterPrefsSave();render({resetListScroll:true})},
    togglePlanning(){S.hidePlanning=!S.hidePlanning;scheduleFilterPrefsSave();render({resetListScroll:true})},
    setYear(v){S.year=v;scheduleFilterPrefsSave();render({resetListScroll:true})},
    setStatus(v){S.status=v;scheduleFilterPrefsSave();render({resetListScroll:true})},
    setSort(v){S.sort=v;scheduleFilterPrefsSave();render({resetListScroll:true})},
    toggleItem(id){S.openIds.has(id)?S.openIds.delete(id):S.openIds.add(id);render()},
    toggleItemFromHead(event,id){
      if(event&&event.target&&event.target.closest('button,a,input,select,textarea,[role="button"]'))return;
      S.openIds.has(id)?S.openIds.delete(id):S.openIds.add(id);
      render();
    },
    toggleMirrors(){
      S.hideMirrors=!S.hideMirrors;
      S.openIds.clear();
      saveFilterPrefs();
      render({resetListScroll:true});
    },
    expandAll(){filteredItems().forEach(it=>S.openIds.add(it.id));render()},
    collapseAll(){S.openIds.clear();render()},
    resetFilters(){S.query='';S.types=new Set(TYPE_IDS);S.year='all';S.status='all';S.sort='desc';S.hidePlanning=false;scheduleFilterPrefsSave();render({resetListScroll:true})},
    refresh(){return refreshExternal()},
    openFollowups,
    openFollowupQuick,
    newDoku(){return newDoku()},
    newTask(){return newTask()},
    newCalendar,
    openQuick,
    quickActionsHTML: rightHtml,
    startCaseOptionsHTML: startCaseOptionsHtml,
    selectStartCase,
    closeQuick,
    filterFollowupSources,
    selectFollowupSource,
    quickRun,
    selectTranscriptFile,
    startTranscript,
    downloadTranscript,
    saveTranscriptDocumentation,
    saveActionNote,
    saveActionFollowup,
    saveActionTask,
    saveActionCalendar,
    saveActionDeadline,
    quickCaseChanged,
    quickTargetHint,
    quickCalTimeChanged,
    quickCalAllDayChanged,
    openActionTaskFull,
    openActionCalendarFull,
    planningSetType,
    savePlanningEntry,
    openPlanningModule,
    openFollowupEditor,
    saveFollowupEditor,
    extendFollowupEditor,
    snoozeFollowup,
    followupCaseChanged,
    finishFollowupEditor,
    deleteFollowupEditor,
    openTodo,
    setFollowupDone,
    removeFollowup,
    openCalendar,
    openInvoice,
    openMileage,
    openSource,
    viewSentVersion,
    editWorkingCopy,
    openAsset,
    openExplorerDocument,
    memo:openRecorder,
    recorderStart,
    recorderStop,
    recorderCancel,
    recorderAttach,
    transcript(){return openQuick('transcript')},
    saveQuickNote,
    addFollowUp,
    openItem(id){return openSource(id)},
    exportOverview
  };
  for(const name of ['saveActionFollowup','saveFollowupEditor','extendFollowupEditor','finishFollowupEditor','deleteFollowupEditor']){const original=window.__caseOverview[name];if(original)window.__caseOverview[name]=function(...args){return followMobileActive()?followMobileRun(()=>original(...args)):original(...args)}}
  window.openCaseOverview=openCaseOverview;
  document.addEventListener('keydown',event=>{
    if(event.key!=='Escape')return;
    if(document.getElementById('covActionOverlay')){
      event.preventDefault();event.stopPropagation();event.stopImmediatePropagation();
      closeQuick();return;
    }
    if(!document.querySelector('.cov-recorder-shell'))return;
    event.preventDefault();event.stopPropagation();event.stopImmediatePropagation();
    recorderCancel();
  },true);
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',installMenu,{once:true});else installMenu();
  setTimeout(installMenu,250);setTimeout(installMenu,1200);setTimeout(refreshExternal,1500);setInterval(updateMenuCount,10000);
})();
