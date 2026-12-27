'use strict';
(function(){
  if(window.__calendarReminders)return;
  const api='/api/calendar/reminders', $=(sel,root=document)=>root.querySelector(sel);
  const esc=v=>String(v??'').replace(/[<>"'&]/g,ch=>({'<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;','&':'&amp;'}[ch]));
  const de=value=>String(value||'').split('-').reverse().join('.');
  const online=()=>window.__appMode==='online'&&!window.__demoModus&&window.__currentUser?.id;
  const regions={BUND:'Bundesweit',BW:'Baden-Württemberg',BY:'Bayern',BE:'Berlin',BB:'Brandenburg',HB:'Bremen',HH:'Hamburg',
    HE:'Hessen',MV:'Mecklenburg-Vorpommern',NI:'Niedersachsen',NW:'Nordrhein-Westfalen',RP:'Rheinland-Pfalz',SL:'Saarland',
    SN:'Sachsen',ST:'Sachsen-Anhalt',SH:'Schleswig-Holstein',TH:'Thüringen',AUGSBURG:'Augsburg'};
  let view='today',dialog,loaded,sequence=0,displayed=[],busy=false,scope='',filter='',lastError='',seenUser=0,updated=0;
  let hashOpened=false;
  const style=document.createElement('style');
  style.textContent=`
  .cr-banner,.cr-buttons,.cr-nav,.cr-head,.cr-days,.cr-flags,.cr-line{display:flex;align-items:center;gap:7px;flex-wrap:wrap}
  .cr-banner{grid-column:1/-1;width:100%;padding-top:8px;border-top:1px solid var(--line,#d6e0e5);min-width:0}
  .cr-banner[hidden],.cr-fields [hidden],#cr-dialog [hidden]{display:none!important}
  .cr-banner button,#cr-dialog button,.cr-fields button{font:inherit;font-weight:600;cursor:pointer;background:var(--cr-bg,#f0f5f8);color:var(--cr-accent,#14547b);border:1px solid var(--line,#bacfdb);border-radius:8px;min-height:36px;padding:7px 11px;overflow-wrap:anywhere;white-space:normal}
  .cr-banner button{font-size:12px}
  .cr-banner .cr-danger,#cr-dialog .cr-danger,.cr-fields .cr-danger{color:#a62323;background:#fff0eb;border-color:#ffc3b5}
  .cr-banner .cr-attention,#cr-dialog .cr-attention,.cr-fields .cr-attention{color:#744400;background:#fff1cd;border-radius:6px;padding:6px 9px}
  #cr-dialog{--cr-bg:#eef4f7;--cr-accent:#15517a;--cr-muted:#48667a;box-sizing:border-box;padding:0;border:1px solid var(--line,#b9c9d4);border-radius:17px;width:min(760px,96vw);max-width:96vw;max-height:92dvh;background:#fff;color:#203a4c;margin:auto;font:15px/1.45 system-ui,sans-serif;box-shadow:0 12px 52px #0e304635;overflow:hidden}
  #cr-dialog[open]{display:flex;flex-direction:column}
  #cr-dialog::backdrop{background:#0b223775}
  #cr-dialog *,.cr-fields *{box-sizing:border-box;min-width:0}
  .cr-head{justify-content:space-between;flex-wrap:nowrap;padding:14px 18px 8px}
  #cr-dialog h2,#cr-dialog h3{margin:0;color:inherit;font:inherit;font-weight:700;overflow-wrap:anywhere}
  #cr-dialog h2{font-size:21px}
  #cr-dialog h3{font-size:17px}
  #cr-dialog p{margin:5px 0 8px;color:inherit;overflow-wrap:anywhere}
  #cr-dialog small,.cr-fields small{display:block;color:var(--cr-muted,#476273);font-size:13px;overflow-wrap:anywhere}
  .cr-nav{padding:4px 18px 12px;border-bottom:1px solid var(--line,#d7e1e9)}
  #cr-dialog .cr-nav button{flex:1;font-size:13px}
  #cr-dialog button[aria-pressed=true],#cr-dialog button.cr-primary{color:#fff;background:#155780;border-color:#155780}
  #cr-dialog button:disabled{opacity:.62;cursor:default}
  #cr-dialog .cr-body{overflow-y:auto;overscroll-behavior:contain;padding:14px 18px 20px}
  #cr-dialog .cr-entry{border:1px solid var(--line,#d2dfe7);border-radius:11px;margin:10px 0;padding:13px;overflow-wrap:anywhere}
  .cr-line{justify-content:space-between;align-items:baseline}
  #cr-dialog .cr-flag{border-radius:6px;padding:3px 7px;background:var(--cr-bg);color:var(--cr-accent);font-size:13px;font-weight:600}
  #cr-dialog .cr-alert{padding:10px 18px;margin:0}
  #cr-dialog .cr-buttons{margin-top:9px}
  .cr-fields{grid-column:1/-1;min-width:0;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:6px 0}
  #cr-dialog label,.cr-fields label{color:inherit;display:grid;gap:4px;font:inherit;font-size:14px;font-weight:600;min-width:0}
  .cr-fields label.cr-full,.cr-fields .cr-full{grid-column:1/-1}
  #cr-dialog label.cr-check,.cr-fields label.cr-check{display:flex;align-items:center;gap:7px;min-height:36px;cursor:pointer}
  #cr-dialog input:not([type=checkbox]),#cr-dialog textarea,#cr-dialog select,.cr-fields input:not([type=checkbox]),.cr-fields select{width:100%;border:1px solid var(--line,#afc3d2);color:inherit;background:var(--cr-input,#fff);padding:9px;min-height:40px;border-radius:8px;font:inherit;font-weight:400}
  #cr-dialog input[type=checkbox],.cr-fields input[type=checkbox]{width:19px!important;height:19px!important;flex:0 0 19px;margin:0;padding:0;min-height:0;accent-color:#175983}
  #cr-dialog fieldset{margin:12px 0;border:1px solid var(--line,#c9d7dd);border-radius:10px;padding:12px;display:grid;gap:10px}
  #cr-dialog legend{font-weight:700;padding:0 5px}
  html[data-theme=dark] :is(#cr-dialog,.cr-fields,.cr-banner){--cr-accent:#c7e9ff;--cr-muted:#c1d5e0;--cr-bg:#263f50;--cr-input:#182c3a}
  html[data-theme=dark] #cr-dialog{color:#eaf3f8;background:#182b38}
  @media(max-width:620px){
    #cr-dialog{width:100vw;max-width:100vw;max-height:98dvh;border-radius:14px}
    .cr-head,.cr-nav,#cr-dialog .cr-body{padding-left:12px;padding-right:12px}
    #cr-dialog .cr-body{padding-bottom:calc(18px + env(safe-area-inset-bottom))}
    #cr-dialog button,.cr-banner button{min-height:44px}
    .cr-banner button{flex:1 1 98px}
    #cr-dialog .cr-nav button{flex:1 1 40%}
    #cr-dialog :is(input,textarea,select),.cr-fields :is(input,select){font-size:16px!important}
    .cr-fields{grid-template-columns:minmax(0,1fr)}
  }`;
  document.head.append(style);
  async function request(path='',method='GET',body){
    const user=online();
    if(!user)throw new Error('Bürofristen und Handy-Hinweise stehen nach der Online-Anmeldung zur Verfügung.');
    const res=await fetch(api+path,{method,cache:'no-store',credentials:'same-origin',redirect:'error',
      ...(method==='GET'?{}:{headers:{'Content-Type':'application/json'},body:JSON.stringify(body||{})})});
    const result=await res.json().catch(()=>({}));
    if(user!==online())throw new Error('Die Anmeldung hat sich geändert.');
    if(!res.ok)throw new Error(result.error||'Bürofristen konnten nicht geladen werden.');
    return result;
  }
  function parseDays(value){
    const tokens=value.split(/[,;]+/).map(x=>x.trim());
    const days=tokens.map(Number);
    if(tokens.length>15||tokens.some((s,i)=>!/^\d{1,3}$/.test(s)||days[i]>365)||new Set(days).size!==days.length){
      throw new Error('1 bis 15 verschiedene Vorläufe zwischen 0 und 365 eingeben, zum Beispiel 7, 1, 0.');
    }
    return days.sort((a,b)=>b-a);
  }
  const check=(field,label,selected)=>`<label class="cr-check"><input type="checkbox" data-cr-field="${field}" ${selected?'checked':''}>${label}</label>`;
  function choices(selected){
    const users=loaded?.userId===Number(online())?loaded.users:[];
    return '<option value="">Zuständiges Fallkonto</option>'+
      (selected&&!users.some(u=>u.id===Number(selected))?`<option selected value="${esc(selected)}">Zuständigkeit prüfen</option>`:'')+
      users.map(u=>`<option value="${esc(u.id)}" ${u.id===Number(selected)?'selected':''}>${esc(u.name)}</option>`).join('');
  }
  function fields(fr={},caseId,options={}){
    const legacy=options?.legacy===true;
    const days=typeof fr.warningDays==='string'?fr.warningDays:(Array.isArray(fr.warningDays)?fr.warningDays:[7,1,0]).join(', ');
    if(online()&&!loaded)void refresh();
    return `<div class="cr-fields" data-cr-editor ${legacy?'data-cr-legacy':''}>
      <div class="cr-flags cr-full">${check('officeDeadline','Bürofrist',fr.officeDeadline)}
      ${legacy?'':check('critical','Kritisch · einzelner Handy-Hinweis',fr.critical)}</div>
      ${legacy?'<small class="cr-full">Der bisherige Vorlauf bleibt unverändert.</small>':`
      <small data-cr-suggestion class="cr-attention cr-full" ${fr.priority==='high'&&!fr.critical?'':'hidden'}>Hohe Priorität. Als kritisch markieren, wenn ein zusätzlicher Handy-Hinweis gewünscht ist.</small>
      <label>Warnung vor Fälligkeit in Tagen<input data-cr-field="warningDays" maxlength="75" value="${esc(days)}" required></label>
      <label>Warnzeit<input type="time" data-cr-field="warningTime" required value="${esc(fr.warningTime??'08:00')}"></label>
      <small class="cr-full">0 steht für den Fälligkeitstag. Bis zur Erledigung folgt täglich eine Erinnerung. Warnzeiten ändern die Fälligkeit nicht.</small>
      <label class="cr-full">Zuständig für Warnungen<select data-cr-field="responsibleUserId">${choices(fr.responsibleUserId)}</select></label>
      <small class="cr-full">Die aktive Vertretung laut Vertretungsplan erhält Warnungen bei vorhandenem Fallzugriff. Für Handy-Hinweise muss jedes Gerät einmal unter „Einrichtung“ angemeldet werden.</small>`}
    </div>`;
  }
  function read(fr,container,strict){
    const root=container?.querySelector?.('[data-cr-editor]')||container?.closest?.('[data-cr-editor]');
    if(!root)return fr;
    const input=name=>$('[data-cr-field="'+name+'"]',root);
    fr.officeDeadline=input('officeDeadline').checked;
    if(root.hasAttribute('data-cr-legacy'))return fr;
    const time=input('warningTime').value;
    if(strict&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))throw new Error('Bitte die Warnzeit eingeben.');
    let days=input('warningDays').value;
    try {days=parseDays(days)} catch(error){if(strict)throw error}
    Object.assign(fr,{critical:input('critical').checked,warningDays:days,
      warningTime:time,responsibleUserId:Number(input('responsibleUserId').value)||null});
    return fr;
  }
  function collect(fr,container=document){return read(fr,container,true)}
  function capture(fr,container=document){return read(fr,container,false)}
  function proposal(event){
    const t=event.target;
    if(!t?.matches?.('#frF_priority,[name="priority"],[data-cr-field="critical"]'))return;
    const form=t.closest('form,.fr-editor');
    if(!form)return;
    const note=$('[data-cr-suggestion]',form);
    if(note)note.hidden=$('#frF_priority,[name="priority"]',form)?.value!=='high'||$('[data-cr-field="critical"]',form)?.checked;
  }
  document.addEventListener('change',proposal,true);
  function scoped(items){return scope?items.filter(item=>item.caseId===scope):items}
  function summaryHtml(){
    if(!online())return '';
    if(!loaded||loaded.userId!==Number(online()))return `<button type="button" data-cr-open="today">${lastError?'Fristwarnungen prüfen':'Fristwarnungen'}</button>`;
    const overdue=scoped(loaded.overdue),due=scoped(loaded.due),notices=scoped(loaded.notices);
    const date=overdue.length?' · seit '+de(overdue[0].dueDate):'';
    return `<button type="button" data-cr-open="today">${notices.length} Warnungen heute</button>
    <button type="button" data-cr-open="due" class="${overdue.length?'cr-danger':due.length?'cr-attention':''}">${due.length} fällig · ${overdue.length} überfällig${esc(date)}</button>
    <button type="button" data-cr-open="office">Bürofristen (${scoped(loaded.office).length})</button>`;
  }
  function mount(){
    if(!online())return;
    const host=$('#startTodayOverview');
    if(host&&!$('#cr-banner',host)){
      const node=document.createElement('div');node.className='cr-banner';node.id='cr-banner';host.append(node);
    }
    const header=$('#fristenWorkspace .fd-header-actions');
    if(header&&!$('[data-cr-open]',header)&&!header.querySelector('[onclick*="calendarReminders"]')){
      header.insertAdjacentHTML('afterbegin','<button type="button" class="fd-button" data-cr-open="office">Bürofristen</button>');
    }
    const banner=$('#cr-banner');
    if(banner){
      scope=$('#startTodayScopeCase')?.getAttribute('aria-pressed')==='true'?String(window.__activeServerCaseId||'-'):'';
      banner.hidden=false;
      const next=summaryHtml();
      if(banner._text!==next){banner._text=next;banner.innerHTML=next}
    }
  }
  function clear(){
    loaded=null;lastError='';updated=0;++sequence;
    const node=$('#cr-banner');
    if(node){node.hidden=true;node._text='';node.replaceChildren()}
    if(dialog?.open)dialog.close();
    displayed=[];
  }
  async function refresh(){
    if(!online()){clear();return}
    const seq=++sequence;
    try{
      const data=await request();
      if(seq!==sequence)return;
      if(Number(online())!==data.userId)throw new Error('Die Anmeldung hat sich geändert. Bitte neu laden.');
      if(!['deadlines','office','notices','due','overdue','upcoming','users'].every(k=>Array.isArray(data[k])))throw new Error('Ungültige Serverantwort.');
      loaded=data;updated=Date.now();lastError='';
      document.querySelectorAll('select[data-cr-field="responsibleUserId"]').forEach(el=>{
        const text=choices(el.value);
        if(text!==el._choices){el._choices=text;el.innerHTML=text}
      });
    }catch(error){if(seq!==sequence)return;loaded=null;lastError=error.message}
    mount();
    if(dialog?.open && (view!=='settings' || !loaded || !$('.cr-settings',dialog)))draw();
    return loaded;
  }
  const actions={today:'Heute',upcoming:'Vorschau',due:'Fällig',office:'Bürofristen',all:'Alle offenen',settings:'Einrichtung'};
  function ensureDialog(){
    if(dialog?.isConnected)return dialog;
    dialog=document.createElement('dialog');dialog.id='cr-dialog';dialog.setAttribute('aria-labelledby','cr-title');
    dialog.innerHTML=`<div class="cr-head"><h2 id="cr-title">Fristwarnungen</h2><button type="button" data-cr-close aria-label="Schließen">Schließen</button></div>
      <nav class="cr-nav" aria-label="Warnungen und Bürofristen">${Object.entries(actions).map(([id,label])=>`<button type="button" data-cr-view="${id}">${label}</button>`).join('')}</nav>
      <p class="cr-alert cr-danger" role="alert" hidden></p><div class="cr-body"></div>`;
    dialog.addEventListener('close',()=>{displayed=[];$('.cr-body',dialog).replaceChildren()});
    dialog.addEventListener('click',click);
    dialog.addEventListener('submit',async e=>{
      if(!e.target.matches('.cr-settings'))return;
      e.preventDefault();
      const f=new FormData(e.target);
      const dates=key=>String(f.get(key)||'').trim().split(/[\s,;]+/).filter(Boolean);
      await run(async()=>{
        const saved=await request('/settings','PUT',{revision:Number(f.get('revision')),region:f.get('region'),
          workdays:f.getAll('workday').map(Number),closed:dates('closed'),opened:dates('opened')});
        if(!saved.revision)throw new Error('Das Büro hat die Änderung nicht bestätigt.');
        await refresh();draw();
        notice('Die Büroarbeitstage wurden gespeichert.',false);
      });
    });
    document.body.append(dialog);
    return dialog;
  }
  function notice(message,error=true){
    if(!dialog?.open)return;
    const alert=$('.cr-alert',dialog);
    alert.textContent=message;
    alert.hidden=!message;
    alert.classList.toggle('cr-danger',error);
  }
  async function run(fn){
    if(busy)return;
    busy=true;notice('');
    try{await fn()}catch(error){notice(error.message||'Die Änderung ist fehlgeschlagen.')}
    finally{busy=false}
  }
  function open(which='today',options={}){
    view=Object.hasOwn(actions,which)?which:'today';filter=options.caseId||'';
    ensureDialog();
    if(!dialog.open)dialog.showModal();
    notice('');$('.cr-body',dialog).textContent='Fristen werden geladen …';
    if(!online()){notice('Bitte zuerst online anmelden.');return}
    return refresh();
  }
  const reasons={advance:'Vorwarnung',workday:'Zusätzliche Vorwarnung für',due:'Fälligkeitstag',overdue:'Tägliche Erinnerung'};
  function card(d,index){
    const confirm=d.confirmations||[],mine=confirm.some(a=>a.own);
    const date=de(d.dueDate)+(d.dueTime?' um '+d.dueTime+' Uhr':'');
    const due=d.dueDate&&d.dueDate<=loaded.day, past=d.dueDate&&d.dueDate<loaded.day;
    const pulse=d.reasons?.map(reason=>reasons[reason.kind]+(reason.kind==='workday'?' '+de(reason.originalDay):'')).join(' · ');
    return `<article class="cr-entry">
      ${d.day?`<div class="cr-flags"><span class="cr-flag">${esc(de(d.day))} · ${esc(d.time)} Uhr</span><small>${esc(pulse)}</small></div>`:''}
      <div class="cr-line"><h3>${esc(d.title)}</h3>${d.critical?'<span class="cr-flag">Kritisch</span>':''}</div>
      <p>${esc(d.caseLabel)} · <b class="${past?'cr-danger':due?'cr-attention':''}">${d.dueDate?(past?'Überfällig seit ':'Fällig am ')+esc(date):'Ohne Fälligkeit · keine Warnung'}</b></p>
      ${d.responsible?`<small>Zuständig · ${esc(d.responsible)}</small>`:'<small class="cr-attention">Zuständiges Konto oder Fallfreigabe prüfen.</small>'}
      ${d.deputies.length?`<small>Aktive Vertretung · ${esc(d.deputies.join(', '))}</small>`:''}
      ${confirm.length?`<p>Bestätigt von ${confirm.map(a=>esc(a.by)).join(', ')}. Die Frist bleibt offen.</p>`:''}
      <div class="cr-buttons">
        ${d.ready&&!mine?`<button type="button" class="cr-primary" data-cr-confirm="${index}">Warnung bestätigen</button>`:''}
        ${d.canEdit?`<button type="button" data-cr-mark="${index}">${d.officeDeadline?'Aus Bürofristen entfernen':'Als Bürofrist markieren'}</button>`:d.officeDeadline?'<span class="cr-flag">Bürofrist</span>':''}
      </div></article>`;
  }
  function settingsForm(){
    const s=loaded.settings, disabled=loaded.canConfigure?'':'disabled';
    return `<section><h3>Hinweise auf diesem Gerät</h3>
      <p>Nur kritische Fristen lösen einzelne Hinweise aus. Auf dem Sperrbildschirm erscheint „Kritische Frist · Bitte in der Software prüfen“.</p>
      <small>HTTPS und eine gültige Anmeldung sind erforderlich. Auf dem iPhone die App zum Home-Bildschirm hinzufügen und dort öffnen. Bitte das Gerät nur für das eigene Konto verwenden.</small>
      <div id="cr-devices" class="cr-buttons">Gerätestatus wird geladen …</div></section>
      <form class="cr-settings">
        <fieldset ${disabled}><legend>Büroarbeitstage · ${esc(s.timeZone)}</legend>
        <input type="hidden" name="revision" value="${s.revision}">
        <div class="cr-days">${['Mo','Di','Mi','Do','Fr','Sa','So'].map((day,i)=>`<label class="cr-check"><input name="workday" type="checkbox" value="${i+1}" ${s.workdays.includes(i+1)?'checked':''}>${day}</label>`).join('')}</div>
        <label>Feiertagsregion<select name="region">${Object.entries(regions).map(([key,name])=>`<option value="${key}" ${key===s.region?'selected':''}>${name}</option>`).join('')}</select></label>
        <label>Zusätzlich geschlossen<textarea name="closed" rows="2" placeholder="2027-01-15">${esc(s.closed.join('\n'))}</textarea></label>
        <label>Ausnahmsweise geöffnet<textarea name="opened" rows="2" placeholder="2027-01-16">${esc(s.opened.join('\n'))}</textarea></label>
        <small>Ein Datum je Zeile im Format JJJJ-MM-TT, auch für örtliche Feiertage. Fällt eine Vorwarnung auf einen freien Tag, bleibt sie bestehen und erscheint zusätzlich am vorigen Büroarbeitstag.</small>
        ${loaded.canConfigure?'<button class="cr-primary" type="submit">Büroarbeitstage speichern</button>':''}</fieldset>
        <small>Die Vertretung wird aus dem Vertretungsplan des Büros übernommen. Eine Fallfreigabe ist zusätzlich erforderlich.</small>
      </form>`;
  }
  function draw(){
    const body=$('.cr-body',dialog);
    for(const nav of dialog.querySelectorAll('[data-cr-view]'))nav.setAttribute('aria-pressed',String(nav.dataset.crView===view));
    if(!loaded||loaded.userId!==Number(online())){
      body.innerHTML=`<p>${esc(lastError||'Bitte online anmelden und die Fallrechte prüfen.')}</p><button type="button" data-cr-reload>Erneut versuchen</button>`;
      return;
    }
    if(view==='settings'){
      body.innerHTML=settingsForm();
      void deviceStatus($('#cr-devices',body));return;
    }
    const names={today:'Heutige Warnungen für mich',upcoming:'Anstehende Vorwarnungen und Fristtage',due:'Überfällige und heute fällige Fristen',office:'Gemeinsame Bürofristen',all:'Offene Fristen'};
    const list={today:loaded.notices,due:[...loaded.overdue,...loaded.due],all:loaded.deadlines,office:loaded.office,upcoming:loaded.upcoming}[view];
    displayed=filter?list.filter(d=>d.caseId===filter):list;
    const previous=body.scrollTop;
    body.innerHTML=`<div class="cr-line"><h3>${names[view]} (${displayed.length})</h3>
      <small>${esc(de(loaded.day))} · ${esc(loaded.settings.timeZone)}</small></div>
      ${filter?'<button type="button" data-cr-reset>Alle zugänglichen Fälle anzeigen</button>':''}
      ${view==='today'?'<small>Eine Bestätigung lässt die Frist und die folgenden Erinnerungen offen.</small>':''}
      ${view==='office'?'<small>Unter „Alle offenen“ können Sie Fristen für diese Ansicht markieren. Die Markierung ändert weder Kalender noch Warnungen.</small>':''}
      ${loaded.incomplete?`<p class="cr-attention">${Number(loaded.incomplete)} unvollständige oder mehrdeutige Einträge in der Fristenliste prüfen.</p>`:''}
      ${displayed.map(card).join('')||'<p>Keine passenden Fristen.</p>'}`;
    body.scrollTop=previous;
  }
  function click(e){
    const b=e.target.closest('button');
    if(!b||busy)return;
    if(b.hasAttribute('data-cr-close'))return dialog.close();
    if(b.dataset.crView){view=b.dataset.crView;$('.cr-body',dialog).scrollTop=0;notice('');return draw()}
    if(b.hasAttribute('data-cr-reset')){filter='';return draw()}
    if(b.hasAttribute('data-cr-reload'))return refresh();
    if(b.hasAttribute('data-cr-enable'))return run(enable);
    if(b.dataset.crRevoke)return run(()=>disable(b.dataset.crRevoke));
    const mark=b.dataset.crMark!==undefined,d=displayed[Number(b.dataset.crMark??b.dataset.crConfirm)];
    if(!d)return;
    return run(async()=>{
      const ref={caseId:d.caseId,deadlineId:d.deadlineId,dueDate:d.dueDate};
      if(mark){
        const active=()=>String(window.__activeServerCaseId||'')===d.caseId;
        if(active()&&(window.__mwReadOnly||!window.__onlineRealtime?.applyOverviewFristen?.(d.caseId)))throw new Error('Bitte zuerst die lokalen Falländerungen speichern.');
        const result=await request('/office','PATCH',{...ref,revision:d.revision,officeDeadline:!d.officeDeadline});
        if(typeof result.changed!=='boolean')throw new Error('Büromarkierung wurde nicht bestätigt.');
        if(result.changed&&Array.isArray(result.fristen)){
          const cached=window.__onlineCaseCache?.get(d.caseId)?.data?.stammdaten;
          if(cached)cached.fristen=result.fristen;
          if(active()&&!window.__onlineRealtime.applyOverviewFristen(d.caseId,result.fristen)){
            await refresh();
            throw new Error('Markierung gespeichert. Lokale Änderungen bitte abgleichen.');
          }
          window.__frPlanMarked?.(d.caseId,d.deadlineId,!d.officeDeadline);
          window.__overviewRefreshMini?.();
        }
      }else{
        const result=await request('/ack','POST',{...ref,day:d.day,time:d.time});
        if(result.confirmed!==true)throw new Error('Bestätigung konnte nicht gespeichert werden.');
      }
      await refresh();
    });
  }
  const swScope=api+'/';
  function supported(){
    return window.isSecureContext && 'Notification' in window && 'PushManager' in window && 'serviceWorker' in navigator;
  }
  async function deviceId(sub){
    if(!sub)return '';
    const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(sub.endpoint));
    return Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
  }
  async function subscription(){
    if(!supported())return null;
    const registration=await navigator.serviceWorker.getRegistration(swScope);
    if(registration?.scope!==new URL(swScope,location.href).href)return null;
    return registration.pushManager.getSubscription();
  }
  async function deviceStatus(target){
    try{
      const data=await request('/devices'),here=await deviceId(await subscription());
      const enrolled=data.devices.some(d=>d.id===here);
      target.innerHTML=(!supported()?'<p class="cr-attention">Dieser Browser bietet hier keine Handy-Hinweise an. Bitte HTTPS und Installation prüfen.</p>':
        enrolled?'<b>Auf diesem Gerät aktiviert</b>':'<button type="button" class="cr-primary" data-cr-enable>Auf diesem Gerät aktivieren</button>')+
        data.devices.map(d=>`<div><small>${d.id===here?'Dieses Gerät':'Weiteres Gerät'} · seit ${esc(new Date(d.createdAt).toLocaleDateString('de-DE'))}
          ${d.errorStatus!=null?' · Versand gestört. Die Anmeldung und Internetverbindung prüfen.':''}</small>
          <button type="button" data-cr-revoke="${esc(d.id)}">Gerät abmelden</button></div>`).join('');
    }catch{target.textContent='Der Gerätestatus konnte nicht geprüft werden.'}
  }
  async function enable(){
    if(!supported()||await Notification.requestPermission()!=='granted')throw new Error('Bitte Benachrichtigungen für diese App erlauben.');
    const {publicKey}=await request('/devices/key','POST');
    const registration=await navigator.serviceWorker.register('/calendar-reminder-sw.js',{scope:swScope,updateViaCache:'none'});
    const worker=registration.installing||registration.waiting||registration.active;
    if(!worker)throw new Error('Der Benachrichtigungsdienst konnte nicht installiert werden.');
    if(worker.state!=='activated'){
      await new Promise((resolve,reject)=>{
        const timeout=setTimeout(()=>reject(new Error('Dienst noch nicht aktiv. Bitte erneut einschalten.')),15000);
        worker.addEventListener('statechange',()=>{if(worker.state==='activated'){clearTimeout(timeout);resolve()}});
      });
    }
    const key=Uint8Array.from(atob(publicKey.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
    const sub=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
    try{
      const result=await request('/devices','POST',{publicKey,subscription:sub.toJSON()});
      if(!result.id)throw new Error('Die Anmeldung wurde nicht bestätigt.');
    }catch(error){await sub.unsubscribe();throw error}
    await deviceStatus($('#cr-devices',dialog));
  }
  async function disable(id){
    const sub=await subscription();
    await request('/devices/'+id,'DELETE');
    if(id===await deviceId(sub))await sub.unsubscribe();
    await deviceStatus($('#cr-devices',dialog));
  }
  function lifecycle(){
    if(!online()){if(seenUser){clear();seenUser=0}return}
    if(seenUser!==online()){clear();seenUser=online()}
    mount();
    if(!hashOpened && location.hash==='#calendar-reminders'){hashOpened=true;void open();return}
    if(!document.hidden && Date.now()-updated>45000)void refresh();
  }
  let pending;
  function notify(){clearTimeout(pending);pending=setTimeout(()=>{if(online())void refresh()},350)}
  function init(){
    document.addEventListener('click',e=>{
      const b=e.target.closest?.('[data-cr-open]');
      if(b)void open(b.dataset.crOpen,{caseId:b.closest('#cr-banner')?scope:''});
    });
    window.addEventListener('appLoginReady',lifecycle);
    window.addEventListener('focus',notify);
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)notify()});
    document.addEventListener('betreuung:remote-change',notify);
    document.addEventListener('betreuung:office-event',e=>{if(['calendar','cases','office-json'].includes(e.detail?.area))notify()});
    navigator.serviceWorker?.addEventListener('message',e=>{
      if(e.data?.type==='open-calendar-reminders'&&online())void open();
    });
    const main=$('#modalBody'),toggle=$('#startTodayScopeCase');
    if(main)new MutationObserver(mount).observe(main,{childList:true,subtree:true});
    if(toggle)new MutationObserver(mount).observe(toggle,{attributes:true,attributeFilter:['aria-pressed']});
    setInterval(lifecycle,15000);
    lifecycle();
  }
  window.__calendarReminders={open,fields,collect,capture,refresh,summary:()=>refresh(),summaryHtml};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
