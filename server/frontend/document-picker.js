/* Dokumenteneditor – die Registrierung der Anwendung ist die einzige Vorlagenquelle.
   Das Auswählen eines Archivs oder Versands öffnet dessen Detail, ohne einen Arbeitsstand
   zu überschreiben. Es gibt keinen fallübergreifenden Verlauf im Browserspeicher. */
(() => {
  'use strict';
  const node = (tag, cls, label) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (label != null) el.textContent = label;
    return el;
  };
  const shapes = {
    editor:'M13 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-7 M7 8h4 M7 12h2 M18 3l3 3-9 9-4 1 1-4z',
    search:'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0 M16 16l5 5',
    close:'M6 6l12 12M18 6 6 18',right:'M9 5l7 7-7 7',back:'M19 12H5m7-7-7 7 7 7',
    info:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 16v-5m0-4v.3',
    all:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    clock:'M3 12a9 9 0 1 0 3-6.7L3 8m0-5v5h5m4-1v6l3 1.5',
    person:'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21v-2a6 6 0 0 1 6-5h4a6 6 0 0 1 6 5v2',
    file:'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8m-8 4h6',
    archive:'M3 4h18v5H3zM5 9v11h14V9M10 13h4',
    send:'m3 10 18-7-7 18-3-8-8-3zm8 3L21 3',
    court:'m2 8 10-6 10 6H2zm3 3v7m5-7v7m4-7v7m5-7v7M2 21h20',
    coins:'M19 5a8 8 0 1 0 0 14M3 10h12M3 14h12',
    home:'M2 11 12 3l10 8M5 9v12h14V9m-9 12v-7h4v7',
    family:'M12 8a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0M2 20v-1a5 5 0 0 1 5-5h3a5 5 0 0 1 5 5v1m1-15a3.5 3.5 0 0 1 0 6.5m2 3a5 5 0 0 1 4 5',
    heart:'M12 21C9 18 2 13 2 8a5.5 5.5 0 0 1 10-3 5.5 5.5 0 0 1 10 3c0 5-7 10-10 13Z',
    shield:'M12 22c5-3 8-6 8-12V5l-8-3-8 3v5c0 6 3 9 8 12Z M8 12l3 3 5-6',
    globe:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M2 12h20M12 2c-5 5-5 15 0 20 5-5 5-15 0-20',
    office:'M3 21V3h12v18m0-13h6v13H3M7 7h.5m3 0h.5M7 11h.5m3 0h.5M7 15h.5m3 0h.5',
    mail:'M3 5h18v14H3z M3 6l9 7 9-7',
    radio:'M3 6h18v14H3zM3 6l14-4M7 10h10m0 4v2m-6-1a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
    filter:'M3 7h5m4 0h9M3 17h10m4 0h4M8 5h4v4H8zM13 15h4v4h-4z',
    check:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M8 12l3 3 5-6'
  };
  function icon(id) {
    const span = node('span','dp-icon');
    span.setAttribute('aria-hidden','true');
    span.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+(shapes[id] || shapes.file)+'"/></svg>';
    return span;
  }
  function button(cls, label, action, symbol, iconOnly = false) {
    const el = node('button',cls);
    el.type='button';
    if (symbol) el.append(icon(symbol));
    if (iconOnly) {
      el.setAttribute('aria-label',label);
      el.title=label;
    } else el.append(node('span','dp-copy',label));
    el.onclick=action;
    return el;
  }
  const shortcuts = {
    cat_00:['Freidokument','editor'], cat_01:['Beginn & Wechsel','person'],
    cat_02:['Gerichtsberichte','court'], cat_03:['Vermögen & Vergütung','coins'],
    cat_04:['Beendigung','check'], cat_05:['Vorsorge','shield'],
    cat_06:['Wohnen & Miete','home'], cat_07:['Sozialleistungen','heart'],
    cat_08:['Familie & Unterhalt','family'], cat_09:['Ausländerangelegenheiten','globe'],
    cat_10:['Mitteilungen','mail'], cat_11:['Rundfunk','radio'],
    cat_12:['Krankenversicherung','heart'], cat_13:['Banken','court'],
    buero:['Büro & Serienbriefe','office']
  };
  const norm = value => String(value || '').toLocaleLowerCase('de')
    .replace(/ä/g,'ae').replace(/ö/g,'oe').replace(/ü/g,'ue').replace(/ß/g,'ss')
    .normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
  const titles={
    care_application_person:'Betreuungsantrag der betreuten Person',
    care_application_zepp:'Betreuungsantrag des Betreuers',
    care_change_person:'Betreuerwechsel · Erklärung der betreuten Person',
    care_change_zepp:'Betreuerwechsel · Erklärung des Betreuers'
  };
  const values = arr => Array.isArray(arr) ? arr : [];
  const stamp = date => {
    if(typeof date==='number')return Number.isFinite(date)&&Math.abs(date)<=8640000000000000?date:0;
    const value=String(date||'').trim();
    // Ältere SQLite-Zeitstempel sind UTC ohne explizite Zone.
    return Date.parse(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(value)?value.replace(' ','T')+'Z':value)||0;
  };
  const isOffice = item => item.group === 'buero' || /^buero_/.test(item.id);
  const permissions = (...keys) => keys.every(key => window.__menuPermissionAllowed?.(key)!==false);
  const allowed = () => {
    const user=window.__currentUser;
    return (user?.isAdmin || (user?.canViewDocuments!==false && user?.canViewCases!==false))
      && permissions('viewCases','viewDocuments');
  };
  const currentCase = () => String((window.__appMode==='online'&&!window.__demoModus
    ? window.__offenerFallId?.() || window.__activeServerCaseId
    : window.caseIdentityOf?.(state)) || '');
  const loaded = () => caseHasData() && !!currentCase() && allowed();
  function draftDate(id) {
    const report = state.reports?.[id];
    // Auch ein neuer Fall hat für jede Vorlage bereits meta.updatedAt und migrierte
    // Signaturschalter. Nur tatsächlich ausgefüllte Inhalte zählen als Bearbeitung.
    const meta=report?.meta;
    let edited=meta?.periodSource?.mode==='manual' && !!(meta.periodFrom||meta.periodTo);
    let latest=edited?stamp(meta.updatedAt):0;
    for (const [fieldId,f] of Object.entries(report?.fields || {})) {
      if (!f || (/_signature_/.test(fieldId) && typeof f.value==='boolean')) continue;
      if(!f.updatedAt && !f.promptNotes?.trim?.() && f.value===window.__reportDefaultTexts?.[id]?.[fieldId])continue;
      if (f.promptNotes?.trim?.() || (['manual','ai','previous','planning'].includes(f.source) && !isEmpty(f.value))){
        edited=true;
        latest=Math.max(latest,stamp(f.updatedAt));
      }
    }
    const a=state.accounting;
    if (id==='accounting' && a && (['accounts','sources','invoices','liabilities','gifts'].some(k=>values(a[k]).length)
        || values(a.assets).some(x=>x && !x.autoFromAccounts && (!isEmpty(x.start)||!isEmpty(x.end))))) {
      edited=true;
      latest=Math.max(latest,stamp(report?.meta?.updatedAt));
      for (const source of values(a.sources)) latest=Math.max(latest,stamp(source?.importedAt));
    }
    return edited?(latest||stamp(meta?.updatedAt)||-1):0;
  }
  function catalog() {
    const groups = new Map(REPORT_GROUPS.map(g=>[g.id,g])),hasCase=loaded();
    const all = REPORTS.map(r=>{
      const path=[];
      for(let id=r.group;groups.has(id)&&!path.includes(id);id=groups.get(id).parent)path.unshift(id);
      const top=path[0] || 'other';
      const category=path.map(id=>groups.get(id).title).join(' · ') || 'Weitere Dokumente';
      const draft=hasCase&&!isOffice(r)?draftDate(r.id):0;
      const title=titles[r.id]||(r.id==='remuneration_pdf'?r.title+' (Vordruck)':r.title);
      const required=allSchemaFields(r.id).some(f=>f.required);
      const original=!!OFFICIAL_PDF_TEMPLATES[r.id]?.ready && !dokOhneOriginalvorlage(r.id);
      const search=[title,r.title,category, shortcuts[top]?.[0],r.template,r.icon,r.keywords,r.searchTerms,r.aliases,
        r.id==='closing'?'Abschlussbericht':''].flat().filter(Boolean).join(' ');
      const key=[...new Set(norm(search+' '+search.normalize('NFD')).split(' '))].join(' ');
      return {id:r.id,title,category,top,path,group:r.group,office:isOffice(r),draft,original,key,
        completion:required && hasCase?reportCompletion(r.id):null};
    });
    const categories=[...new Set(all.map(r=>r.top))].map(id=>{
      const title=groups.get(id)?.title || 'Weitere Dokumente';
      const [short,symbol]=shortcuts[id]||[title,'file'];
      return {id,title,short,symbol,count:all.filter(d=>d.top===id).length};
    });
    return {all,categories};
  }
  function fieldCaseId(){
    if(!window.__adSnapshotId)return '';
    const active=currentCase();
    if(window.__adFallAktuell&&String(window.__adFallAktuell)!==active)return '';
    const record=values(window.caseRegistry).find(r=>String(r.id)===active);
    return String(record?.adCaseId||active);
  }
  function recent(all) {
    if (!loaded()) return [];
    const key=currentCase(),offlineKey=fieldCaseId(),entries=[];
    const reports=new Map(all.filter(r=>!r.office).map(r=>[r.id,r]));
    const belongs=entry=>entry?.id && (!entry.caseId || [key,offlineKey].includes(String(entry.caseId))) &&
      !entry.__buero && !entry.deletedAt && !isOffice({id:entry.reportId,group:entry.group});
    const add=(kind,id,reportId,date,title,status)=>{
      entries.push({kind,id:String(id),reportId,date:Math.max(0,date),
        title:String(title||'').trim()||reports.get(reportId)?.title||'Dokument',status});
    };
    for(const r of reports.values()) {
      if(!r.draft) continue;
      const fields=state.reports?.[r.id]?.fields;
      const ref=r.id==='free_document'&&(fields?.free_reference?.value||fields?.free_subject?.value);
      add('draft',r.id,r.id,r.draft,ref||r.title,'In Arbeit');
    }
    if(permissions('menuCaseFile','menuCaseFileArchive')) for(const a of values(state.archives)){
      if (belongs(a)&&a.reportId) add('archive',a.id,a.reportId,stamp(a.archivedAt||a.updatedAt),
        a.customName||a.displayName||a.title,'Archiv');
    }
    if(permissions('menuCaseFile','menuCaseFileSendHistory')) for(const h of values(state.ui?.exportHistory)){
      if (!belongs(h) || h.status==='cancelled') continue;
      const channels=values(h.confirmedChannels);
      const printed=h.status==='printed'||channels.includes('print');
      const sent=h.status==='sent'||channels.some(v=>v!=='print')||(!printed&&h.sentAt);
      // Ein erstellter Export ist noch kein bestätigter Versand.
      add('history',h.id,h.reportId,stamp(h.sentAt||h.createdAt||h.updatedAt),h.subject||h.documentTitle||h.filename,
        sent?'Versand':printed?'Gedruckt':h.status==='prepared'||h.preparedChannel?'Vorbereitet':'Erstellt');
    }
    if(offlineKey&&permissions('menuFileExplorer')){
      values(window.__adDokumente?.[offlineKey]?.dateien).forEach((file,index)=>{
        if(file?.name)entries.push({kind:'offline',id:String(index),caseId:offlineKey,title:file.name,
          date:stamp(file.updatedAt),status:'Außendienst'});
      });
    }
    return entries.sort((a,b)=>b.date-a.date);
  }
  async function caseFiles(key,signal) {
    const response=await fetch('/api/documents/editor-index?caseId='+encodeURIComponent(key),
      {credentials:'same-origin',cache:'no-store',signal});
    if(!response.ok)throw Error('Dateiablage nicht verfügbar.');
    const data=await response.json();
    if(String(data?.caseId)!==key||!Array.isArray(data.files))throw Error('Dateiliste nicht zugeordnet.');
    return data.files.filter(f=>f?.id && !f.deletedAt && (!f.caseId||String(f.caseId)===key) && (!f.area||f.area==='case'))
      .map(f=>({kind:'file',id:String(f.id),date:stamp(f.updatedAt),title:f.name||'Datei',
        status:'Datei',path:String(f.pfad||''),caseId:key}));
  }
  const filters=[['all','Alle'],['draft','In Arbeit'],['original','Mit Vordruck'],['case','Fallbezogen'],['office','Büroweit']];
  function matches(r,category,filter,q) {
    return (category==='all'||category===r.top||r.path.includes(category))
      && (filter==='all'||(filter==='draft'&&r.draft)||(filter==='original'&&r.original)
          ||(filter==='case'&&!r.office)||(filter==='office'&&r.office))
      && norm(q).split(' ').every(term=>r.key.includes(term));
  }
  function showRecent(parent,items,choose,valid,summaryCount) {
    const header=node('div','dp-files-head'),heading=node('h3','dp-title','Dokumente im Fall');
    const count=node('span','dp-count'),tools=node('div','dp-file-tools');
    const search=node('input'),filter=node('select'),list=node('div','dp-file-list');
    const note=node('div','dp-file-note');
    const abort=new AbortController();
    const available=()=>valid?.()&&permissions('menuFileExplorer')&&parent.isConnected&&!abort.signal.aborted;
    heading.prepend(icon('file'));heading.append(count);
    count.setAttribute('aria-live','polite');
    search.type='search';search.placeholder='Suchen';search.autocomplete='off';
    search.setAttribute('aria-label','Falldokumente durchsuchen');
    filter.setAttribute('aria-label','Falldokumente filtern');
    for(const [key,label] of [['','Alle'],['draft','In Arbeit'],['archive','Archiv'],['history','Ausgaben'],['file','Dateien']])
      filter.append(new Option(label,key));
    const input=node('div','dp-file-search');input.append(icon('search'),search);
    tools.append(input,filter);header.append(heading,tools,note);parent.append(header,list);
    list.setAttribute('role','region');list.setAttribute('aria-label','Dokumente im Fall');list.tabIndex=0;
    note.setAttribute('role','status');
    let all=items,more,opening=false;
    const timeZone=window.__officeTimeZone?.()||'Europe/Berlin';
    const dateFormat=new Intl.DateTimeFormat('de-DE',{day:'2-digit',month:'2-digit',year:'numeric',timeZone});
    const timeFormat=new Intl.DateTimeFormat('de-DE',{hour:'2-digit',minute:'2-digit',timeZone});
    function chooseItem(item){
      if(opening)return;
      if(!valid||item.kind!=='file')return choose(item);
      if(!available())return;
      opening=true;
      note.textContent='Datei wird geprüft …';
      fetch('/api/documents/files/'+encodeURIComponent(item.id)+'/meta',
        {credentials:'same-origin',cache:'no-store',signal:abort.signal})
        .then(async response=>{
          if(!response.ok)throw Error();
          const file=(await response.json())?.file;
          if(!available())return;
          if(!file||file.deletedAt||file.area!=='case'||String(file.caseId)!==item.caseId||
             String(file.id)!==item.id||currentCase()!==item.caseId)throw Error();
          choose({...item,file});
        })
        .catch(()=>{if(available())note.textContent='Datei nicht mehr verfügbar. Bitte die Auswahl erneut öffnen.';})
        .finally(()=>{opening=false;});
    }
    function draw(){
      more?.disconnect();
      const terms=norm(search.value).split(' ').filter(Boolean);
      const hits=all.filter(item=>{
        if(filter.value&&filter.value!==(item.kind==='offline'?'file':item.kind))return false;
        if(!terms.length)return true;
        const key=norm([item.title,item.path,item.status,item.date&&dateFormat.format(item.date)].join(' '));
        return terms.every(t=>key.includes(t));
      });
      count.textContent=all.length===hits.length?String(all.length):hits.length+' / '+all.length;
      if(summaryCount)summaryCount.textContent=all.length;
      list.replaceChildren();list.scrollTop=0;
      if (!hits.length){
        list.append(node('p','dp-empty',terms.length||filter.value?'Keine passenden Dokumente.':
          valid&&!loaded()?'Bitte zuerst einen Fall öffnen.':'Noch keine Dokumente in diesem Fall.'));
        return;
      }
      // In langen Akten erst beim Scrollen weitere Zeilen aufbauen. Suche
      // und Zähler berücksichtigen immer den vollständigen Bestand.
      let offset=0;
      function appendRows(){
        more?.disconnect();
        const fragment=document.createDocumentFragment();
        const end=Math.min(offset+100,hits.length);
        for(;offset<end;offset++){
          const item=hits[offset],row=button('dp-recent-item',item.title,()=>chooseItem(item));
          row.dataset.recent=item.kind;
          const date=node(item.date?'time':'span','',item.date?dateFormat.format(item.date):'Ohne Datum');
          if(item.date)date.dateTime=new Date(item.date).toISOString();
          date.title=date.textContent+(item.date?' · '+timeFormat.format(item.date)+' Uhr':'');
          const meta=node('span','dp-meta');
          meta.append(node('span','dp-status',item.status),date);
          if(item.path)meta.append(node('span','dp-path',item.path));
          row.title=[item.title,date.title,item.path].filter(Boolean).join(' · ');
          row.append(meta,icon('right'));fragment.append(row);
        }
        list.append(fragment);
        if(offset<hits.length){
          const tail=list.lastElementChild;
          if(!window.IntersectionObserver){
            list.append(button('dp-retry','Weitere Dokumente anzeigen',e=>{e.currentTarget.remove();appendRows()}));
            return;
          }
          more=new IntersectionObserver(events=>{
            if(tail.isConnected&&events.some(e=>e.isIntersecting))appendRows();
          },{root:list,rootMargin:'500px'});
          more.observe(tail);
          tail.onfocus=()=>{if(tail===list.lastElementChild)appendRows()};
        }
      }
      appendRows();
    }
    filter.onchange=draw;search.oninput=draw;
    draw();
    async function loadFiles(){
      const key=currentCase();
      note.textContent='Dateiablage wird geladen …';
      try{
        const files=await caseFiles(key,abort.signal);
        if(!available())return;
        note.replaceChildren();
        if(!files.length)return;
        all=items.concat(files).sort((a,b)=>b.date-a.date);
        draw();
      }catch(_error){
        if(!available())return;
        note.replaceChildren('Dateiablage nicht geladen. ',button('dp-retry','Erneut versuchen',loadFiles));
      }
    }
    if(valid&&loaded()&&permissions('menuFileExplorer')&&!window.__adSnapshotId&&
        (window.__appMode==='online'||window.__demoModus))loadFiles();
    const dispose=()=>{abort.abort();more?.disconnect()};
    return dispose;
  }
  function openRecent(item,openDraft) {
    if(item.kind==='file'){
      if(loaded()&&currentCase()===item.caseId&&permissions('menuFileExplorer'))
        return window.openDokumenteModal({editorFile:item.file,folderPath:item.path,valid:caseGuard()});
      return;
    }
    if (!recent(catalog().all).some(r=>r.id===item.id && r.reportId===item.reportId && r.kind===item.kind))
      return toast('Dieser Eintrag ist nicht mehr verfügbar. Bitte die Auswahl erneut öffnen.');
    if (item.kind==='draft') return openDraft(item.id);
    if (item.kind==='offline')return window.__dok.adOeffnen(item.caseId,Number(item.id));
    window.__modalBueroWide=false;
    if (item.kind==='history') return window.phase4OpenHistoryEntry(item.id);
    window.__archiveExpandedV152?.add(item.id);
    window.openArchiveView(item.reportId);
    // Frühere Fassungen bleiben auch nach Entfernen einer eigenen Vorlage erreichbar.
    const select=document.getElementById('archiveReportSelect');
    if(select&&select.value!==String(item.reportId)){
      select.replaceChildren(new Option(item.title,String(item.reportId)));select.disabled=true;
      const create=select.closest('.archive-toolbar')?.querySelector('button');
      if(create)create.hidden=true;
      window.renderArchiveView(item.reportId);
    }
    if(window.__mobileOpenArchiveEntry?.(item.id))return;
    const target=document.getElementById('archiveItemV152-'+item.id);
    target?.scrollIntoView({block:'start'});
    target?.querySelector('.archive-toggle-v152')?.focus({preventScroll:true});
  }
  function renderPicker(dialog,model,actions) {
    const {all,categories,items,name,reference}=model;
    let category='all',filter='all';
    dialog.classList.add('dp-dialog');
    dialog.setAttribute('aria-labelledby','dp-heading');
    const header=node('header','dp-head'),heading=node('h2','', 'Dokumenteneditor');
    heading.id='dp-heading';
    const close=button('dp-close','Zurück',actions.close,'back');
    const who=node(actions.switchCase?'button':'div','dp-who');
    const avatar=node('b','dp-avatar',name.split(/\s+/).slice(0,2).map(s=>s[0]).join('').toLocaleUpperCase('de'));
    avatar.setAttribute('aria-hidden','true');
    const label=node('div');
    label.append(node('strong','',name),node('small','',reference||'Geöffneter Fall'));
    who.append(avatar,label);
    if(actions.switchCase){
      who.type='button';
      who.title='Fall wechseln';
      who.setAttribute('aria-haspopup','dialog');
      who.setAttribute('aria-label','Fall wechseln · '+name+(reference?' · '+reference:''));
      who.append(icon('right'));
      who.onclick=actions.switchCase;
    }
    header.append(close,heading,who);
    const layout=node('div','dp-layout'),side=node('nav','dp-side'),area=node('section','dp-area'),last=node('aside','dp-last');
    side.setAttribute('aria-label','Kategorien');
    const available=[{id:'all',title:'Alle Vorlagen',short:'Alle Vorlagen',symbol:'all',count:all.length},...categories];
    const compact=node('select','dp-compact');
    compact.setAttribute('aria-label','Kategorie');
    side.append(node('h3','dp-title','Kategorien'));
    for(const c of available) {
      const row=button('dp-category',c.short,()=>select(c.id),c.symbol);
      row.dataset.category=c.id;
      row.title=c.title;
      row.append(node('span','dp-count',c.count));
      side.append(row);
      compact.append(new Option(c.short+' ('+c.count+')',c.id));
    }
    const toolbar=node('div','dp-tools'),searchWrap=node('div','dp-search'),search=node('input');
    search.type='search';search.placeholder='Vorlage oder Kategorie suchen';search.autocomplete='off';
    search.setAttribute('aria-label','Vorlagen durchsuchen');
    searchWrap.append(icon('search'),search);
    const filterLabel=node('label','dp-filter'),filterSelect=node('select');
    filterSelect.setAttribute('aria-label','Vorlagen filtern');
    for (const [value,text] of filters) filterSelect.append(new Option(value==='all'?'Alle Typen':text,value));
    filterLabel.append(icon('filter'),filterSelect);
    const results=node('div','dp-results');
    const summary=node('div','dp-summary'),status=node('h3','dp-title'),reset=button('dp-reset','Zurücksetzen',clear,'close');
    status.setAttribute('role','status');
    summary.append(status,reset);
    toolbar.append(searchWrap,filterLabel,compact);
    area.append(toolbar,summary,results);
    const dispose=showRecent(last,items,actions.recent,actions.context);
    dialog.addEventListener('close',dispose,{once:true});
    layout.append(side,area,last);
    dialog.replaceChildren(header,layout);
    function select(id){
      category=id;compact.value=id;
      for(const row of side.querySelectorAll('button')) row.setAttribute('aria-pressed',String(row.dataset.category===id));
      draw();
    }
    function clear(){
      filter=filterSelect.value='all';search.value='';select('all');search.focus();
    }
    function draw(){
      const hits=all.filter(r=>matches(r,category,filter,search.value));
      reset.hidden=category==='all'&&filter==='all'&&!search.value;
      const title=search.value?'Suchergebnisse':available.find(c=>c.id===category).short;
      status.replaceChildren(document.createTextNode(title),node('span','dp-count',hits.length));
      results.replaceChildren();
      if(!hits.length){
        results.append(node('p','dp-empty','Keine passende Vorlage. Ändere die Suche oder setze die Filter zurück.'));
        return;
      }
      for(const r of hits){
        const row=node('div','dp-row');
        const open=button('dp-open',r.title,()=>actions.open(r.id));
        open.dataset.template=r.id;
        const tile=node('span','dp-tile');tile.append(icon(r.id==='free_document'?'editor':r.office?'office':'file'));
        const detail=node('small','',r.id==='free_document'?'Freies Schreiben':r.category);
        if (r.completion!==null) {
          const percent=node('span','dp-percent',r.completion+' %');
          percent.title=r.completion+' % der Pflichtfelder ausgefüllt';
          percent.setAttribute('aria-label',percent.title);
          open.append(percent);
        }
        open.querySelector('.dp-copy').append(detail);
        open.prepend(tile);
        const info=button('dp-info','Informationen zu '+r.title,()=>actions.info(r.id),'info',true);
        row.append(open,info);
        results.append(row);
      }
      results.scrollTop=0;
    }
    filterSelect.onchange=()=>{filter=filterSelect.value;draw();};
    compact.onchange=()=>select(compact.value);
    search.oninput=draw;
    search.onkeydown=e=>{
      if(!e.isComposing && e.key==='Enter' && results.querySelectorAll('.dp-open').length===1) results.querySelector('.dp-open').click();
    };
    select('all');
  }
  function caseGuard(authorized=allowed) {
    const owner=state, key=currentCase(), uid=window.__currentUser?.id, mode=window.__appMode,demo=window.__demoModus;
    const snapshot=window.__adSnapshotId;
    return ()=>owner===state && key===currentCase() && uid===window.__currentUser?.id && mode===window.__appMode &&
      demo===window.__demoModus && snapshot===window.__adSnapshotId && authorized();
  }
  // In der Außendienstdatei bleibt der zentrale Wähler der Datei zuständig.
  const canChooseCase=()=>!window.__adSnapshotId && permissions('viewCases','menuCaseOrganization','menuCaseOrgCases');
  const canSwitch=()=>canChooseCase()&&allowed();
  function caseChoice(entry,activeId,activeData){
    const data=entry.state?.caseData||entry.data?.stammdaten||entry.data?.caseData;
    const id=String(entry.id);
    const number=[entry.fileNumber,id===activeId&&activeData?.care?.fileNumber,data?.care?.fileNumber]
      .map(value=>String(value||'').trim()).find(Boolean)||'';
    const label=String(entry.label||'').trim()||'Unbenannter Fall';
    const title=number&&!label.includes(number)?label+' ('+number+')':label;
    return {id,label,title,fileNumber:number,key:norm(title),hasPortrait:entry.hasPortrait===true};
  }
  async function caseChoices(){
    const same=caseGuard(canChooseCase);
    if(!same())return [];
    const server=window.__appMode==='online'&&!window.__demoModus;
    const data=server?await window.__onlineCaseSync.list(true,true):values(window.caseRegistry);
    if(!same())return [];
    const cases=[],activeId=currentCase();
    for(const entry of data){
      if(!entry?.id||entry.archived||entry.archivedAt||(!server&&!entry.state))continue;
      cases.push(caseChoice(entry,activeId,state.caseData));
    }
    return cases.sort((a,b)=>a.title.localeCompare(b.title,'de',{numeric:true,sensitivity:'base'}));
  }
  // Fachansichten behalten ihre eigenen Einträge, Fallrechte und Wechselwege.
  // Zuordnungsfelder in Formularen sind keine Fallwechsler.
  const caseFields=[
    ['#abCaseSwitcherSel','menuAddressbook'],['#dokuListCaseSelect','menuDocumentation'],
    ['#calFullCaseFilter','menuCalendar'],
    ['[data-tw-filter="caseFilter"],[data-tw-draft="caseFilter"]','menuTasks'],
    ['#frCaseSel,#fristenWorkspace :is(#fd-side-scope,#fd-filter-scope)','menuDeadlines'],
    ['#wiedervorlagenWorkspace :is([data-side="scope"],[data-filter="scope"])'],
    ['#gdpCase','menuCaseFileGoalPlanning'],['#dokBereich','menuFileExplorer'],
    ['#hkCaseSwitcherSel','menuCaseFileCash'],['#hiCaseSwitcherSel','menuCaseFileHealth'],
    ['#apCaseSwitcherSel','menuCaseFileApprovals'],['[onchange*="__srScope"]','menuCaseFileDebtRegulation'],
    ['.housing-case-select-v260','menuCaseFileHousing'],['.fph-case-v260','menuCaseFileFunctionalProfile'],
    ['[onchange*="__bank.fall"]','menuCaseFileBanking'],
    ['.mobile-case-picker-v171[onchange*="__mileageFilterChange"]','menuOfficeMileage'],
    ['[onchange*="__inboxCaseFilter"]','menuOfficeInbox'],
    ['.km-switch select','menuCaseOrgContactMonitor'],
    ['#xcCase','menuCaseOrgCases'],['.mx-advpanel select[onchange*="caseId"]','menuEmail'],
    ['#baCaseSel','menuAddressbook'],['#adFallWahl'],['#mobileStartCaseSelect,#modalCaseSwitcherSel,#covMobileCasePicker,#covCasePicker'],
    ['.vam-case-switch select','menuCaseFileAssets'],['.lum-case-switch select','menuCaseFileLivelihood'],
    ['.ab-case-switcher select,.mobile-case-picker-v171[onchange*="__moduleCaseSwitchGo"]'],
    [':is(.mobile-filter-sheet,.mobile-module-filter) .mobile-module-field select:is([aria-label="Fall"],[aria-label="Fall wechseln"])']
  ];
  const caseFieldSelector='select:is('+caseFields.map(([selector])=>selector).join(',')+')';
  // Auch nach einem Neuaufbau des Moduls gelten die gleichen Fokusmarkierungen.
  const fieldStyle=node('style');
  fieldStyle.textContent=`
    ${caseFieldSelector}:enabled{cursor:pointer;border-radius:7px}
    ${caseFieldSelector}:is(:focus-visible,[aria-expanded=true]){outline:2px solid #3983b5;outline-offset:1px}
    html[data-theme=dark] ${caseFieldSelector}:is(:focus-visible,[aria-expanded=true]){outline-color:#80bee5}
  `;
  document.head.append(fieldStyle);
  function fieldAccess(field){
    if(!(field instanceof HTMLSelectElement)||!field.isConnected||field.matches(':disabled')||field.closest('[hidden],[inert]:not(dialog),[aria-hidden=true]'))return false;
    const match=caseFields.find(([selector])=>field.matches(selector));
    if(!match||!permissions('viewCases'))return false;
    if(field.id==='adFallWahl')return !!window.__adSnapshotId;
    if(field.id==='modalCaseSwitcherSel'&&!permissions('menuCaseFile'))return false;
    if(field.matches('[onchange*="__moduleCaseSwitchGo"]')){
      const handler=field.getAttribute('onchange');
      if(handler.includes("'assets'")&&!permissions('menuCaseFileAssets'))return false;
      if(handler.includes("'livelihood'")&&!permissions('menuCaseFileLivelihood'))return false;
    }
    return !match[1]||permissions(match[1]);
  }
  function fieldChoices(field){
    return [...field.options].filter(o=>!o.hidden&&!o.parentElement.hidden).map(option=>{
      const group=option.closest('optgroup')?.label||'',title=option.label||'Ohne Fallbezug';
      return {id:option.value,title,group,key:norm(title+' '+group),option,disabled:option.matches(':disabled')};
    });
  }
  let touching=null;
  function activateField(e){
    if(e.type==='pointercancel'){touching=null;return}
    const select=e.target.closest?.('select');
    if(!select||select.multiple||select.size>1||select.disabled||e.defaultPrevented||!select.matches(caseFieldSelector))return;
    const typeAhead=e.type==='keydown'&&!e.altKey&&e.key.length===1&&e.key!==' ';
    if(e.type==='keydown'){
      if(e.isComposing||e.metaKey||e.ctrlKey||(!typeAhead&&!['Enter',' ','ArrowDown','ArrowUp','F4'].includes(e.key)))return;
    }else if(e.button!==0)return;
    // Mobiles WebKit sendet an nativen Selects nach pointerdown kein click.
    // Bei einer Scrollgeste bleibt der Dialog geschlossen.
    if(e.type==='pointerdown'&&e.pointerType==='touch'){
      touching={select,id:e.pointerId,x:e.clientX,y:e.clientY};
      // Chromium würde nach pointerup den Dialog bereits mit dem Folgeclick
      // schließen oder eine zufällig unter dem Finger liegende Zeile wählen.
      const finish=event=>{
        select.removeEventListener('touchend',finish);
        select.removeEventListener('touchcancel',finish);
        if(event.type==='touchend'&&event.cancelable)event.preventDefault();
      };
      select.addEventListener('touchend',finish,{passive:false});
      select.addEventListener('touchcancel',finish);
    }
    if(e.type==='pointerup'){
      if(e.pointerType!=='touch')return;
      const start=touching;touching=null;
      if(start?.select!==select||start.id!==e.pointerId||Math.hypot(start.x-e.clientX,start.y-e.clientY)>10)return;
    }
    e.preventDefault();e.stopPropagation();
    if(e.type==='mousedown'||e.type==='pointerdown'||!fieldAccess(select))return;
    switchCase(select,null,{field:select,query:typeAhead?e.key:''});
  }
  // Eingabefelder bleiben native Selects. Änderungen, Formularbindung, Validierung
  // und Entwurfsabfragen laufen durch den jeweiligen Modulhandler.
  for(const name of ['pointerdown','pointerup','pointercancel','mousedown','click','keydown'])document.addEventListener(name,activateField,true);
  // Die Fotokachel gehört nur zum Fallkopf und seiner Liste. Sie bleibt auch
  // während des Ladens und bei ungültigen oder fehlenden Bildern sichtbar.
  function showPortrait(tile,src,zoom=false){
    const placeholder=icon('person');
    tile.hidden=false;
    tile.replaceChildren(placeholder);
    tile.onclick=null;
    tile.removeAttribute('title');
    if(!src)return;
    const image=node('img');
    image.alt=zoom?'Passfoto':'';
    image.decoding='async';
    image.referrerPolicy='no-referrer';
    image.onload=()=>{
      if(placeholder.parentNode!==tile)return;
      tile.replaceChildren(image);
      if(zoom){
        tile.title='Zum Vergrößern klicken';
        tile.onclick=event=>{
          event.stopPropagation();
          document.querySelector('.dp-anchored[open]')?.close();
          if(src===window.__caseFotoGet?.())window.__caseFotoZoom?.();
        };
      }
    };
    image.src=src;
  }
  const photoOf=data=>{
    const src=data?.person?.photo;
    return typeof src==='string'&&/^data:image\/(?:jpe?g|png|gif|webp);base64,/i.test(src)?src:'';
  };
  const headerSources=new WeakMap();
  function refreshPortraits(){
    const src=photoOf(state.caseData);
    for(const id of ['startMiniFoto','miniFoto']){
      const tile=document.getElementById(id);
      if(!tile||headerSources.get(tile)===src)continue;
      headerSources.set(tile,src);
      showPortrait(tile,src,true);
    }
  }
  function sidebarRows(rows,server,activeId,valid,signal){
    const rendered=new Map();
    // Nur sichtbare Treffer der berechtigten Auswahl abrufen. Eine Suche
    // verwendet die Kacheln bis zum Schließen des Wechslers erneut.
    const visible=new IntersectionObserver(items=>{
      for(const {target,isIntersecting} of items){
        if(!isIntersecting||!rows.contains(target)||!valid())continue;
        visible.unobserve(target);
        const id=target.dataset.portrait;
        const src=server?'/api/cases/'+encodeURIComponent(id)+'/portrait':photoOf(window.findCaseEntry?.(id)?.state?.caseData);
        if(src)showPortrait(target,src);
      }
    },{root:rows});
    signal.addEventListener('abort',()=>visible.disconnect());
    return (entry,choose)=>{
      if(rendered.has(entry.id))return rendered.get(entry.id);
      const selected=entry.id===activeId;
      const row=button('dp-switch-row',entry.label,()=>choose(entry));
      const tile=node('span','case-foto');
      tile.setAttribute('aria-hidden','true');
      showPortrait(tile,selected?photoOf(state.caseData):'');
      if(!selected&&(!server||entry.hasPortrait)){
        tile.dataset.portrait=entry.id;
        visible.observe(tile);
      }
      if(entry.fileNumber&&!entry.label.includes(entry.fileNumber)){
        row.querySelector('.dp-copy').append(node('small','',entry.fileNumber));
      }
      row.prepend(tile);
      if(selected)row.append(icon('check'));
      rendered.set(entry.id,row);
      return row;
    };
  }
  let switchOwner,switchSequence=0;
  async function switchCase(source,closeParent,{sidebar=false,targetId='',field=null,chat=false,query=''}={}) {
    source=source||document.querySelector('#startNav [data-document-picker]')||document.activeElement;
    if(!source?.isConnected)return;
    const anchored=sidebar&&source?.matches('.case-mini');
    const permitted=field?()=>fieldAccess(field):chat?()=>canChooseCase()&&permissions('menuAiCase'):sidebar?canChooseCase:canSwitch;
    const existing=document.querySelector('.dp-switch[open]');
    if(existing){
      existing.close();
      if(switchOwner===source)return;
    }
    if(!permitted())return;
    const original=field?field.value:currentCase(),same=caseGuard(permitted),user=window.__currentUser;
    const mode=window.__appMode,demo=window.__demoModus,server=mode==='online'&&!demo;
    const dialog=node('dialog','dp-dialog dp-switch '+(anchored?'dp-anchored':'dp-dropdown'));
    dialog.id='dp-case-dropdown-'+(++switchSequence);
    const originalOption=field?.selectedOptions[0];
    dialog.setAttribute('aria-label',field||!original?'Fall auswählen':'Fall wechseln');
    const close=()=>{if(dialog.open)dialog.close()};
    const search=node('input','dp-switch-search'),status=node('p','dp-switch-status','Fälle werden geladen …');
    const rows=node('div','dp-switch-list');
    search.type='search';search.placeholder=field?'Fall suchen':'Name oder Aktenzeichen';search.autocomplete='off';
    search.value=query;
    search.setAttribute('aria-label','Fälle durchsuchen');status.setAttribute('role','status');
    const bar=node('div','dp-switch-bar');
    bar.append(icon('search'),search,button('dp-switch-close','Schließen',close,'close',true));
    dialog.append(bar,status,rows);
    const listeners=new AbortController();
    const listen=(target,type,fn)=>target.addEventListener(type,fn,{signal:listeners.signal,capture:true});
    let pending='',cases=[];
    const authorized=()=>permitted()&&window.__appMode===mode&&window.__demoModus===demo&&user===window.__currentUser;
    const sourceValid=()=>source.isConnected&&source.getClientRects().length>0&&(!field||field.selectedOptions[0]===originalOption&&field.value===original);
    const valid=()=>dialog.open&&dialog.isConnected&&authorized()&&same()&&sourceValid();
    const sidebarRow=anchored?sidebarRows(rows,server,original,valid,listeners.signal):null;
    function guard(){
      if(!authorized()||(!same()&&(!pending||currentCase()!==pending))||
          (!pending&&!sourceValid()))close();
    }
    const observer=new MutationObserver(guard);
    const escape=e=>{if(dialog.open&&e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();close()}};
    listen(window,'keydown',escape);
    function position(){
      if(!dialog.open||pending)return;
      const r=source.getBoundingClientRect();
      if(!r.width||!r.height)return close();
      const view=window.visualViewport;
      const top=view?.offsetTop||0,left=view?.offsetLeft||0;
      const vh=view?.height||innerHeight,vw=view?.width||innerWidth;
      const pad=anchored?0:6,gap=anchored?2:4;
      const width=Math.min(vw-2*pad,Math.max(r.width,anchored?220:320));
      const x=r.left+width<=left+vw-pad?r.left:r.right-width;
      const below=top+vh-r.bottom-gap-6,above=r.top-top-gap-6;
      const up=!anchored&&below<300&&above>below;
      dialog.style.left=Math.max(left+pad,Math.min(x,left+vw-width-pad))+'px';
      dialog.style.width=width+'px';
      dialog.style.maxHeight=Math.max(0,Math.min(anchored?320:360,up?above:below))+'px';
      dialog.style.top=up?'auto':(r.bottom+gap)+'px';
      dialog.style.bottom=up?(innerHeight-r.top+gap)+'px':'auto';
    }
    dialog.onclose=()=>{
      listeners.abort();observer.disconnect();dialog.remove();
      if(switchOwner===source&&document.querySelector('.dp-switch[open]'))return;
      if(switchOwner===source)switchOwner=null;
      source.removeAttribute('aria-controls');
      if(!anchored||source.classList.contains('case-mini-switchable'))source.setAttribute('aria-expanded','false');
      if(source.isConnected&&same()&&(!document.activeElement||document.activeElement===document.body))source.focus({preventScroll:true});
    };
    // Ein geöffneter Dokumenteneditor lässt nur Nachfahren des Editors zu.
    // Die Liste bleibt Teil dieses Menüs und legt keine zweite Sperre darüber.
    const parent=source.closest('dialog[open]');
    (parent||document.body).append(dialog);
    switchOwner=source;
    source.setAttribute('aria-expanded','true');
    source.setAttribute('aria-controls',dialog.id);
    if(parent)listen(parent,'close',close);
    if(innerWidth<=740&&!anchored)dialog.querySelector('.dp-switch-close').autofocus=true;
    dialog.show();position();
    listen(window,'resize',position);
    if(window.visualViewport){
      listen(window.visualViewport,'resize',position);
      listen(window.visualViewport,'scroll',position);
    }
    const outside=e=>{if(!dialog.contains(e.target)&&!source.contains(e.target))close()};
    listen(document,'pointerdown',outside);listen(document,'focusin',outside);
    listen(document,'click',outside);
    listen(document,'scroll',e=>{
      if(dialog.contains(e.target)||pending)return;
      // Nach einem Klick auf einen Suchtreffer kann die Leiste selbst noch
      // scrollen. Das darf die laufende Prüfung dieses Treffers nicht abbrechen.
      if(!targetId&&e.target.contains(source)&&!e.target.contains(dialog))return close();
      position();
    });
    const size=new ResizeObserver(position);
    size.observe(source);
    listeners.signal.addEventListener('abort',()=>size.disconnect());
    if(field){
      observer.observe(field,{attributes:true});
      const changes=new MutationObserver(()=>{if(dialog.open)close()});
      changes.observe(field,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['disabled','value','hidden','label','selected']});
      listeners.signal.addEventListener('abort',()=>changes.disconnect());
      listen(field,'change',close);
    }
    observer.observe(document.getElementById('startNav'),{childList:true});
    observer.observe(document.getElementById('modalBody'),{childList:true});
    if(innerWidth>740||query)search.focus({preventScroll:true});
    async function choose(entry){
      if(pending)return;
      if(!valid())return close();
      if(field){
        const option=entry.option;
        if(!option.isConnected||option.closest('select')!==field||option.matches(':disabled')||option.hidden||
           option.parentElement.hidden||option.value!==entry.id)return close();
        if(option===originalOption)return close();
        close();
        field.selectedIndex=option.index;
        field.dispatchEvent(new Event('input',{bubbles:true}));
        if(field.isConnected&&field.selectedOptions[0]===option)field.dispatchEvent(new Event('change',{bubbles:true}));
        return;
      }
      if(entry.id===original)return close();
      if(chat&&(!window.__caseChatMaySwitch?.()||!valid()))return;
      pending=entry.id;
      search.disabled=true;
      rows.inert=true;
      status.textContent='Fall wird geöffnet …';
      function leaveWorkspace(){
        // Online wird der Fall bereits vor dem asynchronen Vorlagenabruf
        // aktiviert. Dann darf der alte Bericht auch ohne Dialog nicht offen sein.
        if(!document.getElementById('workspace')?.hidden)goStart();
      }
      try{
        if(server){
          const opened=await window.__onlineCaseSync.open(entry.id,entry.label,{
            documentSwitch:valid,onDocumentSwitch:leaveWorkspace
          });
          if(opened===false)throw new Error('Der Fallwechsel wurde abgebrochen.');
        }else{
          const target=window.findCaseEntry?.(entry.id);
          if(!target?.state||target.archived)throw new Error('Der Fall ist nicht mehr verfügbar.');
          if(!demo&&state.ui?.caseLoaded){
            const snapshot=window.updateActiveCaseSnapshot();
            if(!snapshot?.state)throw new Error('Der aktuelle Fall konnte nicht gesichert werden.');
            window.saveCaseRegistry({strict:true});
          }
          if(!window.switchToCase(entry.id))throw new Error('Der Fall konnte nicht geöffnet werden.');
        }
        if(!authorized()||currentCase()!==entry.id||!caseHasData())throw new Error('Der Fall ist nicht mehr verfügbar.');
        closeParent?.();
        leaveWorkspace();
        if(!dialog.open)return;
        close();
        if(chat){window.closeCaseChat();caseChatSession=null;window.openCaseChat()}
        else if(sidebar)document.querySelector('#startSidebar .case-mini')?.focus({preventScroll:true});
        else desktop(document.querySelector('#startNav [data-document-picker]'));
      }catch(error){
        if(!valid()){close();return}
        pending='';search.disabled=false;rows.inert=false;
        status.textContent='Fallwechsel fehlgeschlagen. '+(error.message||'Bitte erneut versuchen.');
        search.focus({preventScroll:true});
      }
    }
    function draw(){
      const terms=norm(search.value).split(' ');
      const matches=cases.filter(c=>terms.every(t=>c.key.includes(t)));
      const count=matches.length;
      if(field)status.textContent=count?(count===1?'1 Eintrag':count+' Einträge'):
        (cases.length?'Kein passender Eintrag.':'Keine Einträge verfügbar.');
      else status.textContent=count?(count===1?'1 Fall':count+' Fälle'):
        (cases.length?'Kein passender Fall.':'Keine aktiven Fälle verfügbar.');
      rows.replaceChildren();
      let group='';
      for(const entry of matches){
        if(group!==entry.group){
          group=entry.group;
          if(group)rows.append(node('h3','dp-switch-group',group));
        }
        const selected=field?entry.option===originalOption:entry.id===original;
        const row=sidebarRow?sidebarRow(entry,choose):button('dp-switch-row',entry.title,()=>choose(entry),selected?'check':'person');
        if(selected)row.setAttribute('aria-current','true');
        if(entry.disabled)row.disabled=true;
        rows.append(row);
      }
      rows.scrollTop=0;
    }
    try{
      cases=field?fieldChoices(field):await caseChoices();
      if(!valid())return close();
      search.oninput=draw;
      dialog.onkeydown=e=>{
        if(e.isComposing)return;
        const buttons=[...rows.querySelectorAll('button:enabled')];
        if(e.target===search&&e.key==='Enter'&&buttons.length===1){e.preventDefault();buttons[0].click();return}
        if(!['ArrowDown','ArrowUp'].includes(e.key)||!buttons.length)return;
        e.preventDefault();
        const i=buttons.indexOf(e.target),next=i<0?(e.key==='ArrowDown'?0:buttons.length-1):i+(e.key==='ArrowDown'?1:-1);
        (buttons[next]||search).focus();
      };
      draw();
      if(targetId){
        const selected=cases.find(c=>c.id===targetId);
        if(selected)return choose(selected);
        status.textContent='Der gesuchte Fall ist nicht mehr verfügbar.';
      }
    }catch(_error){
      if(!valid())return close();
      search.disabled=true;status.textContent='Fallliste konnte nicht geladen werden. Bitte erneut öffnen.';
    }
  }
  function desktop(source) {
    if(!loaded())return canSwitch()?switchCase(source):toast(allowed()?'Bitte zuerst einen Fall öffnen.':'Keine Berechtigung zur Dokumentenansicht.');
    if(document.querySelector('dialog.dp-dialog[open]'))return;
    if(document.documentElement.classList.contains('mobile-online-active'))return showMobile();
    const dialog=node('dialog'),same=caseGuard(),fromStart=source?.closest('#startNav')!=null||!!document.getElementById('workspace')?.hidden;
    const valid=()=>same()&&loaded();
    let returnFocus=true;
    const close=()=>dialog.close();
    function perform(action) {
      returnFocus=false;
      close();
      if(!valid())return toast('Der aktive Fall hat sich geändert. Bitte öffne die Auswahl erneut.');
      action();
    }
    const open=id=>fromStart?window.openReportFromStart(id):window.openReport(id);
    const model=catalog();
    renderPicker(dialog,{
      ...model, items:recent(model.all),name:fullName()||'Geöffneter Fall',
      reference:[state.caseData.care?.courtName,state.caseData.care?.fileNumber].filter(Boolean).join(' · ')
    },{
      switchCase:canSwitch()?e=>{if(valid())switchCase(e.currentTarget,close)}:null,
      close, open:id=>perform(()=>open(id)),info:id=>perform(()=>window.showDocumentInfo(id)),
      context:valid,recent:item=>perform(()=>openRecent(item,open))
    });
    const guard=()=>{if(!valid()||document.documentElement.classList.contains('mobile-online-active'))close();};
    // Ein Escape schließt nur die oberste Auswahl. Globale Tastenkürzel
    // der dahinterliegenden Leseansicht dürfen diesen Tastendruck nicht nutzen.
    const escape=e=>{
      if(e.key!=='Escape'||!dialog.open||document.querySelector('.dp-switch[open]'))return;
      e.preventDefault();e.stopImmediatePropagation();close();
    };
    window.addEventListener('keydown',escape,true);
    const observer=new MutationObserver(guard);
    observer.observe(document.documentElement,{attributeFilter:['class']});
    observer.observe(document.getElementById('startNav'),{childList:true});
    observer.observe(document.getElementById('nav'),{childList:true});
    dialog.onclose=()=>{
      window.removeEventListener('keydown',escape,true);
      observer.disconnect();
      dialog.remove();
      if(returnFocus && valid() && source?.isConnected)source.focus({preventScroll:true});
    };
    dialog.onclick=e=>{if(e.target===dialog)close();};
    document.body.append(dialog);dialog.showModal();
    if(innerWidth>740)dialog.querySelector('input').focus({preventScroll:true});
  }
  // Den nativen Mobil-Editor einschließlich des eigenen Rechnungslegungsablaufs
  // beibehalten. Position und Filter gelten nur für denselben aktiven Fall.
  let library,session;
  function showMobile() {
    if(!document.documentElement.classList.contains('mobile-online-active'))return false;
    const ui=window.__mobileUI;
    ui.closeSheet();window.closeModal();
    if(!allowed()){toast('Keine Berechtigung zur Dokumentenansicht.');return false;}
    if(!session?.same())session={same:caseGuard(),category:'all',query:'',filter:'all',scroll:0};
    const s=session,{all}=catalog();
    const body=node('div'),tools=node('div','mdl-tools'),search=node('input','mdl-search'),count=node('p','mdl-count');
    if(canSwitch()){
      const change=button('dp-mobile-switch',loaded()?'Fall wechseln':'Fall auswählen',e=>{
        if(ensure())switchCase(e.currentTarget,()=>{if(library?.root.isConnected)window.closeModal()});
      },'person');
      change.setAttribute('aria-haspopup','dialog');change.append(icon('right'));body.append(change);
    }
    const list=node('div','mdl-list'),last=node('details','dp-mobile-last'),history=node('div','dp-last');
    const groups=new Map(REPORT_GROUPS.map(g=>[g.id,g]));
    const groupTitle=id=>all.find(r=>r.group===id)?.category||groups.get(id)?.title;
    if(!groups.has(s.category))s.category='all';
    function ensure(){
      if (s.same())return true;
      if(library?.root.isConnected)window.closeModal();
      toast('Der aktive Fall hat sich geändert. Bitte öffne die Auswahl erneut.');return false;
    }
    function save(){s.scroll=library.content.scrollTop;}
    function select(id){if(ensure()){save();window.__mobileDocumentEditor.open(id,showMobile);}}
    const items=recent(all),summaryCount=node('span','dp-count');
    const summary=node('summary','', 'Dokumente im Fall');
    summary.prepend(icon('file'));summary.append(summaryCount,icon('right'));
    last.append(summary,history);last.open=!!s.expanded;
    last.ontoggle=()=>s.expanded=last.open;
    s.dispose?.();
    s.dispose=showRecent(history,items,item=>{
      if(!ensure())return;
      save();
      if(item.kind!=='draft')window.closeModal();
      openRecent(item,select);
    },s.same,summaryCount);
    search.type='search';search.placeholder='Vorlage oder Kategorie suchen';search.setAttribute('aria-label','Dokumente durchsuchen');search.value=s.query;
    count.setAttribute('role','status');tools.append(search,count);body.append(tools,last,list);
    library=ui.createView({title:'Dokumenteneditor',subtitle:loaded()?fullName():'Kein Fall geladen',
      onBack:()=>{save();window.closeModal();goStart();},
      actions:[{label:'Dokumente suchen',icon:'search',iconOnly:true,onClick:()=>search.focus()},
        {label:'Dokumente filtern',icon:'filter',iconOnly:true,onClick:filter}],body});
    ui.mount('report-library',library,'mobile-document-library');
    function draw(){
      list.replaceChildren();
      const hits=all.filter(r=>matches(r,s.category,s.filter,s.query));
      count.textContent=[hits.length+' von '+all.length+' Vorlagen',s.category!=='all'&&groupTitle(s.category),
        s.filter!=='all'&&filters.find(([v])=>v===s.filter)?.[1]].filter(Boolean).join(' · ');
      for(const category of new Set(hits.map(r=>r.category))){
        const section=node('section');section.append(node('h3','mdl-group',category));
        for(const report of hits.filter(r=>r.category===category)) {
          const row=button('mdl-row',report.title,()=>select(report.id));
          row.dataset.mobileReport=report.id;row.setAttribute('aria-label',report.title);
          if(report.completion!==null)row.firstChild.append(node('small','',report.completion+' % der Pflichtfelder ausgefüllt'));
          row.append(icon('right'));section.append(row);
        }
        list.append(section);
      }
      if(!hits.length)list.append(node('p','mdl-empty','Keine passende Vorlage. Bitte Suche oder Filter ändern.'));
    }
    function filter(){
      save();
      let category=s.category,kind=s.filter;
      const form=node('div','mobile-module-filter');
      const select=ui.field(form,'Kategorie',[['all','Alle Kategorien'],...REPORT_GROUPS.map(g=>[g.id,groupTitle(g.id)])],category,v=>category=v);
      const type=ui.field(form,'Vorlagen filtern',filters,kind,v=>kind=v);
      ui.openFilter({title:'Dokumente filtern',content:form,
        onReset:()=>{select.value=category=type.value=kind='all';},
        onApply:()=>{if(ensure()){s.category=category;s.filter=kind;s.scroll=0;showMobile();}}});
    }
    search.oninput=()=>{s.query=search.value;s.scroll=0;draw();};
    draw();library.content.scrollTop=s.scroll;
    return true;
  }
  function clearMobile(){
    if(!library)return;
    if(!session.same()||!document.documentElement.classList.contains('mobile-online-active')){
      const visible=library.root.isConnected;
      session.dispose?.();library.root.remove();library=null;session=null;
      if(visible)window.closeModal();
    }
  }
  window.openMobileDocumentLibrary=showMobile;
  window.openDocumentPicker=desktop;
  window.__mainMenuCases={
    refreshPortraits,
    list:caseChoices,
    open:(source,targetId)=>switchCase(source,null,{sidebar:true,targetId}),
    field:(select,trigger=select)=>switchCase(trigger,null,{field:select}),
    chat:source=>switchCase(source,null,{chat:true})
  };
  refreshPortraits();
  const mobileGuard=new MutationObserver(clearMobile);
  mobileGuard.observe(document.documentElement,{attributeFilter:['class']});
  mobileGuard.observe(document.getElementById('startNav'),{childList:true});
})();
