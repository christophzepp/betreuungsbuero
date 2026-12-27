/* Actual Budget in Lebensunterhalt. Keine Fremdbuchungen in state, Berichten oder Bankdaten. */
(function(){
  'use strict';
  function allowed(){
    const u=window.__currentUser;
    return !!u?.id && !!window.__activeServerCaseId && window.__appMode==='online' && !window.__demoModus &&
      !window.__mwReadOnly && !window.__adSnapshotId && ['viewCases','editCases','viewFinance','viewBankData',
        'manageCredentials','manageBankConnections'].every(k=>permissionValue(u,k));
  }
  function el(tag,text='',cls=''){
    const n=document.createElement(tag); n.className=cls; n.textContent=text; return n;
  }
  function btn(label,run,primary=false){
    const n=el('button',label,primary?'ab-primary':''); n.type='button'; n.onclick=run;return n;
  }
  function field(parent,name,type,value=''){
    const label=el('label',name),input=el('input'); input.type=type;
    input.autocomplete=type==='password'?'new-password':'off';
    input.value=value; label.append(input);parent.append(label);return input;
  }
  const format=new Intl.NumberFormat('de-DE',{style:'currency',currency:'EUR'});
  const euros=cents=>Number.isSafeInteger(cents)?format.format(cents/100):'offen';
  const difference=(plan,booked)=>Number.isSafeInteger(plan)&&Number.isSafeInteger(booked)?
    (booked>plan?'+':'')+euros(booked-plan):'–';
  const names={income:'Einnahmen',expenses:'Ausgaben'};
  const keyOf=row=>String(row.category||row.description||row.type||'').trim()||'Ohne Angabe';
  const normalize=name=>name.normalize('NFC').trim().toLowerCase().replace(/\s+/g,' ');

  function planGroups(plan){
    const groups=new Map();
    for(const [row,value] of plan.values) {
      const key=keyOf(row), cents=luMoneyCents(value);
      if(cents===null && luBlank(row.monthly) && /^einmalig$/i.test(row.frequency||'')) continue;
      if(cents===null && ![row.monthly,row.description,row.category,row.type,row.total].some(v=>!luBlank(v))) continue;
      const prev=groups.has(key)?groups.get(key):0;
      groups.set(key,cents===null||prev===null||!Number.isSafeInteger(prev+cents)?null:prev+cents);
    }
    return groups;
  }
  function table(parent,head,rows){
    const t=el('table','','mobile-keep-table'),h=t.createTHead().insertRow(),body=t.createTBody();
    for(const label of head) { const th=el('th',label);th.scope='col';h.append(th); }
    for(const row of rows) {
      const tr=body.insertRow();
      row.forEach((v,i)=>{
        const cell=el(i?'td':'th',v);
        if(!i) cell.scope='row'; else cell.dataset.label=head[i];
        tr.append(cell);
      });
    }
    parent.append(t);
  }
  function reportView(report,container,link,save) {
    const plan=luBalance(state.caseData.livelihood), incomplete=plan.open || plan.available===null;
    const grouped={income:planGroups(plan.income),expenses:planGroups(plan.expenses)};
    const detail=el('div','','ab-section'),chooser=el('details'), groups=el('div','','ab-section');
    const choices=new Map(link.mapping.map(x=>[x.id,x]));
    const editable=report.categories.filter(c=>c.id);
    container.append(el('h3','Plan und Buchungen bis '+report.to.split('-').reverse().join('.')),
      el('p','Der aktuelle Monatsplan gilt auch beim Blick auf frühere Monate. Abweichung = gebucht minus geplant. Positive Ausgabenabweichungen bedeuten höhere Ausgaben.'));
    if(incomplete) container.append(el('p','Im Monatsplan fehlen Beträge oder sie sind ungültig. Bitte zuerst die offenen Werte prüfen.','ab-warn'));
    const overview=Object.keys(names).map(k=>[names[k],euros(plan[k].cents),euros(report[k]),plan[k].open?'–':difference(plan[k].cents,report[k])]);
    overview.push(['Verfügbar',euros(luMoneyCents(plan.available)),euros(report.net),incomplete?'–':difference(luMoneyCents(plan.available),report.net)]);
    table(container,['Monat','Plan','Gebucht','Abweichung'],overview);
    container.append(el('p',report.count+(report.count===1?' Buchung':' Buchungen')+' auf '+report.accounts+(report.accounts===1?' Budgetkonto':' Budgetkonten')+' · '+report.uncleared+' unbestätigt · '+report.uncategorized+
      ' ohne Kategorie · '+report.excluded+' Umbuchungen oder Anfangsbestände ausgenommen.','ab-muted'));
    if(report.uncategorized) container.append(el('p','Ohne Kategorie entscheidet das Vorzeichen. Gutschriften oder Rückzahlungen bitte in Actual kategorisieren.','ab-warn'));
    if(report.recurring.length) {
      container.append(el('h3','Mögliche regelmäßige Zahlungen'),
        el('p','In den drei Vormonaten je einmal in ähnlicher Höhe gebucht. Üblich ist der mittlere der drei Beträge. Erstattungen mindern die Gesamtausgaben, hier siehst du die ursprünglichen Zahlungen. Fehlende Buchungen sind ein Prüfhinweis.'));
      table(container,['Zahlung','Üblich','Im Monat','Abweichung'],report.recurring.map(r=>[
        r.payee+' · '+r.category+' ('+names[r.kind]+')',euros(r.typical),r.count?euros(r.actual):'Bisher keine',r.count?difference(r.typical,r.actual):'–']));
    }
    function renderGroups(){
      groups.replaceChildren();
      for(const kind of Object.keys(names)) {
        const booked=new Map(),unassigned=[];
        for(const c of report.categories.filter(c=>c.kind===kind)){
          const choice=choices.get(c.id);
          if(choice?.kind===kind && choice.plan && grouped[kind].has(choice.plan)) {
            const total=(booked.get(choice.plan)||0)+c.cents;
            if(!Number.isSafeInteger(total)) throw Error('Betrag zu groß für den Vergleich.');
            booked.set(choice.plan,total);
          } else unassigned.push([c.category+' · ohne Zuordnung','–',euros(c.cents),'–']);
        }
        const rows=[...grouped[kind]].map(([key,cents])=>[key,euros(cents),booked.has(key)?euros(booked.get(key)):'–',
          booked.has(key)?difference(cents,booked.get(key)):'–']);
        if(rows.length || unassigned.length) table(groups,[names[kind],'Plan','Gebucht','Abweichung'],rows.concat(unassigned));
      }
    }
    if(editable.length){
      chooser.append(el('summary','Kategorien zuordnen'),el('p','Wähle zu jeder Actual-Kategorie einen Posten im Monatsplan. Gleiche Namen sind vorausgewählt. Mehrere Kategorien können zusammengefasst werden.'));
      for(const c of editable){
        const label=el('label',names[c.kind]+' · '+c.category+' · '+euros(c.cents)),select=el('select');
        const options=[...grouped[c.kind].keys()];
        const matched=options.filter(key=>normalize(key)===normalize(c.category));
        const old=choices.get(c.id);
        select.add(new Option('Ohne Zuordnung',''));
        for(const key of options)select.add(new Option(key,key));
        select.value=old?(old.kind===c.kind && options.includes(old.plan)?old.plan:''):matched.length===1?matched[0]:'';
        const choose=()=>choices.set(c.id,{kind:c.kind,id:c.id,plan:select.value});
        choose();
        select.onchange=()=>{choose();renderGroups();};
        label.append(select);chooser.append(label);
      }
      chooser.append(btn('Zuordnung für diesen Fall speichern',()=>save([...choices.values()]),true));
      detail.append(chooser);
    }
    renderGroups();
    detail.append(groups,el('p','Ein Strich bedeutet, dass es keinen zugeordneten Vergleichswert gibt.','ab-muted'));
    container.append(el('h3','Vergleich nach Kategorie'),detail);
  }

  function open(){
    const shell=document.querySelector('#modal:not(.hidden) .lu-view');
    if(!shell || !allowed() || document.getElementById('actual-budget')) return;
    const id=String(window.__activeServerCaseId),userId=window.__currentUser.id,caseData=state.caseData;
    const label=[caseData.person?.firstName,caseData.person?.lastName].filter(Boolean).join(' ')||window.__offenerFallLabel?.()||'Geöffneter Fall';
    const dialog=el('dialog'),head=el('header'),body=el('section'),message=el('p','','ab-status');
    dialog.id='actual-budget';dialog.setAttribute('aria-label','Actual Budget');
    message.setAttribute('role','status');
    const abort=new AbortController();
    const observer=new MutationObserver(()=>{if(!same()) close();});
    function close(){
      abort.abort();observer.disconnect();
      window.removeEventListener('keydown',escape,true);
      window.removeEventListener('pagehide',close);
      dialog.close();dialog.remove();
    }
    function escape(e){if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();close();}}
    function same(){
      return dialog.open && shell.isConnected && !document.getElementById('modal')?.classList.contains('hidden') &&
        allowed() && userId===window.__currentUser.id && String(window.__activeServerCaseId)===id && caseData===state.caseData;
    }
    head.append(el('h2','Actual Budget'),btn('Schließen',close));
    dialog.append(head,el('p',label+' · Persönliche Verbindung · Nur lesen','ab-case'),body,message);
    shell.append(dialog);dialog.showModal();
    dialog.oncancel=e=>{e.preventDefault();close();};
    window.addEventListener('keydown',escape,true);window.addEventListener('pagehide',close);
    observer.observe(document.getElementById('modal'),{attributes:true,attributeFilter:['class'],subtree:true,childList:true});
    let link;
    async function call(path='',method='GET',data){
      if(!same()){close();throw Error('Fall gewechselt.');}
      const res=await fetch('/api/actual/'+encodeURIComponent(id)+path,{method,signal:abort.signal,cache:'no-store',credentials:'same-origin',
        ...(data?{headers:{'Content-Type':'application/json'},body:JSON.stringify({...data,revision:link.revision})}:{})});
      const result=await res.json().catch(()=>null);
      if(!same()){close();throw Error('Fall gewechselt.');}
      if(!res.ok || !result) {
        if(res.status===403 || res.status===409 && !['LINKED','DIFFERENT'].includes(result?.code)) body.replaceChildren(btn('Erneut laden',load));
        throw Error(result?.error||'Der Büroserver antwortet nicht.');
      }
      return result;
    }
    async function busy(text,run){
      if(body.inert || !same()) return;
      body.inert=true;message.className='ab-status';message.textContent=text;
      try{message.textContent=await run()||'';}
      catch(e){message.classList.add('ab-warn');message.textContent=e.message||'Verbindung fehlgeschlagen.';}
      finally{body.inert=false;}
    }
    function setup(){
      message.textContent='';
      body.replaceChildren(el('h3','Ein Budget mit diesem Fall verbinden'),
        el('p','Erstelle in Actual unter Einstellungen → Allgemein → Sicherheit einen API-Schlüssel für genau ein Euro-Budget. Zusätzliche Bankrechte sind entbehrlich.'));
      const url=field(body,'Actual-Server','url',link.url||'');
      url.placeholder='https://budget.beispiel.de';
      const token=field(body,'API-Schlüssel','password'),pass=field(body,'Verschlüsselungspasswort des Budgets (falls aktiviert)','password');
      const preview=el('div','','ab-section');
      const config=()=>({url:url.value.trim(),token:token.value.trim(),passphrase:pass.value});
      for(const input of [url,token,pass]) input.oninput=()=>{preview.replaceChildren();message.textContent='';};
      const controls=el('div','','ab-actions');
      controls.append(btn('Verbindung prüfen',()=>busy('Budget wird geprüft …',async()=>{
        preview.replaceChildren();
        const checked=await call('/preview','POST',config());
        preview.append(el('strong','„'+checked.name+'“ mit „'+label+'“ verbinden?'),
          el('p','Ich bestätige, dass dieses Budget in Euro geführt wird und zum geöffneten Fall gehört.'+(link.connected?' Die bisherige persönliche Zuordnung wird ersetzt.':'')),
          btn('Euro-Budget verbinden',()=>busy('Verbindung wird gespeichert …',async()=>{
            link=await call('','PUT',{...config(),preview:checked,confirm:true});
            token.value=pass.value='';show();return 'Budget verbunden.';
          }),true));
      }),true));
      if(link.connected)controls.append(btn('Abbrechen',show));
      body.append(controls,preview,el('p','Schon zur Prüfung lädt der Büroserver eine temporäre Budgetkopie. Zugangsdaten speichert er erst nach Bestätigung verschlüsselt. Der Vergleich ändert keine Buchungen oder Planwerte.','ab-muted'));
    }
    function show(){
      if(!link.connected)return setup();
      message.textContent='';
      const tools=el('div','','ab-actions'),approval=el('div','','ab-section'),output=el('section');
      body.replaceChildren(el('strong',link.unreadable?'Zugang nicht lesbar':link.name+' · '+link.url));
      if(!link.unreadable){
        const month=field(body,'Vergleichsmonat','month',link.month);
        month.max=link.month;month.min='1900-01';
        month.oninput=()=>{output.replaceChildren();message.textContent='';};
        tools.append(btn('Monat vergleichen',()=>busy('Buchungen werden gelesen …',async()=>{
          output.replaceChildren();approval.replaceChildren();
          const {report}=await call('/compare','POST',{month:month.value});
          reportView(report,output,link,mapping=>busy('Zuordnung wird gespeichert …',async()=>{
            link=await call('/categories','PUT',{mapping});
            output.querySelector('details').open=false;
            return 'Kategorien für diesen Fall gespeichert.';
          }));
        }),true));
      }
      tools.append(btn('Zugang ändern',setup),btn('Verbindung trennen',()=>{
        approval.replaceChildren(el('p','Persönlichen Zugang und Kategorienzuordnung entfernen? Das externe Budget bleibt erhalten.'),
          btn('Abbrechen',()=>approval.replaceChildren()),btn('Jetzt trennen',()=>busy('Verbindung wird getrennt …',async()=>{
            link=await call('','DELETE',{confirm:true});show();return 'Verbindung getrennt.';
          })));
      }));
      body.append(tools,approval,output);
    }
    function load(){return busy('Verbindung wird geladen …',async()=>{link=await call();show();});}
    load();
  }
  window.__actualBudget={allowed,open};
})();
