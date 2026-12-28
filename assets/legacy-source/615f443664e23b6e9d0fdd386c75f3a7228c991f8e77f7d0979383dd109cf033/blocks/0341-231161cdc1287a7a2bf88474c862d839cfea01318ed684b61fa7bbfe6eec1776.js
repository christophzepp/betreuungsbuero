
(function(){
  if(window.__archiveDropBarV159)return; window.__archiveDropBarV159=true;

  function activeReportId(){return typeof currentReport!=='undefined'?currentReport:null}
  function ui(){state.ui=state.ui||{};return state.ui}
  function loadedTemplateId(rid){return (ui().loadedTemplate&&ui().loadedTemplate[rid])||''}
  function setLoadedTemplateId(rid,id){ui().loadedTemplate=ui().loadedTemplate||{};if(id)ui().loadedTemplate[rid]=id;else delete ui().loadedTemplate[rid]}
  function fieldsSig(rid){try{const r=state.reports&&state.reports[rid];return r?JSON.stringify(r.fields||{}):''}catch(_e){return ''}}
  function reportHasContent(rid){const r=state.reports&&state.reports[rid];if(!r||!r.fields)return false;return Object.values(r.fields).some(f=>f&&typeof isEmpty==='function'&&!isEmpty(f.value))}
  function archTitle(a){try{return typeof window.archiveDisplayName==='function'?window.archiveDisplayName(a):(a.customName||a.title||'Archivfassung')}catch(_e){return a&&(a.customName||a.title)||'Archivfassung'}}
  function archDate(a){try{return typeof formatArchiveDate==='function'?formatArchiveDate(a.archivedAt):new Date(a.archivedAt).toLocaleDateString('de-DE')}catch(_e){return ''}}
  function listFor(rid){try{return typeof archivesForReport==='function'?archivesForReport(rid):(state.archives||[]).filter(a=>a.reportId===rid)}catch(_e){return []}}

  function ensureBar(){
    const topbar=document.querySelector('#workspace .topbar');
    if(!topbar)return null;
    let bar=document.getElementById('archiveDropBar');
    if(!bar){bar=document.createElement('div');bar.id='archiveDropBar';bar.className='archdrop hidden';topbar.insertAdjacentElement('afterend',bar)}
    return bar;
  }

  function loadTemplate(id){
    const rid=activeReportId();if(!rid)return;
    const a=(typeof findArchiveById==='function')?findArchiveById(id):(state.archives||[]).find(x=>String(x.id)===String(id));
    if(!a){if(typeof toast==='function')toast('Archivfassung nicht gefunden.');return}
    let archivedNow=false;
    const sig=fieldsSig(rid), lastSig=(ui().barLoadedSig&&ui().barLoadedSig[rid])||'';
    // Aktuellen Stand vorher sichern, sofern er Inhalt hat UND seit dem letzten Laden ueber die
    // Leiste veraendert wurde (verhindert redundante Schnappschuesse beim reinen Umschalten).
    if(reportHasContent(rid)&&sig!==lastSig){try{if(typeof archiveCurrent==='function'){archiveCurrent();archivedNow=true}}catch(_e){}}
    try{if(typeof applyArchiveAsTemplate==='function')applyArchiveAsTemplate(a,false)}catch(_e){}
    setLoadedTemplateId(rid,id);
    ui().barLoadedSig=ui().barLoadedSig||{};ui().barLoadedSig[rid]=fieldsSig(rid);
    try{if(typeof saveState==='function')saveState()}catch(_e){}
    render();
    if(typeof toast==='function')toast(archivedNow?'Vorheriger Stand archiviert. Archivfassung als Vorlage geladen.':'Archivfassung als Vorlage geladen.');
  }

  /* Icons im Stroke-Stil der Software (wie ime-Toolbar/Statusleisten). */
  const AD_ICON_ARCHIV='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8"/><path d="M10 12h4"/></svg>';
  const AD_ICON_INFO='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="11" x2="12" y2="16"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>';
  const AD_ICON_LINKS='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="14 6 8 12 14 18"/></svg>';
  const AD_ICON_RECHTS='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="10 6 16 12 10 18"/></svg>';
  const AD_ICON_HAKEN='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';
  const AD_ICON_X='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>';
  const AD_ICON_OK='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.27"/></svg>';
  const AD_ICON_ZAHNRAD='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.08a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>';
  const AD_INFO_TEXT='Anklicken lädt die gespeicherten Angaben der Fassung als Vorlage in das aktuelle Dokument. Der bisherige Stand wird vorher automatisch als eigene Archivfassung gesichert – es geht nichts verloren.';

  function angabenZahl(a){try{const f=(a.data&&a.data.fields)||{};return Object.values(f).filter(x=>x&&(typeof isEmpty==='function'?!isEmpty(x.value):(x.value!=null&&String(x.value).trim()!==''))).length}catch(_e){return 0}}
  function zeitraumDE(a){try{const fm=x=>{if(!x)return '';const d=new Date(x);return isNaN(d)?String(x):d.toLocaleDateString('de-DE')};if(!a.periodFrom&&!a.periodTo)return '';return 'Zeitraum '+(fm(a.periodFrom)||'…')+' – '+(fm(a.periodTo)||'…')}catch(_e){return ''}}
  function metaZeile(teile){return '<span class="archdrop-card-meta">'+teile.map(t=>'<span class="t">'+esc(t)+'</span>').join('<span class="dot"></span>')+'</span>'}

  function delArchive(id){
    const rid=activeReportId();
    const vorher=(state.archives||[]).length;
    /* nutzt die vorhandene Archivverwaltungs-Routine (inkl. Sicherheitsabfrage, Favoriten-Aufraeumen
       und Toast); renderArchiveView darin ist ohne offenes Archiv-Modal ein No-op. */
    try{if(typeof deleteArchive==='function')deleteArchive(id,rid)}catch(_e){}
    if((state.archives||[]).length===vorher)return;
    if(String(loadedTemplateId(rid))===String(id)){setLoadedTemplateId(rid,'');try{if(typeof saveState==='function')saveState()}catch(_e){}}
    render();
  }

  function wire(bar){
    const rid=activeReportId();
    const cards=bar.querySelector('#archdropChips');
    if(cards){
      /* Ziehen-zum-Scrollen: erst ab 5px Bewegung gilt es als Ziehen, sonst bleibt es ein Klick.
         zog wird erst NACH dem (synchron auf pointerup folgenden) click zurueckgesetzt, damit ein
         Loslassen am Ende des Ziehens nicht versehentlich eine Fassung laedt. */
      let down=false,zog=false,startX=0,startLeft=0;
      cards.addEventListener('pointerdown',e=>{if(e.button!==0)return;down=true;zog=false;startX=e.clientX;startLeft=cards.scrollLeft});
      cards.addEventListener('pointermove',e=>{if(!down)return;const dx=e.clientX-startX;if(!zog&&Math.abs(dx)>5){zog=true;cards.classList.add('dragging');try{cards.setPointerCapture(e.pointerId)}catch(_e){}}if(zog)cards.scrollLeft=startLeft-dx});
      const ende=()=>{down=false;cards.classList.remove('dragging');setTimeout(()=>{zog=false},0)};
      cards.addEventListener('pointerup',ende);cards.addEventListener('pointercancel',ende);
      cards.addEventListener('wheel',e=>{if(!e.deltaY)return;e.preventDefault();cards.scrollLeft+=e.deltaY},{passive:false});
      cards.addEventListener('click',e=>{if(zog)return;if(e.target.closest('.archdrop-del'))return;const c=e.target.closest('.archdrop-card');if(c&&c.dataset.arch)loadTemplate(c.dataset.arch)});
      cards.addEventListener('keydown',e=>{if(e.key!=='Enter'&&e.key!==' ')return;const c=e.target.closest('.archdrop-card');if(c&&c.dataset.arch){e.preventDefault();loadTemplate(c.dataset.arch)}});
      cards.querySelectorAll('.archdrop-del').forEach(b=>b.addEventListener('click',e=>{e.stopPropagation();delArchive(b.dataset.del)}));
    }
    bar.querySelectorAll('.archdrop-nav').forEach(b=>b.addEventListener('click',()=>{if(cards)cards.scrollBy({left:260*Number(b.dataset.nav||1),behavior:'smooth'})}));
    const manage=bar.querySelector('.archdrop-manage');
    if(manage)manage.addEventListener('click',()=>{try{if(typeof openArchiveView==='function')openArchiveView(rid)}catch(_e){}});
    const clr=bar.querySelector('[data-clear]');
    if(clr)clr.addEventListener('click',e=>{e.stopPropagation();setLoadedTemplateId(rid,'');try{if(typeof saveState==='function')saveState()}catch(_e){}render()});
    const arch=bar.querySelector('[data-archivieren]');
    if(arch)arch.addEventListener('click',()=>{try{if(typeof window.archiveCurrentAndEdit==='function')window.archiveCurrentAndEdit()}catch(_e){}});
  }

  function render(){
    if(typeof state==='undefined'||!state)return;
    const bar=ensureBar();if(!bar)return;
    const rid=activeReportId();
    const ws=document.getElementById('workspace');
    if(!rid||!ws||ws.classList.contains('hidden')){bar.classList.add('hidden');return}
    const list=listFor(rid);
    bar.classList.remove('hidden');
    const selId=loadedTemplateId(rid);
    const sel=selId?list.find(a=>String(a.id)===String(selId)):null;
    const neueste=list.reduce((m,a)=>(!m||(a.archivedAt||0)>(m.archivedAt||0))?a:m,null);
    const titel='<span class="archdrop-title">'+AD_ICON_ARCHIV+'<span>Archivfassung als Vorlage</span><button type="button" class="archdrop-info" title="'+escAttr(AD_INFO_TEXT)+'" aria-label="Erklärung anzeigen">'+AD_ICON_INFO+'</button></span>';
    const zahnrad='<button type="button" class="archdrop-manage" title="Archiv verwalten – Fassungen ansehen, umbenennen oder löschen">'+AD_ICON_ZAHNRAD+'</button>';
    if(!list.length){
      bar.innerHTML='<div class="archdrop-row leer">'+titel+'<div class="archdrop-empty"><span>Noch keine Archivfassungen zu diesem Dokument – <button type="button" data-archivieren="1">jetzt archivieren</button> sichert den aktuellen Stand als erste Fassung.</span></div>'+zahnrad+'</div>';
      wire(bar);return;
    }
    const karten=list.map(a=>{
      const aktiv=String(a.id)===String(selId);
      const n=angabenZahl(a);
      const notiz=a.notes?String(a.notes).replace(/\s+/g,' ').trim():'';
      const badge=aktiv?'<span class="archdrop-badge geladen">Geladen</span>':(neueste&&String(a.id)===String(neueste.id)?'<span class="archdrop-badge neu">Neueste</span>':'');
      const meta1=[archDate(a),zeitraumDE(a)].filter(Boolean);
      const meta2=[n+(n===1?' Angabe':' Angaben'),notiz?notiz.slice(0,60):''].filter(Boolean);
      return '<div class="archdrop-card '+(aktiv?'active':'')+'" role="button" tabindex="0" data-arch="'+escAttr(a.id)+'" title="'+escAttr(archTitle(a)+(notiz?' – '+notiz.slice(0,300):''))+'"><button type="button" class="archdrop-del" data-del="'+escAttr(a.id)+'" title="Diese Archivfassung löschen (mit Sicherheitsabfrage)" aria-label="Archivfassung löschen">'+AD_ICON_X+'</button><span class="archdrop-check">'+AD_ICON_HAKEN+'</span><span class="archdrop-card-top"><span class="archdrop-card-name">'+esc(archTitle(a))+'</span>'+badge+'</span>'+metaZeile(meta1)+(meta2.length?metaZeile(meta2):'')+'</div>';
    }).join('');
    const mitte='<button type="button" class="archdrop-nav" data-nav="-1" aria-label="Nach links blättern">'+AD_ICON_LINKS+'</button><div class="archdrop-cards" id="archdropChips">'+karten+'</div><button type="button" class="archdrop-nav" data-nav="1" aria-label="Nach rechts blättern">'+AD_ICON_RECHTS+'</button>';
    const foot=sel
      ?'<div class="archdrop-foot"><span class="okico">'+AD_ICON_OK+'</span><span class="stx">Vorlage geladen: <b>'+esc(archTitle(sel))+'</b> <span class="quelle">('+esc(archDate(sel))+' · '+angabenZahl(sel)+' Angaben übernommen)</span></span><span class="v-hinweis">Übernommene Felder tragen das Herkunftskennzeichen „V“</span><button type="button" data-clear="1" title="Nur die Anzeige entfernen – das Dokument bleibt unverändert">Anzeige entfernen</button></div>'
      :'';
    bar.innerHTML='<div class="archdrop-top">'+titel+'</div><div class="archdrop-row">'+mitte+zahnrad+'</div>'+foot;
    wire(bar);
  }
  window.__renderArchiveDropBar=render;

  // Nutzerwunsch: „Bericht archivieren" archiviert UND oeffnet direkt das Archiv-Bearbeiten-Menue
  // (als Speichermenue), mit der neuen Fassung aufgeklappt und dem Namensfeld fokussiert - so lassen
  // sich Titel und (bereits automatisch vorbefuellte) Notiz sofort anpassen. Die Drag&Drop-Leiste
  // ruft weiterhin nur das stille archiveCurrent() auf (kein Menue mitten im Ladevorgang).
  window.archiveCurrentAndEdit=function(){
    const rid=activeReportId();
    const before=new Set((state.archives||[]).map(a=>String(a.id)));
    try{if(typeof archiveCurrent==='function')archiveCurrent()}catch(_e){}
    const added=(state.archives||[]).find(a=>!before.has(String(a.id)));
    try{if(typeof openArchiveView==='function')openArchiveView(rid)}catch(_e){}
    if(added){
      try{
        window.__archiveExpandedV152=window.__archiveExpandedV152||new Set();
        window.__archiveExpandedV152.add(String(added.id));
        if(typeof window.renderArchiveView==='function')window.renderArchiveView(rid);
      }catch(_e){}
      setTimeout(()=>{try{const el=document.getElementById('archiveNameV148-'+added.id);if(el){el.focus();if(el.select)el.select();el.scrollIntoView&&el.scrollIntoView({block:'center'})}}catch(_e){}},90);
    }
    try{render()}catch(_e){}
  };

  // Bei jedem Dokument-Render mitzeichnen (deckt Dokumentwechsel + Neu-Rendern ab).
  if(typeof window.renderReport==='function'){
    const base=window.renderReport;
    window.renderReport=function(){const r=base.apply(this,arguments);try{render()}catch(_e){}return r;};
    try{renderReport=window.renderReport}catch(_e){}
  }
  window.addEventListener('appLoginReady',()=>{try{render()}catch(_e){}});
  setTimeout(()=>{try{render()}catch(_e){}},600);
})();
