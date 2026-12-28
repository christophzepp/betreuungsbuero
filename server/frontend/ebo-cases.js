const eboCases=(()=>{
    const names={deadline:'Frist',followup:'Wiedervorlage'};
    const rules={reference:'das eigene Aktenzeichen',court:'Gericht und Aktenzeichen',reply:'den Bezug auf ein vorbereitetes Paket'};
    const warnings=[['7,1,0','7 und 1 Tag vorher sowie am Fristtag'],['14,7,1,0','14, 7 und 1 Tag vorher sowie am Fristtag'],
      ['1,0','Am Vortag und am Fristtag'],['0','Am Fristtag']];
    const date=(day,time)=>String(day).split('-').reverse().join('.')+(time?' · '+time+' Uhr':'');
    const active=id=>String(window.__activeServerCaseId||'')===id;
    let selected;
    function detail(m) {
      selected=null;
      if(m.simulation || !box.canViewCases || !['inbox','prepared'].includes(m.kind))return '';
      if(!m.caseId)return m.kind==='inbox' && box.canEditCases && !m.eebReplyId && cases.length
        ?'<div>'+button('ebcase-match','Automatisch zuordnen')+'</div>':'';
      const reason=m.kind==='inbox' && Object.hasOwn(rules,m.assignment) && rules[m.assignment];
      const hint=reason?`<div class="eb-sub">Automatisch über ${reason} zugeordnet. Bitte die Akte vor der weiteren Bearbeitung prüfen.</div>`:'';
      return hint+((box.canDeadlines||box.canFollowups)
        ?'<div>'+button('ebcase-open',box.canDeadlines && box.canFollowups?'Fristen und Wiedervorlagen':box.canDeadlines?'Fristen':'Wiedervorlagen')+'</div>':'');
    }
    function heading(p) {
      return `<div class="eb-box"><strong>${h(p.caseDisplay)}</strong><span>${h(current.subject||'Ohne Betreff')}</span></div>`;
    }
    function overview(p) {
      selected=p;
      const available=Object.keys(names).filter(kind=>p.allowed[kind]);
      const enabled=available.filter(kind=>p.local[kind]);
      const title=available.length===2?'Fristen und Wiedervorlagen':p.allowed.deadline?'Fristen':'Wiedervorlagen';
      panel(title,heading(p)+`<p class="eb-sub">${p.items.length?'Änderungen und Erledigungen erfolgen in der Fristen- oder Aufgabenverwaltung.':'Zu dieser Nachricht sind hier noch keine Einträge sichtbar.'}</p>
        ${p.items.map(it=>`<div class="eb-box"><strong>${h(it.title)}</strong><span>${names[it.kind]} · ${h(date(it.dueDate,it.dueTime))} · ${it.done?'Erledigt':'Offen'}</span></div>`).join('')}
        ${!p.canEdit?'<div class="eb-alert">Du kannst diese Akte nur lesen.</div>':available.filter(k=>!p.local[k]).map(k=>`<div class="eb-alert">${k==='deadline'?'Der lokale Kalender ist deaktiviert.':'Lokale Aufgaben sind deaktiviert.'} Bitte die Kalendereinstellungen prüfen.</div>`).join('')}
        <div class="eb-actions">${p.canEdit?enabled.map(k=>button('ebcase-new',names[k]+' anlegen','eb-main','',k)).join(''):''}
        ${button('cancel','Zur Nachricht')}</div>`);
    }
    function edit(kind) {
      const p=selected;
      if(!p?.canEdit || !p.allowed[kind] || !p.local[kind])throw Error('Diese Eingabe ist nicht verfügbar.');
      panel(names[kind]+' anlegen',heading(p)+`
        <p>Prüfe Akte, Schriftstück und Datum. Die App berechnet keine Frist.</p>
        ${input('Titel','caseTitle','',160,kind==='deadline'?'z. B. Stellungnahme einreichen':'z. B. Rückmeldung prüfen')}
        <div class="eb-pair"><label>${kind==='deadline'?'Fristdatum':'Wiedervorlage am'}<input type="date" name="caseDate" required></label>
        <label>Uhrzeit (optional)<input type="time" name="caseTime"></label></div>
        ${kind==='deadline'?`<div class="eb-pair"><label>Erinnerung<select name="caseWarnings">${opts(warnings,'7,1,0')}</select></label>
          <label>Erinnerungszeit<input type="time" name="caseWarningTime" required value="08:00"></label></div>`:''}
        <div class="eb-alert">${current.confidentialReason?'Vertrauliche Nachricht. ':''}Der Titel wird für weitere Berechtigte in ${kind==='deadline'?'der Akte und im lokalen Kalender':'der lokalen Aufgabenliste'} sichtbar. Verwende möglichst wenige persönliche Angaben.</div>
        <div class="eb-actions">${button('ebcase-save',names[kind]+' speichern','eb-main','',kind)}${button('ebcase-back','Abbrechen')}</div>`);
      named('caseTitle').focus();
    }
    function refresh(result) {
      const {caseId,fristen}=result;
      let reload=result.refreshRequired;
      if(Array.isArray(fristen)) {
        const cache=window.__onlineCaseCache?.get(caseId)?.data?.stammdaten;
        if(cache)cache.fristen=fristen;
        if(active(caseId) && !window.__onlineRealtime?.applyOverviewFristen?.(caseId,fristen))reload=true;
        window.__frPlanRefreshRows?.(caseId,fristen);
        window.__refreshFristenIndicator?.();
        window.__calendarReminders?.refresh?.();
      }
      window.__overviewRefreshMini?.(result.links);
      window.__refreshCalendarTodoIndicators?.();
      return reload;
    }
    async function act(key,value) {
      guard();
      const m=current;
      if(!m || m.simulation)return;
      const base='/messages/'+encodeURIComponent(m.id);
      if(named('assign') && val('assign')!==(m.caseId||''))throw Error('Bitte die geänderte Fallzuordnung zuerst speichern oder zurücksetzen.');
      if(key==='ebcase-match') {
        const result=await api(base+'/match','POST',{revision:m.revision});
        adopt(result.message);
        notice(result.matched?'Fall zugeordnet. Bitte die Zuordnung prüfen.':'Kein eindeutiger Treffer. Bitte die Akte selbst auswählen.');
        return;
      }
      if(key==='ebcase-open')return overview((await api(base+'/plan?revision='+encodeURIComponent(m.revision))).plan);
      if(!selected || selected.caseId!==m.caseId || selected.revision!==m.revision)throw Error('Bitte die Nachricht neu öffnen.');
      if(key==='ebcase-new')return edit(value);
      if(key==='ebcase-back'){if(leave())overview(selected);return;}
      if(key!=='ebcase-save' || !Object.hasOwn(names,value))return;
      const title=val('caseTitle'),dueDate=val('caseDate'),dueTime=val('caseTime');
      if(!title || !dueDate || !named('caseDate').checkValidity() || !named('caseTime').checkValidity())throw Error('Bitte Titel und gültiges Datum eingeben und die Uhrzeit prüfen.');
      const body={caseId:m.caseId,revision:m.revision,kind:value,title,dueDate,dueTime,confirm:true};
      if(value==='deadline') {
        if(active(m.caseId) && (window.__mwReadOnly || !window.__onlineRealtime?.applyOverviewFristen?.(m.caseId)))
          throw Error('Bitte zuerst die lokalen Falländerungen speichern.');
        body.warningDays=val('caseWarnings').split(',').map(Number);
        body.warningTime=val('caseWarningTime');
        if(!named('caseWarningTime').checkValidity() || (dueTime && body.warningTime>dueTime))
          throw Error('Bitte eine gültige Erinnerungszeit spätestens zur Frist wählen.');
      }
      if(!confirm(names[value]+' für '+selected.caseDisplay+' speichern?\n\n'+title+'\n'+date(dueDate,dueTime)+'\n\nIch habe den Fall und das Datum geprüft.'))return;
      const result=await api(base+'/plan','POST',body);
      dirty=false;
      overview(result.plan);
      if(result.duplicate)return notice('Dieser Eintrag ist bereits vorhanden.');
      let reload;
      try{reload=refresh(result);}catch{reload=true;}
      notice(names[value]+' gespeichert.'+(reload?' Bitte die lokale Ansicht abgleichen und neu laden.':''),!!reload);
    }
    return {detail,act};
  })();
