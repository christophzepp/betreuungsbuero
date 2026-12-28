
/* Vermögensaufstellung-Modal (Nutzerwunsch): eigener CRUD-Editor für state.caseData.assets, gespiegelt
   nach dem robusten, id-basierten Handkasse-Muster. Quelle der Wahrheit = caseData; Excel (Blatt „05 -
   Vermögensaufstellung") und Berichte (Jahresbericht/Rechnungslegung/Anfangs-/Endbericht) ziehen daraus.
   Online-Sync passiert automatisch über den saveState->scheduleStammdatenSync-Wrapper (assets ist NICHT
   in STAMMDATEN_EXCLUDE). Editieren betrifft immer den gerade geöffneten Fall (state.caseData). */
(function(){
  function att(s){return window.escAttr?window.escAttr(s==null?'':String(s)):String(s==null?'':s)}
  function esc(s){s=s==null?'':String(s);return window.esc?window.esc(s):s.replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]))}
  function num(v){const n=parseFloat(String(v==null?'':v).replace(',','.'));return isFinite(n)?n:0}
  function euro(n){return (Number(n)||0).toLocaleString('de-DE',{minimumFractionDigits:2,maximumFractionDigits:2})+' €'}
  function nid(){return 'va'+Math.random().toString(36).slice(2,9)}
  function A(){const cd=state.caseData||(state.caseData={});if(!cd.assets||typeof cd.assets!=='object')cd.assets={begin:[],end:[],debtsBegin:[],debtsEnd:[]};for(const k of ['begin','end','debtsBegin','debtsEnd'])if(!Array.isArray(cd.assets[k]))cd.assets[k]=[];return cd.assets}
  function lst(k){return A()[k]}
  function materialize(){const a=A();for(const k of ['begin','end','debtsBegin','debtsEnd'])a[k].forEach(e=>{if(e&&!e.id)e.id=nid()})}
  function caseOpen(){const cd=state.caseData||{},p=cd.person||{},c=cd.care||{};return !!(p.firstName||p.lastName||c.fileNumber)}
  function sum(k){return lst(k).reduce((s,e)=>s+num(e.amount),0)}
  function rowsHTML(k){
    const isDebt=k.indexOf('debts')===0;
    const catCombo=isDebt?'vaDebtCats':'vaAssetCats';
    const catPh=isDebt?'Schuldenart':'Vermögensart';
    return lst(k).map(e=>{
      // Variante 2: aus der Schuldenregulierung gespiegelte Schulden sind hier schreibgeschützt.
      if(isDebt&&e&&e.source==='schuldenregulierung'){
        return `<tr class="va-sr-managed" style="background:#f6f8fb">
          <td style="color:#33475b">${esc(e.category||'')}</td>
          <td style="color:#33475b">${esc(e.details||'')}</td>
          <td style="color:#33475b">${esc(e.institution||'')}</td>
          <td class="hk-amt" style="text-align:right;color:#33475b">${euro(num(e.amount))}</td>
          <td><span title="Diese Schuld wird im Modul „Schuldenregulierung“ gepflegt und ist hier schreibgeschützt. Zum Bearbeiten dort öffnen." style="display:inline-flex;align-items:center;justify-content:center;gap:3px;font-size:10.5px;color:#5a6b7b;white-space:nowrap;cursor:default">🔒 SR</span></td>
        </tr>`;
      }
      return `<tr>
      <td><input data-combo="${catCombo}" autocomplete="off" value="${att(e.category||'')}" placeholder="${catPh}" onchange="window.__vaField('${k}','${e.id}','category',this.value)"></td>
      <td><input value="${att(e.details||'')}" placeholder="Details" onchange="window.__vaField('${k}','${e.id}','details',this.value)"></td>
      <td><input data-combo="sd_institution" autocomplete="off" value="${att(e.institution||'')}" placeholder="Institut" onchange="window.__vaField('${k}','${e.id}','institution',this.value)"></td>
      <td><input class="hk-amt" type="number" step="0.01" value="${att(e.amount!=null?e.amount:'')}" onchange="window.__vaField('${k}','${e.id}','amount',this.value)"></td>
      <td><span class="va-actions"><button class="hk-del" title="Position löschen" onclick="window.__vaDelete('${k}','${e.id}')">×</button>${isDebt?`<button class="btn light" title="Diese Schuld ins Modul „Schuldenregulierung“ übernehmen (künftig dort verwalten)" onclick="window.__vaMigrateDebt('${k}','${e.id}')">→ SR</button>`:''}</span></td>
    </tr>`;
    }).join('')||`<tr><td colspan="5" style="color:var(--muted);padding:8px">Noch keine Position.</td></tr>`;
  }
  function tableHTML(k,label){
    const isDebt=k.indexOf('debts')===0;
    const catHdr=isDebt?'Schuldenart':'Vermögensart';
    const cg=isDebt?'<col style="width:25%"><col style="width:30%"><col style="width:21%"><col style="width:14%"><col style="width:10%">':'<col style="width:27%"><col style="width:33%"><col style="width:24%"><col style="width:11%"><col style="width:5%">';
    return `<div><h4>${esc(label)}</h4>
      <div style="overflow-x:auto"><table class="hk-table">
        <colgroup>${cg}</colgroup>
        <thead><tr><th>${catHdr}</th><th>Details</th><th>Institut</th><th>Wert (€)</th><th></th></tr></thead>
        <tbody>${rowsHTML(k)}</tbody></table></div>
      <div class="va-sec-sum">Summe: ${euro(sum(k))}</div>
      <button type="button" class="btn light" onclick="window.__vaAdd('${k}')">+ Position hinzufügen</button></div>`;
  }
/* Echtzeit-Kollaboration: Patches anderer Fenster/Nutzer zeichnen dieses Modul neu, wenn es
   gerade offen ist (Marker verhindert das Kapern fremder Modale). Tipp-Schutz: während in einem
   Feld des Modals getippt wird, wird NICHT neu gezeichnet (sonst ginge die Eingabe verloren). */
document.addEventListener('betreuung:remote-change',function(ev){
  try{
    var ps=(ev&&ev.detail&&ev.detail.paths)||[];
    if(ps.length&&!ps.some(function(p){return /^(assets|schuldenregulierung)/.test(String(p))}))return;
    var b=document.getElementById('modalBody');
    if(!b||!b.querySelector('.va-view'))return;
    /* Fokus-Schutz (Nutzerfund 2026-07-19): tippt der Nutzer gerade im Modal, wird das
       Neuzeichnen aufgeschoben und beim Verlassen des Feldes nachgeholt statt verworfen. */
    var doRender=function(){var b2=document.getElementById('modalBody');if(b2&&b2.querySelector('.va-view'))render()};
    if(typeof window.__uiSyncWhenIdle==='function'){window.__uiSyncWhenIdle('remoteModal:va',function(){return document.getElementById('modalBody')},doRender);return;}
    var ae=document.activeElement;
    if(ae&&b.contains(ae)&&/^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName))return;
    render();
  }catch(_e){}
});
  function bodyHTML(){
    if(window.__srSyncToAssets)window.__srSyncToAssets();
    materialize();
    const netEnd=sum('end')-sum('debtsEnd'),netBegin=sum('begin')-sum('debtsBegin');
    const hint=caseOpen()?'':'<div class="hk-hint">Es ist kein Fall geöffnet. Bitte zuerst einen Fall öffnen, damit die Positionen im richtigen Fall gespeichert werden.</div>';
    return `<div class="va-view">${hint}${window.__moduleCaseSwitcherHTML?window.__moduleCaseSwitcherHTML('assets','Fall wechseln (lädt die Vermögensdaten dieses Falls zum Bearbeiten)'):''}
      <div class="modal-scroll" style="padding-right:4px">
      <p class="mobile-desktop-context-note-v173" style="color:var(--muted);margin:4px 0 8px">Vermögens- und Schuldenpositionen der betreuten Person. Wird ins Stammdatenblatt „05 - Vermögensaufstellung" exportiert und dient Jahresbericht, Rechnungslegung sowie Anfangs-/Endbericht als Datengrundlage.</p>
      <h4 style="color:#1f4e78">Vermögen</h4>
      <div class="va-grid2">${tableHTML('begin','Anfangsvermögen')}${tableHTML('end','Abschlussvermögen')}</div>
      <h4 style="color:#8a1f1f">Schulden</h4>
      <p class="mobile-desktop-context-note-v173" style="color:var(--muted);font-size:11.5px;margin:-4px 0 6px">Schulden aus dem Modul „Schuldenregulierung“ erscheinen hier automatisch und schreibgeschützt (🔒). Manuell erfasste Schulden können Sie per „→ SR“ dorthin übernehmen.</p>
      <div class="va-grid2">${tableHTML('debtsBegin','Schulden (Anfang)')}${tableHTML('debtsEnd','Schulden (Ende)')}</div>
      <div class="va-net"><span>Nettovermögen Anfang: <span class="${netBegin<0?'neg':''}">${euro(netBegin)}</span></span><span>Nettovermögen Abschluss: <span class="${netEnd<0?'neg':''}">${euro(netEnd)}</span></span></div>
      </div>
    </div>`;
  }
  function docLinks(){
    if(typeof window.__finReportLink!=='function')return '';
    return '<span style="color:var(--muted);font-size:12px;align-self:center">In Bericht übernehmen &amp; öffnen:</span>'+
      window.__finReportLink('annual_assets','Jahresbericht')+window.__finReportLink('accounting','Rechnungslegung')+window.__finReportLink('initial','Anfangsbericht')+window.__finReportLink('closing','Endbericht');
  }
  function render(){if(vamOwned()&&VAM.form){VAM.pending=true;return}if(vamMobile()){vamRender();return}const b=document.getElementById('modalBody');if(!b)return;const sc=b.querySelector('.modal-scroll')||b;const top=sc.scrollTop;b.innerHTML=bodyHTML();const s2=b.querySelector('.modal-scroll')||b;s2.scrollTop=top;}
  window.openVermoegenModal=function(){if(vamMobile()){vamOpen();return}document.getElementById('modalTitle').textContent='Vermögensaufstellung';document.getElementById('modalBody').innerHTML=bodyHTML();document.getElementById('modal').classList.remove('hidden');if(window.__finMountFooterLinks)window.__finMountFooterLinks();};
  window.__vaRender=render;
  /* Kopflose Anlage fuer den Schnelldialog (2026-07-26): wie __vaAdd, aber ohne render() -
     das Vollbild-Modal gehoert in diesem Moment der Falluebersicht. */
  window.__vaQuickCreate=function(k,initial){
    const created=Object.assign({id:nid(),category:'',details:'',institution:'',amount:''},initial||{});
    if(!created.id)created.id=nid();
    lst(k).push(created);
    saveState();
    const b=document.getElementById('modalBody');
    if(b&&b.querySelector('.va-view'))render();
    return created;
  };
  window.__vaAdd=function(k,initial){
    const created=Object.assign({id:nid(),category:'',details:'',institution:'',amount:''},initial||{});
    if(!created.id)created.id=nid();
    lst(k).push(created);
    saveState();
    render();
    return created;
  };
  window.__vaField=function(k,id,key,val){const e=lst(k).find(x=>x.id===id);if(!e)return;e[key]=val;saveState();if(key==='amount')render();};
  window.__vaDelete=function(k,id){if(!confirm('Diese Position wirklich löschen?'))return;const l=lst(k);const i=l.findIndex(x=>x.id===id);if(i>=0)l.splice(i,1);saveState();render();};
  // Bestandsschutz (Variante 2): eine manuell erfasste Schuld einmalig ins Modul „Schuldenregulierung" heben.
  // Rekonstruiert Forderungshöhe (max aus Anfang/Ende) + geleistete Zahlung (Anfang−Ende), entfernt die
  // passenden ungetaggten Einträge aus BEIDEN Spalten, legt die Schuld an → Write-Through fügt sie getaggt neu.
  window.__vaMigrateDebt=function(k,id){
    const a=A();const e=lst(k).find(x=>x.id===id);if(!e||e.source==='schuldenregulierung')return;
    if(typeof window.__srImportFromVermoegen!=='function'){if(window.toast)toast('Modul „Schuldenregulierung" ist nicht verfügbar.');return;}
    if(!confirm('Diese Schuld ins Modul „Schuldenregulierung" übernehmen? Sie wird künftig dort verwaltet und erscheint hier schreibgeschützt.'))return;
    const nrm=v=>(typeof norm==='function'?norm(v):String(v||'').toLowerCase().trim());
    const nk=nrm(e.category)+'|'+nrm(e.details)+'|'+nrm(e.institution);
    const findMatch=arr=>arr.find(x=>x&&x.source!=='schuldenregulierung'&&(nrm(x.category)+'|'+nrm(x.details)+'|'+nrm(x.institution))===nk);
    const beginE=(k==='debtsBegin')?e:findMatch(a.debtsBegin);
    const endE=(k==='debtsEnd')?e:findMatch(a.debtsEnd);
    const beginAmt=beginE?num(beginE.amount):null,endAmt=endE?num(endE.amount):null;
    const haupt=Math.max(beginAmt||0,endAmt||0)||num(e.amount);
    const paid=(beginAmt!=null&&endAmt!=null&&beginAmt>endAmt)?(beginAmt-endAmt):0;
    [['debtsBegin',beginE],['debtsEnd',endE]].forEach(([g,ent])=>{if(ent){const i=a[g].indexOf(ent);if(i>=0)a[g].splice(i,1);}});
    window.__srImportFromVermoegen({glaeubiger:e.institution||'',verwendungszweck:e.details||'',category:e.category||'',hauptforderung:haupt,basisGezahlt:paid});
    render();
    if(window.toast)toast('In Schuldenregulierung übernommen – dort bearbeitbar.');
  };

  // Mobile Vermögensaufstellung: keep the four existing arrays and source-owned debts;
  // explicit form commits preserve row ids and unknown metadata for existing integrations.
  const VAM={root:null,screen:'list',period:'begin',kind:'all',category:'all',institution:'all',source:'all',sort:'original',query:'',searchOpen:false,limit:60,key:'',id:'',form:null,guard:null,caseId:'',caseData:null,baseline:'',pending:false,busy:false};
  const VAM_KEYS=['begin','end','debtsBegin','debtsEnd'];
  function vamMobile(){return !!window.__mobileUI&&document.documentElement.classList.contains('mobile-online-active')}
  function vamCase(){return String(window.__offenerFallId?.()||window.__activeServerCaseId||'')}
  function vamOwned(){return !!VAM.root?.isConnected&&document.querySelector('#modal:not(.hidden) #modalBody')?.contains(VAM.root)}
  function vamCanWrite(){return caseOpen()&&!window.__mwReadOnly&&(typeof permissionValue!=='function'||permissionValue(window.__currentUser,'editCases'))}
  function vamDebt(key){return key==='debtsBegin'||key==='debtsEnd'}
  function vamEditable(key,entry){return vamCanWrite()&&!(vamDebt(key)&&entry?.source==='schuldenregulierung')}
  function vamFind(key,id){return VAM_KEYS.includes(key)?lst(key).find(e=>e.id===id):null}
  function vamName(){try{return fullName()||'Kein Fall geöffnet'}catch(_e){return 'Vermögensaufstellung'}}
  function vamN(tag,cls,text){return window.__mobileUI.node(tag,cls,text)}
  function vamB(label,onClick,extra={}){return window.__mobileUI.button({label,onClick,...extra})}
  function vamLabel(key){return {begin:'Anfangsvermögen',end:'Abschlussvermögen',debtsBegin:'Schulden · Anfang',debtsEnd:'Schulden · Abschluss'}[key]||''}
  function vamOrigin(entry){return entry.source==='schuldenregulierung'?'Schuldenregulierung':String(entry.sourceRef||'').startsWith('bank:')?'Banking':entry.source||'Manuell'}
  function vamValue(value){return value==null||String(value).trim()===''?'Wert offen':euro(num(value))}
  function vamRows(){const keys=VAM.period==='begin'?['begin','debtsBegin']:['end','debtsEnd'],q=VAM.query.trim().toLocaleLowerCase('de');return keys.flatMap(key=>lst(key).map(entry=>({key,entry}))).filter(({key,entry:e})=>(VAM.kind==='all'||(VAM.kind==='debts')===vamDebt(key))&&(VAM.category==='all'||e.category===VAM.category)&&(VAM.institution==='all'||e.institution===VAM.institution)&&(VAM.source==='all'||(VAM.source==='sr')===(e.source==='schuldenregulierung'))&&(!q||[e.category,e.details,e.institution,e.amount,vamOrigin(e)].some(x=>String(x??'').toLocaleLowerCase('de').includes(q)))).sort((a,b)=>VAM.sort==='amount'?num(b.entry.amount)-num(a.entry.amount):VAM.sort==='category'?String(a.entry.category||'').localeCompare(String(b.entry.category||''),'de'):0)}
  function vamMount(options){const view=window.__mobileUI.createView(options);window.__mobileUI.mount('assets',view,'va-view va-mobile-view');window.__finUnmountFooterLinks?.();VAM.root=view.root;VAM.root.dataset.assetsScreen=VAM.screen;view.root.addEventListener('click',event=>{if(VAM.busy){event.preventDefault();event.stopImmediatePropagation()}},true);return view}
  function vamReset(){VAM.guard?.release();VAM.guard=null;VAM.form=null;VAM.baseline='';VAM.pending=false}
  function vamBack(){const run=()=>{vamReset();VAM.screen=VAM.id&&vamFind(VAM.key,VAM.id)?'detail':'list';vamRender()};if(VAM.guard)return VAM.guard.leave(run);VAM.screen='list';VAM.id='';vamRender()}
  function vamRender(){
    if(VAM.form){VAM.pending=true;return}
    window.__srSyncToAssets?.();materialize();
    if(VAM.screen==='detail'&&vamFind(VAM.key,VAM.id))return vamDetail(VAM.key,VAM.id);
    VAM.screen='list';VAM.id='';const body=vamN('div','vam-list');
    vamMount({title:'Vermögensaufstellung',subtitle:vamName(),body,actions:[{label:'Vermögenspositionen durchsuchen',icon:'search',iconOnly:true,onClick:()=>{VAM.searchOpen=!VAM.searchOpen;vamRender();if(VAM.searchOpen)VAM.root.querySelector('[type=search]')?.focus()}},{label:'Vermögensaufstellung filtern',icon:'filter',iconOnly:true,onClick:vamFilter},{label:'Weitere Vermögensaktionen',icon:'more',iconOnly:true,onClick:vamMenu}],footer:vamCanWrite()?[{label:'Position hinzufügen',icon:'plus',primary:true,onClick:()=>vamForm(null,null)}]:[]});
    if(!caseOpen())body.append(vamN('p','vam-notice','Bitte zuerst einen Fall öffnen, um dessen Vermögensaufstellung zu bearbeiten.'));else if(!vamCanWrite())body.append(vamN('p','vam-notice','Schreibgeschützte Ansicht.'));
    const segments=vamN('nav','vam-segments');segments.setAttribute('aria-label','Vermögensstand');for(const [value,label] of [['begin','Anfang'],['end','Abschluss']]){const button=vamB(label,()=>{VAM.period=value;VAM.limit=60;vamRender()});button.setAttribute('aria-pressed',String(VAM.period===value));segments.append(button)}body.append(segments);
    const assetKey=VAM.period, debtKey=VAM.period==='begin'?'debtsBegin':'debtsEnd',assets=sum(assetKey),debts=sum(debtKey),summary=vamN('div','vam-summary');summary.append(vamN('small','','Nettovermögen · '+(VAM.period==='begin'?'Anfang':'Abschluss')),vamN('strong',assets-debts<0?'vam-negative':'',euro(assets-debts)));
    const totals=vamN('div','vam-totals');for(const [label,value] of [['Vermögen',assets],['Schulden',debts]]){const item=vamN('div');item.append(vamN('small','',label),vamN('b','',euro(value)));totals.append(item)}summary.append(totals,vamN('small','vam-total-scope','Gesamtsummen vor Filter'));body.append(summary);
    if(VAM.searchOpen||VAM.query){const wrap=vamN('div','vam-search'),input=vamN('input');input.type='search';input.value=VAM.query;input.placeholder='Kategorie, Details, Institut …';input.setAttribute('aria-label','Positionen durchsuchen');input.oninput=()=>{VAM.query=input.value;VAM.limit=60;fill()};wrap.append(input,vamB('Suche löschen',()=>{VAM.query='';input.value='';fill();input.focus()},{icon:'close',iconOnly:true}));body.append(wrap)}
    const counts=vamN('p','vam-count'),rows=vamN('div','vam-rows');body.append(counts,rows);
    function fill(){const filtered=vamRows();counts.textContent=filtered.length+' von '+(lst(assetKey).length+lst(debtKey).length)+' Positionen';rows.replaceChildren();if(!filtered.length)rows.append(vamN('p','vam-empty',lst(assetKey).length+lst(debtKey).length?'Keine Positionen im aktuellen Filter.':'Für diesen Stand sind noch keine Positionen erfasst.'));
      for(const {key,entry:e} of filtered.slice(0,VAM.limit)){const row=vamN('button','vam-row');row.type='button';row.dataset.assetsKey=key;row.dataset.assetsId=e.id;row.onclick=()=>vamDetail(key,e.id);const top=vamN('div','vam-row-top');top.append(vamN('strong','',e.category||'Position ohne Kategorie'),vamN('strong','vam-amount',vamValue(e.amount)));row.append(top,vamN('small','',vamDebt(key)?'Schulden':'Vermögen'),vamN('p','',e.details||e.institution||'Keine weiteren Angaben'),vamN('small','vam-row-foot',[e.institution,vamOrigin(e)].filter(Boolean).join(' · ')));rows.append(row)}if(filtered.length>VAM.limit)rows.append(vamB('Weitere '+Math.min(60,filtered.length-VAM.limit)+' anzeigen',()=>{VAM.limit+=60;fill()}))
    }fill();
  }
  function vamFilter(){const ui=window.__mobileUI,body=vamN('div','vam-filter');let kind=VAM.kind,category=VAM.category,institution=VAM.institution,source=VAM.source,sort=VAM.sort;const all=VAM_KEYS.flatMap(lst),choices=field=>[...new Set(all.map(e=>e[field]).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'de')).map(x=>[x,x]);
    const draw=()=>{body.replaceChildren();ui.field(body,'Position',[['all','Vermögen und Schulden'],['assets','Vermögen'],['debts','Schulden']],kind,v=>kind=v);ui.field(body,'Kategorie',[['all','Alle Kategorien'],...choices('category')],category,v=>category=v);ui.field(body,'Institut',[['all','Alle Institute'],...choices('institution')],institution,v=>institution=v);ui.field(body,'Herkunft',[['all','Alle Positionen'],['manual','Direkt erfasst / importiert'],['sr','Schuldenregulierung']],source,v=>source=v);ui.field(body,'Sortierung',[['original','Reihenfolge der Erfassung'],['category','Kategorie A–Z'],['amount','Höchster Wert zuerst']],sort,v=>sort=v)};draw();ui.openFilter({title:'Vermögensaufstellung filtern',content:body,onReset:()=>{kind=category=institution=source='all';sort='original';draw()},onApply:()=>{Object.assign(VAM,{kind,category,institution,source,sort,limit:60});vamRender()}})
  }
  function vamDetail(key,id){const e=vamFind(key,id);if(!e){VAM.screen='list';return vamRender()}VAM.screen='detail';VAM.key=key;VAM.id=id;const body=vamN('div','vam-detail');body.append(window.__mobileUI.section('Position',[['Stand',vamLabel(key)],['Kategorie',e.category],['Details',e.details],['Institut',e.institution],['Wert',vamValue(e.amount)],['Herkunft',vamOrigin(e)]]));
    if(vamDebt(key)&&e.source==='schuldenregulierung')body.append(vamN('p','vam-notice','Diese Schuld wird in der Schuldenregulierung gepflegt. Änderungen und Löschungen erfolgen dort; die Vermögensaufstellung übernimmt den aktuellen Stand automatisch.'));
    if(vamDebt(key)&&vamEditable(key,e))body.append(vamB('In Schuldenregulierung übernehmen',()=>{if(!vamEditable(key,vamFind(key,id)))return;window.__vaMigrateDebt(key,id)}));
    vamMount({kind:'detail',title:vamDebt(key)?'Schuldenposition':'Vermögensposition',subtitle:vamName()+' · '+vamLabel(key),onBack:()=>{VAM.screen='list';VAM.id='';vamRender()},body,actions:vamEditable(key,e)?[{label:'Position löschen',icon:'close',iconOnly:true,onClick:()=>vamDelete(key,id)}]:[],footer:vamEditable(key,e)?[{label:'Bearbeiten',icon:'edit',primary:true,onClick:()=>vamForm(key,id)}]:[]});
  }
  function vamForm(key,id){const existing=id?vamFind(key,id):null;if(!vamEditable(key,existing)||id&&!existing)return;VAM.key=key||'';VAM.id=id||'';VAM.caseId=vamCase();VAM.caseData=state.caseData;VAM.baseline=existing?JSON.stringify(existing):'';VAM.screen='form';const draft=existing||{category:'',details:'',institution:'',amount:''},form=vamN('form','vam-form');form.noValidate=true;form.onsubmit=event=>{event.preventDefault();vamSave()};
    let category;
    if(!existing){const type=window.__mobileUI.field(form,'Position',[['assets','Vermögen'],['debts','Schulden']],VAM.kind==='debts'?'debts':'assets',value=>{if(category)category.dataset.combo=value==='debts'?'vaDebtCats':'vaAssetCats'});type.name='kind';const period=window.__mobileUI.field(form,'Stand',[['begin','Anfang'],['end','Abschluss']],VAM.period,()=>{});period.name='period'}else form.append(vamN('p','vam-form-context',vamLabel(key)));
    for(const [name,label,type] of [['category','Kategorie','text'],['details','Details','textarea'],['institution','Institut','text'],['amount','Wert in €','number']]){const wrap=vamN('label','vam-field'),input=vamN(type==='textarea'?'textarea':'input');if(type!=='textarea')input.type=type;input.name=name;input.value=draft[name]??'';input.setAttribute('aria-label',label);if(type==='number')input.step='0.01';if(name==='category'){category=input;input.dataset.combo=(existing?vamDebt(key):VAM.kind==='debts')?'vaDebtCats':'vaAssetCats';input.autocomplete='off'}if(name==='institution'){input.dataset.combo='sd_institution';input.autocomplete='off'}wrap.append(vamN('span','',label),input);form.append(wrap)}
    VAM.form=form;vamMount({kind:'form',title:id?'Position bearbeiten':'Neue Position',subtitle:vamName()+' · Noch nicht gespeichert',onBack:vamBack,body:form,footer:[{label:'Abbrechen',onClick:vamBack},{label:'Speichern',icon:'check',primary:true,onClick:vamSave}]});VAM.guard=window.__mobileUI.guardForm({root:VAM.root,discard:vamReset});
  }
  function vamCommit(values){
    if(!vamCanWrite()||VAM.caseId!==vamCase()||VAM.caseData!==state.caseData)throw new Error('Der geöffnete Fall hat sich geändert. Bitte die Vermögensaufstellung erneut öffnen.');
    const key=VAM.id?VAM.key:values.kind==='debts'?(values.period==='begin'?'debtsBegin':'debtsEnd'):(values.period==='begin'?'begin':'end');if(!VAM_KEYS.includes(key)||!VAM.id&&(!['assets','debts'].includes(values.kind)||!['begin','end'].includes(values.period)))throw new Error('Bitte Position und Stand auswählen.');
    const existing=VAM.id?vamFind(key,VAM.id):null;if(VAM.id&&(!existing||!vamEditable(key,existing)||JSON.stringify(existing)!==VAM.baseline))throw new Error('Diese Position wurde zwischenzeitlich geändert oder gelöscht. Ihre Eingaben bleiben zur Prüfung erhalten.');
    const amount=String(values.amount??'');if(amount!==''&&!Number.isFinite(Number(amount)))throw new Error('Bitte einen gültigen Wert eingeben.');
    const next={category:String(values.category??''),details:String(values.details??''),institution:String(values.institution??''),amount},entry=existing||{id:nid()},before=existing?{...existing}:null;
    Object.assign(entry,next);if(!existing)lst(key).push(entry);
    try{saveState()}catch(error){if(existing){for(const field of Object.keys(next))if(!Object.prototype.hasOwnProperty.call(before,field))delete entry[field];Object.assign(entry,before)}else{const rows=lst(key),index=rows.indexOf(entry);if(index>=0)rows.splice(index,1)}throw error}
    refreshVaIndicator();return {key,id:entry.id};
  }
  function vamSave(){if(!VAM.form||VAM.busy)return;const invalid=[...VAM.form.querySelectorAll('input,select,textarea')].find(e=>!e.checkValidity());if(invalid){invalid.reportValidity();return}VAM.busy=true;VAM.guard.busy=true;
    try{const result=vamCommit(Object.fromEntries(new FormData(VAM.form)));vamReset();VAM.key=result.key;VAM.id=result.id;VAM.period=result.key==='begin'||result.key==='debtsBegin'?'begin':'end';VAM.screen='detail';vamRender();toast('Position gespeichert.')}catch(error){let box=VAM.form?.querySelector('.vam-error');if(!box&&VAM.form){box=vamN('p','vam-notice vam-error');box.setAttribute('role','alert');VAM.form.prepend(box)}if(box){box.textContent=error.message;box.scrollIntoView({block:'nearest'})}else toast(error.message)}finally{VAM.busy=false;if(VAM.guard)VAM.guard.busy=false}
  }
  function vamDelete(key,id){const e=vamFind(key,id);if(!e||!vamEditable(key,e))return;const snapshot=JSON.stringify(e),caseId=vamCase();window.__mobileUI.openSheet('Position löschen?',body=>{body.classList.add('mobile-module-menu');body.append(vamN('p','',vamLabel(key)+' · '+(e.category||'Position')+' · '+vamValue(e.amount)),vamN('p','',e.details||e.institution||''),vamB('Abbrechen',()=>window.__mobileUI.closeSheet()),vamB('Position endgültig löschen',()=>{const now=vamFind(key,id);if(caseId!==vamCase()||!vamEditable(key,now)||JSON.stringify(now)!==snapshot){window.__mobileUI.closeSheet();toast('Die Position hat sich geändert. Bitte erneut prüfen.');return}const rows=lst(key),index=rows.indexOf(now);rows.splice(index,1);try{saveState()}catch(error){rows.splice(index,0,now);toast('Löschen fehlgeschlagen: '+error.message);return}window.__mobileUI.closeSheet();refreshVaIndicator();VAM.id='';VAM.screen='list';vamRender()}))})}
  function vamReports(){const ui=window.__mobileUI;ui.openSheet('In Bericht übernehmen',body=>{body.classList.add('mobile-module-menu');body.append(vamN('p','','Die Daten werden in den Bericht von '+vamName()+' übernommen. Dieser Fall bleibt anschließend geöffnet.'));const links=vamN('div');links.innerHTML=docLinks();for(const original of links.querySelectorAll('button')){const match=original.getAttribute('onclick')?.match(/__finOpenReport\('([^']+)'\)/);if(!match)continue;body.append(vamB(original.textContent.replace(/^→\s*/,''),()=>{if(!vamCanWrite()||!window.__finOpenReport)return;ui.closeSheet();if(window.__moduleCaseSwitchKeep?.('assets')===false)return;window.__finOpenReport(match[1])}))}})}
  async function vamSwitch(id){if(VAM.busy||!vamOwned()||!window.__moduleCaseSwitchGo||!window.__onlineCaseSync?.open)return;const root=VAM.root,guard=window.__mobileUI.guardForm({root});VAM.busy=true;guard.busy=true;root.setAttribute('aria-busy','true');try{await window.__moduleCaseSwitchGo('assets',id)}finally{VAM.busy=false;guard.release();root.removeAttribute('aria-busy')}}
  function vamMenu(){const ui=window.__mobileUI;ui.openSheet('Vermögensaktionen',body=>{body.classList.add('mobile-module-menu');const add=(label,run)=>body.append(vamB(label,()=>{ui.closeSheet();run()}));if(vamCanWrite())add('In Bericht übernehmen',vamReports);const switcher=window.__moduleCaseSwitcherHTML?.('assets','Fall');if(switcher)add('Fall wechseln',()=>ui.openSheet('Vermögen eines anderen Falls',b=>{const content=vamN('div','vam-case-switch');content.innerHTML=switcher;const select=content.querySelector('select');if(select){select.setAttribute('aria-label','Fall für Vermögensaufstellung');select.onchange=()=>{ui.closeSheet();vamSwitch(select.value)}}b.append(content)}));if(!vamCanWrite())body.append(vamN('p','','Die Ansicht ist schreibgeschützt.'))})}
  function vamOpen(){if(VAM.form&&vamOwned()&&VAM.caseId===vamCase()){VAM.pending=true;return}vamReset();if(VAM.caseId!==vamCase())Object.assign(VAM,{kind:'all',category:'all',institution:'all',source:'all',query:''});VAM.caseId=vamCase();VAM.screen='list';VAM.id='';VAM.limit=60;vamRender()}
  let vamTimer;function vamObserve(){if(vamTimer)return;vamTimer=setTimeout(()=>{vamTimer=null;if(!vamOwned())return;if(VAM.form){if(VAM.caseId!==vamCase()){vamReset();VAM.screen='list';vamRender()}return}if(!vamMobile()){document.getElementById('modalBody').innerHTML=bodyHTML();VAM.root=null;document.getElementById('modalTitle').textContent='Vermögensaufstellung';window.__finMountFooterLinks?.()}},40)}
  window.addEventListener('resize',()=>{if(vamMobile()&&!vamOwned()&&document.querySelector('#modal:not(.hidden) .va-view'))vamOpen();else vamObserve()});
  window.addEventListener('mobileCaseChatReturned',()=>{if(vamOwned()){VAM.guard?.activate();if(!VAM.form)vamRender()}});
  new MutationObserver(vamObserve).observe(document.documentElement,{attributes:true,attributeFilter:['class']});
  window.__assetsMobile={refresh:()=>{if(vamOwned())vamRender()},active:vamOwned};
  function triggerHTML(){return `<button type="button" class="service-accounts-btn no-print" data-vermoegen-menu onclick="window.openVermoegenModal()"><span style="display:flex;align-items:center;gap:9px"><span class="nav-icon-svg"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21h18"></path><path d="M4 21V10l8-5 8 5v11"></path><path d="M9 21v-6h6v6"></path></svg></span><span>Vermögensaufstellung</span></span><span class="ai-status-indicator" data-vermoegen-count title="Vermögenspositionen (Endstand)" style="margin-left:auto">•</span></button>`}
  function install(){document.querySelectorAll('.sidebar-bottom').forEach(box=>{if(box.querySelector('[data-vermoegen-menu]'))return;box.insertAdjacentHTML('beforeend',triggerHTML())})}
  /* Indikator (Nutzerwunsch): Anzahl Vermögenspositionen im Endstand; 0 = neutral. */
  function refreshVaIndicator(){
    let n=0;try{const a=(state.caseData&&state.caseData.assets)||{};n=(Array.isArray(a.end)?a.end:[]).length;}catch(_e){n=0;}
    document.querySelectorAll('[data-vermoegen-count]').forEach(el=>{el.className='ai-status-indicator';el.textContent=n?String(n):'•';el.title=n?(n+' Vermögensposition'+(n===1?'':'en')+' (Endstand)'):'Keine Vermögenspositionen erfasst';});
  }
  window.__refreshVaIndicator=refreshVaIndicator;
  window.addEventListener('appLoginReady',install);
  window.addEventListener('appLoginReady',()=>setTimeout(refreshVaIndicator,900));
  setTimeout(install,720);
  setTimeout(refreshVaIndicator,1200);
  setInterval(refreshVaIndicator,1500);
})();
