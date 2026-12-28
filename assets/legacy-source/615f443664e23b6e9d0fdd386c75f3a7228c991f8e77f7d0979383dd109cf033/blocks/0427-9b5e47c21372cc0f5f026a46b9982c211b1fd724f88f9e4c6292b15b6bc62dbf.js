
(function(){
  'use strict';
  if(!window.__adSnapshotId)return;
  try{document.documentElement.setAttribute('data-ad-runtime','1');}catch(_e){}
  try{window.__currentUser=Object.assign({displayName:'Außendienst',allowCaseManagement:true,canViewAllQualifications:true},window.__currentUser||{});}catch(_e){}
  function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
  function escAttr(s){return esc(s).replace(/`/g,'&#96;');}
  function clone(o){try{return JSON.parse(JSON.stringify(o||{}));}catch(_e){return o||{};}}
  function activeId(){
    try{if(window.__adFallAktuell)return String(window.__adFallAktuell);}catch(_e){}
    try{if(typeof caseIdentityOf==='function'&&typeof state!=='undefined')return String(caseIdentityOf(state)||'');}catch(_e){}
    return '';
  }
  function entryState(entry){
    var aid=activeId();
    try{if(aid&&entry&&String(entry.id)===aid&&typeof state!=='undefined')return state;}catch(_e){}
    return (entry&&entry.state)||null;
  }
  function personName(cd){
    var p=(cd&&cd.person)||{};
    return [p.title,p.firstName,p.lastName].filter(Boolean).join(' ').trim()||'Unbenannter Fall';
  }
  function labelOf(entry){
    var s=entryState(entry),cd=(s&&s.caseData)||{},fn=entry&&entry.fileNumber||cd.care&&cd.care.fileNumber||'';
    var name=(entry&&entry.label)||personName(cd);
    return fn&&name.indexOf(fn)===-1?name+' ('+fn+')':name;
  }
  function caseRows(){
    var rows=[];
    try{rows=(window.caseRegistry||[]).map(function(e){return Object.assign({},e);});}catch(_e){}
    var aid=activeId();
    try{
      if(aid&&typeof state!=='undefined'&&!rows.some(function(e){return String(e.id)===aid;})){
        rows.unshift({id:aid,label:personName(state.caseData||{}),fileNumber:(state.caseData&&state.caseData.care&&state.caseData.care.fileNumber)||'',state:state,archived:false,lastActiveAt:Date.now()});
      }
    }catch(_e){}
    return rows;
  }
  function countReports(s){
    var r=(s&&s.reports)||{},n=0;
    Object.keys(r).forEach(function(k){if(r[k]&&String(r[k].content||r[k].html||'').trim())n++;});
    return n;
  }
  function rowInfo(entry){
    var s=entryState(entry)||{},cd=s.caseData||{},p=cd.person||{},care=cd.care||{},contacts=Array.isArray(cd.contacts)?cd.contacts:[],doku=Array.isArray(cd.documentationEntries)?cd.documentationEntries:[];
    var hasPerson=!!([p.firstName,p.lastName,p.birthDate,care.fileNumber].filter(Boolean).length);
    return {
      id:String(entry&&entry.id||''), label:labelOf(entry), fileNumber:String(entry&&entry.fileNumber||care.fileNumber||''),
      name:personName(cd), hasPerson:hasPerson, contacts:contacts.length, reports:countReports(s), doku:doku.length,
      betreuer:String(care.legalGuardian||care.caregiver||care.betreuer||''), archived:!!(entry&&entry.archived), state:s
    };
  }
  function publicList(){
    return caseRows().map(function(e){
      var r=rowInfo(e);
      return {id:r.id,label:r.label,fileNumber:r.fileNumber,archived:r.archived,hasStammdaten:r.hasPerson,contactsCount:r.contacts,reportsCount:r.reports,dokuCount:r.doku,betreuer:r.betreuer};
    });
  }
  window.__adCaseList=publicList;
  window.__dashAllCases=async function(){
    var seen={},out=[];
    caseRows().forEach(function(e){
      var r=rowInfo(e),s=r.state||{};
      if(!r.id||seen[r.id])return;
      seen[r.id]=1;
      out.push({caseId:r.id,id:r.id,label:r.label,fileNumber:r.fileNumber,archived:r.archived,caseData:s.caseData||{},documentationEntries:(s.caseData&&s.caseData.documentationEntries)||[]});
    });
    return out;
  };
  function badge(kind,text){
    var cls=kind==='ok'?'da-chip ok':kind==='warn'?'da-chip warn':'da-chip';
    return '<span class="'+cls+'">'+esc(text)+'</span>';
  }
  function adminHTML(){
    var rows=caseRows().map(rowInfo),aid=activeId();
    var body=rows.length?rows.map(function(r){
      var inhalte=[];
      if(r.contacts)inhalte.push(r.contacts+' Kontakte');
      if(r.reports)inhalte.push(r.reports+' Formulare');
      if(r.doku)inhalte.push(r.doku+' Doku');
      return '<tr><td>'+esc(r.name)+'</td><td>'+esc(r.fileNumber||'--')+'</td><td>'+(r.hasPerson?badge('ok','vorhanden'):badge('warn','leer'))+'</td><td>'+esc(String(r.contacts))+'</td><td>'+esc(inhalte.join(', ')||'--')+'</td><td>'+esc(r.betreuer||'--')+'</td><td><div class="ad-case-admin-actions">'+(String(r.id)===aid?'<button disabled>Aktiv</button>':'<button data-ad-open-case="'+escAttr(r.id)+'" onclick="window.__adOpenCaseFromAdmin(this)">Öffnen</button>')+'</div></td></tr>';
    }).join(''):'<tr><td colspan="7">Noch keine Fälle angelegt.</td></tr>';
    return '<div class="data-admin-view ad-data-admin-view"><section class="da-section ad-data-admin-section"><div class="da-head"><div class="da-head-main"><div class="da-title">Falldaten</div><div class="da-sub">Lokale Fälle dieser Außendienstdatei. Änderungen werden mit dem Zwischenstand gesichert.</div></div></div><div class="da-row ad-case-admin-toolbar"><span class="da-row-label">Verwalten</span><button type="button" class="btn" onclick="window.__onlineCaseSync.create()">+ Neuer Fall</button></div><div class="da-table-wrap"><div class="bu-table-wrap"><table class="bu-table"><thead><tr><th>Name</th><th>Aktenzeichen</th><th>Stammdaten</th><th>Kontakte</th><th>Inhalte</th><th>Rechtl. Betreuer</th><th>Aktionen</th></tr></thead><tbody>'+body+'</tbody></table></div></div></section></div>';
  }
  function formHTML(){
    return '<div class="ad-case-form"><label>Vorname<input id="adNewFirst" autocomplete="off"></label><label>Nachname<input id="adNewLast" autocomplete="off"></label><label>Geburtsdatum<input id="adNewBirth" placeholder="TT.MM.JJJJ" autocomplete="off"></label><label>Aktenzeichen<input id="adNewFile" autocomplete="off"></label><label>Betreuung seit<input id="adNewStart" type="date" autocomplete="off"></label><label>Gesetzliche Fristen<select id="adNewLegalDeadlines"><option value="suggest" selected>nur vorschlagen</option><option value="create">direkt übernehmen</option></select></label></div><div class="ad-case-form-actions"><button class="primary" onclick="window.__onlineCaseSync.submitNewCase()">Anlegen</button><button onclick="window.__onlineCaseSync.cancelNewCase()">Abbrechen</button></div>';
  }
  function openAdmin(){
    var m=document.getElementById('modal'),t=document.getElementById('modalTitle'),b=document.getElementById('modalBody');
    if(!m||!t||!b)return;
    t.textContent='Datenadministration';
    b.innerHTML=adminHTML();
    m.classList.remove('hidden');
  }
  function openCase(id){
    return Promise.resolve().then(function(){
      if(!id)return false;
      if(typeof window.__adFallWechsel==='function')window.__adFallWechsel(id);
      else if(typeof window.switchToCase==='function')window.switchToCase(id);
      return true;
    });
  }
  window.__adOpenCaseFromAdmin=function(btn){
    var id=btn&&btn.getAttribute&&btn.getAttribute('data-ad-open-case');
    openCase(id).then(openAdmin);
  };
  function createCase(){
    var m=document.getElementById('modal'),t=document.getElementById('modalTitle'),b=document.getElementById('modalBody');
    if(!m||!t||!b)return;
    t.textContent='Neuen Fall anlegen';
    b.innerHTML=formHTML();
    m.classList.remove('hidden');
  }
  function submitNewCase(){
    var first=String(document.getElementById('adNewFirst')?.value||'').trim();
    var last=String(document.getElementById('adNewLast')?.value||'').trim();
    var birth=String(document.getElementById('adNewBirth')?.value||'').trim();
    var file=String(document.getElementById('adNewFile')?.value||'').trim();
    var startRaw=String(document.getElementById('adNewStart')?.value||'').trim();
    var legalMode=String(document.getElementById('adNewLegalDeadlines')?.value||'suggest');
    var startDE='';{var sm=/^(\d{4})-(\d{2})-(\d{2})$/.exec(startRaw);if(sm)startDE=sm[3]+'.'+sm[2]+'.'+sm[1];else if(/^\d{2}\.\d{2}\.\d{4}$/.test(startRaw))startDE=startRaw;}
    if(!first&&!last&&!file){try{toast('Bitte mindestens Name oder Aktenzeichen eintragen.');}catch(_e){}return;}
    var ns=(typeof newState==='function')?newState():{caseData:{},reports:{},archives:[],files:{},ui:{}};
    ns.caseData=ns.caseData||{}; ns.ui=ns.ui||{};
    ns.caseData.person=Object.assign({},ns.caseData.person||{},{firstName:first,lastName:last,birthDate:birth});
    ns.caseData.care=Object.assign({},ns.caseData.care||{},{fileNumber:file});
    if(startDE)ns.caseData.care.startDate=startDE;
    ns.caseData.contacts=Array.isArray(ns.caseData.contacts)?ns.caseData.contacts:[];
    ns.caseData.documentationEntries=Array.isArray(ns.caseData.documentationEntries)?ns.caseData.documentationEntries:[];
    ns.ui.caseLoaded=true;
    try{state=ns;}catch(_e){window.state=ns;}
    try{if(typeof normalizeState==='function')normalizeState();if(typeof ensureState==='function')ensureState();if(typeof deriveCaseData==='function')deriveCaseData();if(typeof seedAllReports==='function')seedAllReports();}catch(_e){}
    if(startDE&&legalMode==='create'){try{if(typeof window.__remGenDeadlines==='function')window.__remGenDeadlines();if(typeof window.__startGenDeadlines==='function')window.__startGenDeadlines();}catch(_e){}}
    try{if(typeof saveState==='function')saveState();}catch(_e){}
    var entry=null;
    try{if(typeof updateActiveCaseSnapshot==='function')entry=updateActiveCaseSnapshot();}catch(_e){}
    if(!entry){
      var id='ad-case-'+Date.now();
      entry={id:id,label:labelOf({state:ns,fileNumber:file}),fileNumber:file,state:clone(ns),archived:false,lastActiveAt:Date.now()};
      try{window.caseRegistry=window.caseRegistry||[];window.caseRegistry.unshift(entry);if(typeof saveCaseRegistry==='function')saveCaseRegistry();}catch(_e){}
    }
    openCase(entry.id).then(openAdmin);
    try{toast('Fall wurde in der Außendienstdatei angelegt.');}catch(_e){}
  }
  function installCaseAdminMenu(){
    document.querySelectorAll('.sidebar-bottom').forEach(function(box){
      if(box.querySelector('[data-case-admin-menu]'))return;
      var btn=document.createElement('button');
      btn.type='button'; btn.className='service-accounts-btn'; btn.dataset.caseAdminMenu='1'; btn.onclick=openAdmin;
      btn.innerHTML='<span style="display:flex;align-items:center;gap:9px"><span class="nav-icon-svg"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7h18"></path><path d="M3 12h18"></path><path d="M3 17h18"></path></svg></span>Datenadministration</span> <span class="ai-status-indicator" data-ad-case-count>'+caseRows().length+'</span>';
      var sicherung=box.querySelector('[data-backup-status-menu]')||[...box.children].find(function(x){return /Sicherung/.test(x.textContent||'');});
      if(sicherung)sicherung.insertAdjacentElement('beforebegin',btn);else box.appendChild(btn);
    });
  }
  function patchOnlineSync(){
    window.__onlineCaseSync=Object.assign({},window.__onlineCaseSync||{},{
      open:openCase,openAdmin:openAdmin,openList:openAdmin,create:createCase,submitNewCase:submitNewCase,cancelNewCase:openAdmin,list:function(){return Promise.resolve(publicList());}
    });
  }
  function sweep(){
    try{
      /* installCaseAdminMenu() lief hier bis 30.08.2026 - der Aufraeumer versteckte den
         frisch gebauten Eintrag aber sofort wieder (WEG_ATTR data-case-admin-menu):
         Leerarbeit je Durchgang. Der programmatische Weg bleibt ueber
         window.__onlineCaseSync.openAdmin() erhalten (patchOnlineSync unten). */
      patchOnlineSync();
      /* [data-backup-menu] stand hier und in der CSS als Selektor ins Leere - das Attribut
         wird nirgends gesetzt (Fund 30.08.2026); wirksam sind data-backup-status-menu und
         die .backup-status-menu-Klasse. */
      document.querySelectorAll('[data-case-list-menu],[data-case-archive-menu],[data-calconn-menu],[data-online-forms-menu],[data-backup-status-menu],.backup-status-menu,.mx-nav-solo,.mx-nav-mini[title="In neuem Fenster öffnen"],[data-mailx-menu] .mx-nav-mini[title^="Synchronisation"]').forEach(function(el){el.style.display='none';el.setAttribute('data-ad-weg','aussendienst-reduziert');});
      document.querySelectorAll('.sidebar-bottom>.ai-direct-menu,.sidebar-bottom>.service-accounts-btn').forEach(function(el){if(/^\s*Sicherung\b/.test(el.textContent||'')){el.style.display='none';el.setAttribute('data-ad-weg','aussendienst-ohne-sicherung');}});
      document.querySelectorAll('[data-phase5-addressbook]').forEach(function(el){el.classList.remove('addressbook-ready','addressbook-missing');});
      document.querySelectorAll('[data-ad-case-count]').forEach(function(el){el.textContent=String(caseRows().length);});
    }catch(e){window.__adKompatFehler=String((e&&e.message)||e);}
  }
  patchOnlineSync();
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',sweep);else sweep();
  try{new MutationObserver(function(){setTimeout(sweep,80);}).observe(document.documentElement,{childList:true,subtree:true});}catch(_e){}
  setTimeout(sweep,500);setTimeout(sweep,1600);
})();
