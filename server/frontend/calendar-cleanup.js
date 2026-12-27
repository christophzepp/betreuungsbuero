/* Kalender 0.7 – Bestandsprüfung. Nichts vorauswählen, keine Speicherung im Browser. */
(() => {
  'use strict';
  const style = document.createElement('style');
  style.textContent =
    '.kc-dialog{width:min(94vw,920px);height:min(91dvh,950px);max-width:96vw;max-height:94dvh;padding:0;border:1px solid var(--line,#b7cdcf);border-radius:16px;background:var(--card,#fff);color:var(--ink,#173942);font:inherit;line-height:1.45;box-shadow:0 12px 64px #162c3440;overflow:hidden}'+
    '.kc-dialog[open]{display:flex;flex-direction:column}.kc-dialog::backdrop{background:#10283072}'+
    '.kc-dialog *{box-sizing:border-box;overflow-wrap:anywhere;min-width:0}.kc-dialog p,.kc-dialog h2,.kc-dialog h3{margin:0 0 7px}.kc-dialog h2{font-size:18px}.kc-dialog h3{font-size:16px;margin-top:16px}'+
    '.kc-dialog .kc-bar,.kc-dialog .kc-body{padding:12px 18px;font-size:14px}.kc-dialog .kc-body{overflow:auto;overscroll-behavior:contain;flex:1}'+
    '.kc-dialog .kc-bar,.kc-dialog .kc-actions,.kc-dialog label{display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:space-between}'+
    '.kc-dialog .kc-actions,.kc-dialog label{justify-content:flex-start}.kc-dialog .kc-bar{border-block:1px solid #8797a336;flex:none}'+
    '.kc-dialog button,.kc-dialog select{background:var(--card,#fff);color:inherit;border:1px solid var(--line,#bdced0);border-radius:8px;font:inherit;font-weight:600;max-width:100%;margin:0;min-height:38px;padding:7px 12px;cursor:pointer}'+
    '.kc-dialog button:hover{background:#dcefeb;color:#113e38}.kc-dialog button:disabled{opacity:.52;cursor:default}.kc-dialog :focus-visible{outline:3px solid #348674;outline-offset:2px}.kc-dialog .kc-primary{background:#176354;color:white}'+
    '.kc-dialog input[type=checkbox]{flex:none;width:19px!important;height:19px!important;accent-color:#176354;margin:0}.kc-dialog label{cursor:pointer;flex-wrap:nowrap;font-weight:600}'+
    '.kc-dialog .kc-row,.kc-dialog details{padding:12px;margin:9px 0;border:1px solid var(--line,#cad9d9);border-radius:10px}.kc-dialog summary{cursor:pointer;font-weight:600}'+
    '.kc-dialog .kc-cols{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;margin:8px 0}.kc-dialog .kc-value{background:#63888d13;border-radius:6px;padding:9px;white-space:pre-line}.kc-dialog .kc-value b,.kc-dialog small{display:block;font-size:13px;margin:0 0 4px}'+
    '.kc-dialog .kc-danger{color:#8e342b;background:#ffede9;padding:5px;border-radius:6px}.kc-dialog .kc-info{border-inline-start:3px solid #348674;padding:8px 12px;background:#63888d13;margin:6px 0 12px}'+
    '.kc-dialog .kc-foot{flex:1 1 11rem}.kc-dialog [hidden]{display:none!important}.kc-dialog[aria-busy=true] .kc-body{opacity:.65}'+
    '@media(max-width:580px){.kc-dialog .kc-cols{grid-template-columns:1fr}.kc-dialog .kc-body,.kc-dialog .kc-bar{padding:9px}.kc-dialog .kc-bar{gap:4px}.kc-dialog h2{font-size:16px}.kc-dialog button{padding:7px 9px}}';
  document.head.append(style);
  const el=(tag,text,cls)=>{
    const node=document.createElement(tag);
    if (text!=null) node.textContent=text;
    if (cls) node.className=cls;
    return node;
  };
  const button=(title,perform,primary=false)=>{
    const node=el('button',title,primary?'kc-primary':'');
    node.type='button';
    node.addEventListener('click',perform);
    return node;
  };
  const check=(title,choose,selected=false)=>{
    const node=el('label'), box=el('input');
    box.type='checkbox';
    box.checked=selected;
    box.addEventListener('change',()=>choose(box.checked));
    node.append(box,el('span',title));
    return node;
  };
  const type=kind=>kind==='event'?'Termin':'Aufgabe';
  const phases={prepared:'Gesichert',applying:'Ausführung prüfen',complete:'Ausgeführt',partial:'Konflikte',
    stopped:'Angehalten',restoring:'Rücknahme prüfen',restored:'Zurückgenommen'};
  const states={ready:'Nicht ausgeführt',writing:'Übertragung prüfen',restoring:'Rücknahme prüfen',conflict:'Ausgesetzt',
    restoreConflict:'Rücknahme ausgesetzt',uncertain:'Unbestätigt',applied:'Ausgeführt',restored:'Zurückgenommen'};
  const description=data=>data?[data.title,data.description,data.startAt && (data.allDay?'Ganztägig · frei':
    data.startAt.slice(11,16)+' bis '+data.endAt.slice(11,16)+' · belegt')].filter(Boolean).join('\n')||'Ohne Titel':'Externe Kopie entfällt';
  const label=action=>({remove:'Kopie entfernen',convert:'Ganztägig und frei',rename:'Fallbezug ergänzen'})[action];
  function card(row,choose,checked) {
    const node=el('article',null,'kc-row');
    const info=[type(row.kind),row.date?.split('-').reverse().join('.')||'Ohne Datum',row.code,row.target,row.key.slice(0,8)].filter(Boolean);
    node.append(el('small',info.join(' · ')));
    node.append(row.selectable&&choose?check(row.label,choose,checked):el('strong',row.label));
    const cols=el('div',null,'kc-cols');
    for (const [heading,value] of [[row.originalRead?'Aktuell am Ziel':'Letzter lokaler Stand',row.before],['Geplant',row.after]]) {
      const field=el('div',null,'kc-value');
      field.append(el('b',heading),document.createTextNode(description(value)));
      cols.append(field);
    }
    node.append(cols,el('p',row.reason));
    if (row.series) {
      const {rule,exceptions,remoteExceptions}=row.series;
      node.append(el('small','Wiederholung · '+rule+' · '+remoteExceptions+' externe Ausnahmehinweise'));
      for(const ex of exceptions) node.append(el('small',ex.original_day+' · '+
        (ex.state==='moved'?'verschoben auf '+ex.start_at+' bis '+ex.end_at:'ausgelassen')));
    }
    return node;
  }
  async function api(endpoint,value) {
    if (window.__appMode!=='online') throw Error('Bitte im Online-Modus anmelden.');
    const res=await fetch('/api/calendar/cleanup/'+endpoint,{cache:'no-store',credentials:'same-origin',
      ...(value?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(value)}:{})});
    const result=await res.json().catch(()=>null);
    if (window.__appMode!=='online') throw Error('Die Anmeldung hat sich geändert. Bitte neu öffnen.');
    if (!res.ok||!result) throw Error(result?.error||'Prüfung nicht verfügbar. Bitte den Verlauf neu laden.');
    return result;
  }
  function open() {
    if (document.querySelector('.kc-dialog[open]')) return;
    const dialog=el('dialog',null,'kc-dialog'), head=el('div',null,'kc-bar'), body=el('div',null,'kc-body');
    const foot=el('div',null,'kc-bar'), message=el('div',null,'kc-foot'), actions=el('div',null,'kc-actions');
    const close=button('Schließen',()=>dialog.close());
    let busy=false, preview=null, runs=[], filter='', mode='all';
    const selection=new Set();
    head.append(el('h2','Kalenderbestand prüfen'),close);
    message.setAttribute('role','status');
    foot.append(message,actions);
    dialog.setAttribute('aria-label','Kalenderbestand prüfen');
    dialog.append(head,body,foot);
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    document.body.append(dialog);
    dialog.showModal();
    async function work(progress,fn) {
      if (busy) return;
      busy=true;
      body.inert=actions.inert=true;
      dialog.setAttribute('aria-busy','true');
      message.classList.remove('kc-danger');
      message.textContent=progress;
      try { await fn(); }
      catch(error) {
        message.classList.add('kc-danger');
        message.textContent=error.message;
        actions.replaceChildren(button('Erneut prüfen',()=>load()));
        body.replaceChildren(el('p','Bitte vor einer weiteren Änderung die Vorschau und den Laufverlauf prüfen.'));
      } finally {
        busy=false;
        body.inert=actions.inert=false;
        dialog.setAttribute('aria-busy','false');
      }
    }
    function load(summary='') {
      work('Bestand und externe Originale werden gelesen …',async()=>{
        [preview,{runs}]=await Promise.all([api('preview'),api('runs')]);
        if (!dialog.open) return;
        selection.clear();
        filter=''; mode='all';
        render(summary);
      });
    }
    function download() {
      work('Version wird geprüft …',async()=>{
        const value=await api('export?version='+encodeURIComponent(preview.version));
        if (!dialog.open) return;
        const anchor=el('a'), url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'}));
        anchor.href=url;
        anchor.download='Kalenderpruefung-'+preview.today+'.json';
        anchor.click();
        setTimeout(()=>URL.revokeObjectURL(url),30000);
        message.textContent='Plan exportiert. Datei vertraulich behandeln.';
      });
    }
    function history(run) {
      const item=el('details');
      item.append(el('summary',new Date(run.created).toLocaleString('de-DE')+' · '+phases[run.phase]+' · '+run.items.length+' Positionen'),
        el('small','Lauf '+run.id+' · SHA-256 der Sicherung '+run.backup));
      for(const job of run.items) {
        const pos=preview.rows.find(row=>row.key===job.key);
        item.append(el('p',[job.key.slice(0,8),pos?.before.title,label(job.action),states[job.status],job.reason].filter(Boolean).join(' · ')));
      }
      if(run.phase==='prepared' && run.version===preview.version) item.append(button('Gesicherte Auswahl prüfen',()=>confirmRun(run,false)));
      if(run.items.some(x=>['applied','restoreConflict'].includes(x.status))) item.append(button('Rücknahme prüfen',()=>confirmRun(run,true)));
      return item;
    }
    function confirmRun(run,reverse) {
      const name=reverse?'Rücknahme':'Ausführung';
      const list=reverse?run.items.filter(x=>['applied','restoreConflict'].includes(x.status)):run.items;
      const submit=button(reverse?'Jetzt zurücknehmen':'Jetzt ausführen',()=> {
        if (submit.disabled) return;
        work(name+' läuft. Bitte den Verlauf vor weiteren Änderungen prüfen.',async()=>{
          const result=await api(reverse?'rollback':'apply',{id:run.id,version:run.version,backup:run.backup,
            selected:run.selected,confirm:reverse?'rollback':'apply'});
          if (!dialog.open) return;
          const summary=phases[result.phase]+' · '+result.items.filter(x=>x.status===(reverse?'restored':'applied')).length+' bestätigt';
          selection.clear();
          preview=await api('preview');
          ({runs}=await api('runs'));
          render(summary,result.id);
        });
      },true);
      submit.disabled=true;
      const accept=check('Ich gebe die '+name+' für diese '+list.length+' Positionen frei.',ok=>{submit.disabled=!ok;});
      body.replaceChildren(el('h3',name+' prüfen'),el('p',reverse?
        'Nur unveränderte Zielstände werden zurückgenommen. Manuelle Änderungen bleiben zur Prüfung stehen.':
        'Die Datenbank und die erreichbaren Originale wurden verschlüsselt gesichert. Nur die folgenden Positionen werden geändert.',
        'kc-info'),el('small','Lauf '+run.id+' · SHA-256 der Sicherung '+run.backup));
      for(const job of list){
        const row=preview.rows.find(x=>x.key===job.key);
        if (!reverse && row) body.append(card(row));
        else body.append(el('p',[job.key.slice(0,8),row?.before.title,row?.target,job.action==='remove'?'Externe Aufgabe wiederherstellen':
          job.action==='convert'?'Frist, Text und Belegung von 09:00 bis 09:30 wiederherstellen':'Vorherigen Text wiederherstellen'].filter(Boolean).join(' · ')));
      }
      body.append(accept);
      body.scrollTop=0;
      message.textContent='Freigabe erforderlich';
      actions.replaceChildren(button('Zurück',()=>load()),submit);
    }
    function render(summary='',runId='') {
      const targets=el('div'), content=el('div'), toolbar=el('div',null,'kc-actions');
      const target=el('select'), group=el('select');
      const totals=preview.targets;
      target.setAttribute('aria-label','Speicherziel');
      group.setAttribute('aria-label','Vorschlag');
      target.add(new Option('Alle Ziele',''));
      for (const t of totals) {
        const name=t.name+' · '+(t.kind==='task'?'Aufgaben':'Termine')+' · '+t.id.slice(0,6);
        targets.append(el('small',name+' · '+t.total+' gesamt, '+t.keep+' unverändert, '+t.rename+' ergänzen, '+t.convert+' umstellen, '+t.remove+' entfernen, '+t.review+' prüfen'));
        target.add(new Option(name,t.id));
      }
      for (const [value,name] of Object.entries({all:'Alle Vorschläge',rename:'Fallbezug ergänzen',convert:'Ganztägig und frei',remove:'Kopie entfernen',review:'Manuell prüfen',keep:'Unverändert'})) group.add(new Option(name,value));
      target.value=filter; group.value=mode;
      const save=button('Auswahl sichern',()=>work('Originale und Datenbank werden gesichert …',async()=>{
        const run=await api('backup',{version:preview.version,selected:[...selection]});
        if (run.phase==='prepared') confirmRun(run,false);
        else render('Lauf bereits verarbeitet. Bitte erneut prüfen.');
      }),true);
      function update(note='') {
        save.disabled=!selection.size;
        message.textContent=note||selection.size+' ausgewählt · noch keine Änderung';
      }
      function rows() {
        const list=preview.rows.filter(r=>(!filter||r.targetId===filter) && (mode==='all'||mode===r.action));
        content.replaceChildren();
        for(const [key,name] of [['single','Einzelne Einträge'],['series','Serien mit Ausnahmen']]) {
          const values=list.filter(r=>r.group===key);
          if (!values.length) continue;
          content.append(el('h3',name+' ('+values.length+')'));
          for (const row of values) content.append(card(row,on=>{
            if(on) selection.add(row.key); else selection.delete(row.key);
            update();
          },selection.has(row.key)));
        }
        if(!list.length) content.append(el('p','Keine passenden Einträge.'));
      }
      target.onchange=()=>{filter=target.value;rows();};
      group.onchange=()=>{mode=group.value;rows();};
      toolbar.append(target,group,button('Plan exportieren',download));
      body.replaceChildren(el('p','Offene und künftige Einträge einschließlich überfälliger Aufgaben. Serien und unklare Kopien bleiben zur Prüfung stehen. Änderungen brauchen eine separate Freigabe.','kc-info'));
      if (runs.length) {
        const previous=el('details');
        previous.append(el('summary','Laufverlauf und Rücknahme ('+runs.length+')'));
        previous.open=!!runId;
        for(const run of runs){
          const entry=history(run);entry.open=run.id===runId;previous.append(entry);
        }
        body.append(previous);
      }
      const {deadlines,openWarnings,incomplete}=preview.verification;
      body.append(el('h3','Zielübersicht · '+preview.rows.length+' Einträge'),targets,
        el('small',deadlines+' offene Fristen · '+openWarnings+' ausstehende Warnungen · '+incomplete+' unklare Fristen'),
        el('small','Vorschau '+preview.version.slice(0,12)+' · Der JSON-Export enthält vertrauliche Texte.'),toolbar,content);
      rows();
      body.scrollTop=0;
      actions.replaceChildren(button('Neu prüfen',()=>load()),save);
      update(summary);
    }
    load();
  }
  window.__calendarCleanup={open};
})();
