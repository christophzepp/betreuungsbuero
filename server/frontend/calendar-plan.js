/* Kalender 0.7 – reine Ansichtsmodelle, Schreiben ausschließlich über die Fach-APIs. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
  const online = () => window.__appMode==='online';
  const labels = {fristen:['Frist','Fristen'],tasks:['Aufgabe','Aufgaben'],followups:['Wiedervorlage','Wiedervorlagen']};
  const day = e => bridge?.day?.(e.startAt)||String(e.startAt||'').slice(0,10);
  const time = e => !e.allDay && (bridge?.time?.(e.startAt)||String(e.startAt||'').slice(11,16));
  const date = d => new Date(d+'T12:00').toLocaleDateString('de-DE',{weekday:'long',day:'numeric',month:'long'});
  const api = async (path, method='GET', value) => {
    if (!online()) throw Error('Bitte im Büro anmelden.');
    const res = await fetch('/api/calendar/'+path,{method,credentials:'same-origin',cache:'no-store',
      ...(value ? {headers:{'Content-Type':'application/json'},body:JSON.stringify(value)} : {})});
    const data=await res.json();
    if (!online()) throw Error('Anmeldung geändert. Bitte neu öffnen.');
    if (!res.ok) throw Error(data.error||'Kalender nicht erreichbar.');
    return data;
  };
  const id = () => Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
  const key = 'betreuungsbuero.calendar.compact.v1';
  let compact = false, category = 'all', bridge, indexError=false;
  try { compact=localStorage.getItem(key)==='1'; } catch {}
  function title(e) {
    const name=e.caseDisplay||e.caseLabel, text=e.title||'';
    return name&&!text.startsWith('['+name+']')?'['+name+'] '+text:text;
  }
  function description(e, type='Termin') {
    const name=e.caseDisplay||e.caseLabel, text=e.description||'';
    if(type==='Termin' && /\b(Hausbesuch|Besprechung)\b/i.test(e.title||''))type=/\bHausbesuch\b/i.test(e.title)?'Hausbesuch':'Besprechung';
    if (!name || text.startsWith('Fall '+name+' · ')) return text;
    return 'Fall '+name+' · '+type+(text?'\n'+text:'');
  }
  function display(e) {
    const kind = e.__pseudoList;
    return {...e,title:title(e),description:description(e,kind?labels[kind][0]:e.blockType?'Bearbeitungszeit':'Termin')};
  }
  // Das Original bleibt für Details, Suche und Abgleich unverändert. Im Raster
  // bekommt der Betreff seine eigene Zeile, auch bei sehr langen Fallnamen.
  function subject(e) {
    const name=e.caseDisplay||e.caseLabel, prefix='['+name+']';
    const text=String(e.title||'').trim();
    const bare=name&&text.startsWith(prefix)?text.slice(prefix.length).trim():text;
    return (e.__pseudoList?bare.replace(/^(Aufgabe|Frist|Wiedervorlage):\s*/i,''):bare)||bare||text;
  }
  function caption(e,icons) {
    const name=e.caseDisplay||e.caseLabel;
    const when=time(e);
    return '<span class="kp-subject">'+icons+(e.critical?'<b title="Kritisch">!</b> ':'')+
      (when?'<time>'+esc(when)+'</time> ':'')+esc(subject(e))+'</span>'+
      (name?'<span class="kp-person">'+esc(name)+'</span>':'');
  }
  async function index() {
    indexError=false;
    if (!online()) return window.__frAllOwnFristen?.()||[];
    try {
      const result=await api('day-index');
      if (!Array.isArray(result.deadlines)) throw Error('Fristenindex fehlt');
      return result.deadlines;
    } catch { indexError=true; return []; }
  }
  function merge(events, todos, rows) {
    const eventIds=new Set(), todoIds=new Set(), sourceIds=new Set(), out=[];
    const identity=(caseId,source)=>JSON.stringify([caseId||'',source]);
    for (const {caseId,caseLabel,caseDisplay,fr} of rows) {
      if (!fr?.id) continue;
      if (fr.calEventId) eventIds.add(identity(caseId,fr.calEventId));
      if (fr.todoId) todoIds.add(identity(caseId,fr.todoId));
      const ref=identity(caseId,fr.id);
      if (fr.status==='erledigt' || !/^\d{4}-\d\d-\d\d$/.test(fr.dueDate) || sourceIds.has(ref)) continue;
      sourceIds.add(ref);
      const token='deadline:'+encodeURIComponent(ref).replaceAll("'",'%27');
      out.push({id:token,masterId:token,deadlineId:fr.id,__calItemKind:'todo',__pseudoList:'fristen',itemType:'deadline',
        caseId,caseLabel,caseDisplay,category:'Frist',title:fr.title||'Frist',description:fr.dueTime?'Fällig um '+fr.dueTime+' Uhr':'',
        startAt:fr.dueDate+'T'+(fr.dueTime||'00:00'),endAt:fr.dueDate+'T'+(fr.dueTime||'00:00'),
        allDay:!fr.dueTime,color:'red',officeDeadline:fr.officeDeadline,critical:fr.critical});
    }
    for (const e of events) {
      if (eventIds.has(identity(e.caseId,e.masterId||e.id)) || (e.isFrist && !indexError)) continue;
      out.push(e);
    }
    for (const t of todos) {
      if (todoIds.has(identity(t.caseId,t.__todoId)) || (t.deadlineId && sourceIds.has(identity(t.caseId,t.deadlineId))) ||
          (['frist','deadline'].includes(t.sourceType) && sourceIds.has(identity(t.caseId,t.sourceId)))) continue;
      out.push(t);
    }
    return out.map(display);
  }
  const visible = (events,agenda=false) => events.filter(e=>agenda ? category==='all'||category===e.__pseudoList : !compact||!e.__pseudoList);
  let current = new Map(), byDate = new Map();
  function count(events,agenda=false) {
    current=new Map(); byDate=new Map();
    if (!agenda) for (const e of events) {
      const d=day(e);
      if (!byDate.has(d)) byDate.set(d,[]);
      byDate.get(d).push(e);
      if (!e.__pseudoList) continue;
      if (!current.has(d)) current.set(d,{fristen:[],tasks:[],followups:[]});
      current.get(d)[e.__pseudoList].push(e);
    }
    return visible(events,agenda);
  }
  function prioritize(events) {
    // Stabile Sortierung innerhalb eines Tages. Innerhalb der Gruppen
    // bleibt die Reihenfolge der Uhrzeiten aus der Kalenderfilterung.
    const rank=e=>e.critical?0:!e.__pseudoList?1:e.__pseudoList==='fristen'?2:3;
    return events.slice().sort((a,b)=>day(a).localeCompare(day(b))||rank(a)-rank(b));
  }
  function counters(d,short=false) {
    const groups=current.get(d);
    if (!groups || !/^\d{4}-\d\d-\d\d$/.test(d)) return '';
    const kinds=Object.keys(labels).filter(k=>groups[k].length);
    return '<div class="kp-counts'+(short?' kp-mini':'')+'" data-groups="'+kinds.length+'">'+kinds.map(k=>{
      const n=groups[k].length;
      const label=n+' '+labels[k][n===1?0:1];
      return '<button type="button" data-kp-day="'+d+'" data-kind="'+k+'" title="'+label+'" aria-label="'+label+', '+esc(date(d))+'">'+n+' <span>'+labels[k][n===1?0:1]+'</span><b>'+labels[k][0][0]+'</b></button>';
    }).join('')+'</div>';
  }
  function monthCount(d) {
    const groups=current.get(d);
    if(!groups)return '';
    return ', '+Object.entries(groups).filter(([,items])=>items.length)
      .map(([k,a])=>a.length+' '+labels[k][a.length===1?0:1]).join(', ');
  }
  function grouped(events,days,render) {
    if(!compact)return render(events);
    return days.map(d=>{
      const items=byDate.get(d)||[], stats=counters(d);
      if(!items.length&&!stats)return '';
      return '<h4 class="cal-agenda-date">'+esc(date(d))+'</h4>'+stats+items.map(bridge.row).join('');
    }).join('');
  }
  const button=(action,label,more='')=>'<button type="button" data-kp="'+action+'" '+more+'>'+esc(label)+'</button>';
  function toolbar(agenda) {
    const density=agenda?'':'<div class="kp-density" role="group" aria-label="Darstellung im Kalender">'+
      button('details','Details','aria-pressed="'+!compact+'" title="Betreff und Fall direkt im Raster anzeigen"')+
      button('counts','Zähler','aria-pressed="'+compact+'" title="Termine und Tageszähler im Raster anzeigen"')+'</div>';
    return '<div class="kp-bar">'+density+button('menu','Kalenderoptionen')+button('office','Bürofristen')+
      (agenda?'<select aria-label="Art der Einträge" data-kp-filter>'+[['all','Alle'],...Object.entries(labels).map(([k,v])=>[k,v[1]])].map(([k,l])=>'<option value="'+k+'" '+(category===k?'selected':'')+'>'+l+'</option>').join('')+'</select>':'')+
      '<button type="button" data-kp="review" data-kp-queue>Abgleich</button></div>'+
      (indexError?'<small role="alert">Fristenzähler nicht vollständig. Bitte Kalender neu öffnen.</small>':'');
  }
  let panel, handler;
  function show(heading,html,fn) {
    if(!panel?.isConnected) {
      panel=document.createElement('dialog');panel.className='kp-panel';panel.setAttribute('aria-labelledby','kp-heading');
      document.body.append(panel);
      panel.addEventListener('close',()=>{if(!panel.open){panel.remove();handler=null;}});
    }
    panel.innerHTML='<header><h2 id="kp-heading">'+esc(heading)+'</h2>'+button('close','Schließen')+'</header><div class="kp-content">'+html+'<p class="kp-error" role="alert" hidden></p></div>';
    handler=fn;
    if(!panel.open)panel.showModal();
    panel.scrollTop=0;
  }
  const close=()=>panel?.open&&panel.close();
  function message(err) {
    const el=panel?.open && panel.querySelector('.kp-error');
    if(el){el.hidden=false;el.textContent=err.message;el.scrollIntoView({block:'nearest'});}
    else if(window.toast)window.toast(err.message);else alert(err.message);
  }
  function menu() {
    show('Kalenderoptionen','<h3>Darstellung im Kalender</h3><p>Details zeigen Betreff und Fall direkt im Raster. Zähler fassen Fristen, Aufgaben und Wiedervorlagen zusammen. In beiden Ansichten öffnet ein Klick auf eine Zahl die zugehörige Liste.</p>'+
      '<div class="kp-sample">Beispiel · 10 Fristen · 50 Aufgaben · 5 Wiedervorlagen</div>'+
      button('toggle',compact?'Details anzeigen':'Nur Termine und Zähler im Raster')+
      '<h3>Fristen</h3>'+button('office','Gemeinsame Bürofristen')+button('today','Heute & überfällig')+button('settings','Warnzeiten und Handy')+
      (online()?'<h3>Abgleich</h3>'+button('privacy','Ziele und Fallangaben')+button('review','Ausstehende Änderungen')+button('cleanup','Bestand prüfen und bereinigen'):''));
  }
  function targetName(t){
    const task=t.kind==='task',kind=task?'Aufgabenliste':'Kalender';
    const providers={nextcloud:'Nextcloud',icloud:'Apple iCloud',caldav:'CalDAV',
      google:task?'Google Tasks':'Google Kalender',microsoft:task?'Microsoft To Do':'Microsoft 365 / Outlook',
      opentodo:'OpenTodo',vikunja:'Vikunja (CalDAV)','vikunja-api':'Vikunja (API)',openproject:'OpenProject'};
    const key=String(t.provider||'').trim().toLowerCase();
    const label=Object.hasOwn(providers,key)?providers[key]:'Externe Verbindung';
    const parts=[label];
    for(const entry of [t.displayName,t.name,kind]){
      const name=String(entry||'').trim();
      if(name&&name.toLowerCase()!==key&&!parts.some(s=>s.toLowerCase()===name.toLowerCase()))parts.push(name);
    }
    return parts.join(' · ');
  }
  function features(t) {
    const flags={read:'Lesen',create:'Anlegen',update:'Ändern',delete:'Löschen',free:'Frei',series:'Serien',exceptions:'Einzelausnahmen',reminders:'Erinnerungen'};
    return Object.entries(flags).map(([k,label])=>label+(t.capabilities?.[k]?' ✓':' –')).join(' · ')+
      (t.capabilities?.verified?'':' · Rechte am Ziel noch prüfen');
  }
  async function privacy() {
    const {targets,canManage}=await api('privacy');
    const select=(name,choices,val)=>'<select name="'+name+'" '+(canManage?'':'disabled')+'>'+choices.map(([v,l])=>'<option value="'+v+'" '+(v===val?'selected':'')+'>'+l+'</option>').join('')+'</select>';
    show('Ziele und Fallangaben','<p>Persönliche Standards lassen sich in der Kalenderverwaltung setzen. Unklare Freigaben und Gäste führen zu neutralen Angaben. Bestehende Kopien bitte gesondert prüfen. Externe Titel können auf dem Sperrbildschirm stehen.</p>'+
      (targets.map((t,i)=>'<section><h3>'+esc(targetName(t))+'</h3><small>'+esc(features(t))+'</small><label>Empfänger'+
        select('audience',[['unknown','Ungeprüft'],['trusted','Nur Büro und Vertretung'],['shared','Weitere Personen']],t.audience)+'</label><label>Fallangaben'+
        select('display',[['neutral','Neutral'],['code','Kürzel'],['name','Voller Name']],t.display)+'</label>'+
        (canManage?button('save','Freigabe speichern','data-i="'+i+'"'):'')+'</section>').join('')||'<p>Keine externen Ziele verfügbar.</p>'),
      async(action,btn)=>{
        if(action!=='save')return;
        const t=targets[btn.dataset.i],field=k=>btn.closest('section').querySelector('[name="'+k+'"]').value;
        const audience=field('audience'),display=audience==='trusted'?field('display'):'neutral';
        if(display==='name'&&!confirm('Volle Namen für '+targetName(t)+' freigeben?'))return;
        await api('privacy','PUT',{kind:t.kind,connectionId:t.connectionId,calendarRef:t.calendarRef,audience,display});
        await privacy();
      });
  }
  const statusLabel = {pending:'Intern gespeichert · Abgleich offen',review:'Zur Prüfung',uncertain:'Übertragung unbestätigt','missing-target':'Ziel fehlt'};
  const stateText=x=>x ? [x.title,x.description,x.startAt||x.dueAt,x.endAt,x.location,x.done?'Erledigt':''].filter(Boolean).join(' · ') : 'Kein bestätigter Stand';
  async function review() {
    const [{items},{targets}]=await Promise.all([api('sync-review'),api('privacy')]);
    const target=e=>targets.find(t=>t.kind===e.kind&&t.connectionId===e.connectionId&&t.calendarRef===e.calendarRef);
    show('Abgleich prüfen',items.map((e,i)=>'<section><h3>'+esc(e.title)+'</h3><p>'+esc(target(e)?targetName(target(e)):'Ziel nicht verfügbar')+'</p><strong>'+esc(statusLabel[e.status]||e.status)+'</strong><p>'+esc(e.reason)+'</p><p>Büro · '+esc(stateText(e.local))+'</p><p>Extern · '+esc(stateText(e.remote))+'</p>'+
      (e.status==='review'?button('keep','Internen Stand behalten','data-i="'+i+'"')+
        (e.canTakeTime?button('time','Zeit und Ort übernehmen','data-i="'+i+'"'):''):
        e.status==='uncertain'?button('checked-missing','Extern geprüft · Eintrag fehlt','data-i="'+i+'"'):'')+'</section>').join('')||'<p>Keine offenen Änderungen.</p>',async(choice,btn)=>{
      const item=items[btn.dataset.i];
      if(!item||!confirm(choice==='checked-missing'?'Anlage am ursprünglichen Ziel geprüft und sicher nicht vorhanden? Mit OK eine erneute Anlage zulassen.':'Entscheidung für diesen Eintrag speichern?'))return;
      await api('sync-review/'+item.kind+'/'+encodeURIComponent(item.id),'POST',{version:item.version,choice});
      await review();
    });
  }
  function refreshQueue() {
    const el=document.querySelector('[data-kp-queue]');
    if (!el || !online())return;
    api('sync-review').then(r=>{if(el.isConnected&&r.items?.length)el.textContent='Abgleich · '+r.items.length+' offen';}).catch(()=>{el.textContent='Abgleich prüfen';});
  }

  function list(d,k) {
    const rows=prioritize((k?current.get(d)?.[k]:byDate.get(d))||[]);
    const heading=k?labels[k][rows.length===1?0:1]:rows.length===1?'Eintrag':'Einträge';
    show(date(d)+' · '+rows.length+' '+heading,rows.map((e,i)=>{
      const type=e.__pseudoList?labels[e.__pseudoList][0]:'Termin';
      const meta=[type,e.critical?'Kritisch':'',time(e)?time(e)+' Uhr':'',e.caseDisplay||e.caseLabel,e.location].filter(Boolean);
      return '<section class="kp-day-row"><div><small>'+esc(meta.join(' · '))+'</small><h3>'+esc(subject(e))+'</h3></div><div>'+
        button('open','Öffnen','data-i="'+i+'"')+(e.__pseudoList?button('block','Zeit blocken','data-i="'+i+'"'):'')+'</div></section>';
    }).join(''),
      async(action,btn)=>{
        const e=rows[btn.dataset.i];
        if(action==='block')return block(e);
        close();await window.__calendarShowEditForm(e.masterId||e.id,d);
      });
  }
  function blockButton(e,type='todo') {
    return button('reserve','Zeit blocken','data-type="'+type+'" data-source="'+esc(e.nativeId||e.id)+'" data-case="'+esc(e.caseId)+'" data-date="'+esc(e.dueDate||e.dueAt)+'" data-title="'+esc(e.title)+'"');
  }
  const pad=n=>String(n).padStart(2,'0');
  const iso=d=>[d.getFullYear(),pad(d.getMonth()+1),pad(d.getDate())].join('-')+'T'+pad(d.getHours())+':'+pad(d.getMinutes());
  async function block(e) {
    const dest=online()?(await api('privacy')).targets.filter(t=>t.kind==='event'&&t.capabilities.create):[];
    const pref=bridge.pref('event'), requestId=id();
    const d=day(e)>=iso(new Date()).slice(0,10)?day(e):iso(new Date()).slice(0,10);
    const local=bridge.local('event');
    const read=()=>{
      const startAt=$('kp-start').value, duration=Number($('kp-duration').value);
      const endAt=iso(new Date(Date.parse(startAt)+60000*duration)),t=dest[$('kp-calendar').value];
      return {title:'Bearbeitungszeit',calendarPlan:1,caseId:e.caseId,caseLabel:e.caseLabel||'',
        blockType:e.deadlineId?'deadline':'todo',blockId:e.deadlineId||e.__todoId,startAt,endAt,allDay:false,
        connectionId:t?.connectionId||'local',calendarRef:t?.calendarRef||'',clientRequestId:requestId};
    };
    show('Zeit blocken','<p>'+esc(title(e))+'</p><p>Die Fälligkeit bleibt unverändert. Der Zeitblock ist ein eigener Termin.</p>'+
      '<label>Beginn<input id="kp-start" required type="datetime-local" value="'+esc(d)+'T09:00"></label>'+
      '<label>Dauer in Minuten<input id="kp-duration" required type="number" min="1" max="1440" value="30"></label>'+
      '<label>Kalender<select id="kp-calendar" required>'+(local?'<option value="local">Intern</option>':'<option value="">Bitte auswählen</option>')+
      dest.map((t,i)=>'<option value="'+i+'" '+(pref?.connectionId===t.connectionId&&pref?.calendarRef===t.calendarRef?'selected':'')+'>'+esc(targetName(t))+'</option>').join('')+
      '</select></label><div class="kp-sample" id="kp-sample"></div>'+button('create','Zeit verbindlich blocken'),
      async()=>{
        if(![...panel.querySelectorAll('input,select')].every(x=>x.reportValidity()))return;
        const payload=read();
        await bridge.create(payload);
        close();await bridge.reload();
      });
    const sample=$('kp-sample');
    const update=()=>preview(sample,{kind:'event',...read()});
    panel.querySelector('.kp-content').oninput=update;update();
  }
  function occurs(e,occ) {
    if(!occ?.isRecurringInstance || occ.masterId!==e.id)return null;
    const d=occ.originalDay||day(occ);
    const prior=(e.exceptions||[]).find(x=>x.day===d);
    return {day:d,origin:e.startAt,until:e.endAt,rule:e.recurrenceRule,revision:prior?.revision||0};
  }
  function occurrenceDialog(event,occ,action='moved') {
    const selected=occurs(event,occ);
    if(!selected)throw Error('Bitte das gewünschte Vorkommen im Kalender öffnen.');
    const start=occ.occurrenceStart||occ.startAt,end=occ.occurrenceEnd||occ.endAt;
    const remote=event.connectionId||event.externalUid;
    show('Einzelnes Vorkommen','<h3>'+esc(title(event))+'</h3><p>'+esc(date(selected.day))+' · Die übrige Serie bleibt unverändert.</p>'+
      (remote?'<p role="status">Die Ausnahme wird im Büro gespeichert. Im externen Kalender muss sie einzeln geprüft werden.</p>':'')+
      (action==='moved'?'<label>Neuer Beginn<input id="kp-move" type="'+(event.allDay?'date':'datetime-local')+'" value="'+esc(start.slice(0,event.allDay?10:16))+'" required></label>':'')+
      button('one',({moved:'Nur diesen Termin verschieben',cancelled:'Nur diesen Termin entfernen',done:'Nur diesen Termin erledigen',reset:'Ausnahme zurücknehmen'})[action])+
      (action!=='done'&&action!=='reset'&&!event.exceptions?.some(x=>x.state!=='reset')?button('all','Gesamte Serie …'):''),
      async choice=>{
        if(choice==='all'){
          if(!confirm('Diese Änderung auf die gesamte Serie anwenden?'))return;
          close();return bridge.whole(event,action);
        }
        let patch={state:action,...selected};
        if(action==='moved'){
          const input=$('kp-move');if(!input.reportValidity())return;
          const time=input.value+(event.allDay?'T00:00':'');
          if(iso(new Date(time))!==time)throw Error('Bitte die Uhrzeit prüfen.');
          patch.startAt=time;
          patch.endAt=event.allDay?iso(new Date(new Date(time).setDate(new Date(time).getDate()+Math.round((Date.parse(end)-Date.parse(start))/86400000)))):
            iso(new Date(Date.parse(time)+Date.parse(end)-Date.parse(start)));
        }
        if(online())await api('series/'+encodeURIComponent(event.id)+'/'+selected.day,'PUT',patch);
        else await bridge.localOccurrence(event,{...patch,revision:selected.revision+1});
        close();await bridge.reload();
      });
  }
  function seriesActions(e,occ){
    if (!e.recurrenceRule)return '';
    const html=occurs(e,occ)?button('done','Vorkommen erledigen','data-event="'+esc(e.id)+'"'):'';
    const exceptions=(e.exceptions||[]).filter(x=>x.state!=='reset');
    return html+(exceptions.length?'<details><summary>Ausnahmen · '+exceptions.length+(e.exceptionReview?' · Extern prüfen':'')+'</summary>'+
      exceptions.map(x=>'<p>'+esc(x.day)+' · '+esc(({moved:x.startAt,done:'Erledigt',cancelled:'Entfernt'})[x.state])+button('undo','Zurücknehmen','data-event="'+esc(e.id)+'" data-day="'+esc(x.day)+'"')+'</p>').join('')+'</details>':'');
  }
  function expand(e,originalDay,startAt,endAt){
    const exception=e.exceptions?.find(x=>x.day===originalDay);
    if(['done','cancelled'].includes(exception?.state))return [];
    if(exception?.state==='moved'){startAt=exception.startAt;endAt=exception.endAt;}
    return [{...e,id:e.id+'::'+originalDay,masterId:e.id,originalDay,startAt,endAt,occurrenceStart:startAt,occurrenceEnd:endAt,isRecurringInstance:true}];
  }
  async function preview(element,input) {
    const generation=element._generation=(element._generation||0)+1;
    if(!online() || !input.connectionId || input.connectionId==='local') {
      element.textContent=input.isFrist?'Intern · Ohne gewählten Arbeitskalender bleibt der Abgleich offen.':'Intern · Keine externe Übertragung.';
      return;
    }
    element.textContent='Vorschau wird geladen …';
    try {
      const {target,preview:p}=await api('preview','POST',input);
      if(generation!==element._generation)return;
      element.textContent=[targetName(target),p.title,p.description,p.location,
        p.display==='neutral'?'':'Der Titel kann auf dem Sperrbildschirm erscheinen.',
        input.includeLink&&!p.linkAvailable?'Link nicht verfügbar':'',
        input.isFrist&&!target.capabilities.free?'Frei nicht unterstützt. Keine Übertragung als belegte Zeit.':'',
        features(target)].filter(Boolean).join('\n');
    }catch(error){if(generation===element._generation)element.textContent='Vorschau fehlt · '+error.message;}
  }
  function formFields(prefix,e){
    const flag=(k,label)=>'<label><input id="'+prefix+k+'" type="checkbox" '+(e[k]?'checked':'')+'> '+label+'</label>';
    return '<div class="kp-options" data-prefix="'+prefix+'" data-request="'+id()+'">'+
      (online()&&prefix!=='frF_'?(prefix==='calNew'?flag('allowLocation','Ort extern anzeigen'):'')+flag('includeLink','Link zur Software')+flag('hasGuests','Gäste oder weitere Empfänger'):'')+
      (prefix==='todoNew'&&e.id&&e.recurrenceRule?flag('whole','Fälligkeit der gesamten Serie ändern'):'')+
      '<output class="kp-sample" aria-live="polite"></output></div>';
  }
  const flags=prefix=>Object.fromEntries(['allowLocation','includeLink','hasGuests'].map(k=>[k,!!$(prefix+k)?.checked]));
  function attach(prefix,e){
    const element=document.querySelector('[data-prefix="'+prefix+'"]');
    if(!element)return;
    const isDeadline=prefix==='frF_',kind=prefix==='todoNew'?'task':'event',v=k=>$(prefix+k)?.value;
    element._record=e;
    let original=null, timer;
    function update(){
      if(!element.isConnected)return;
      const target=isDeadline?(original||bridge.pref('deadline')):{connectionId:v('Connection'),calendarRef:v('Calendar')};
      preview(element.querySelector('output'),{...target,kind,isFrist:isDeadline,caseId:isDeadline?($('fd-editor')?.querySelector('[name=caseId]')?.value||e.caseId):bridge.selected(prefix+'CaseLabel'),
        title:v(isDeadline?'title':'Title'),dueDate:v('dueDate')||v('Due')||v('StartDate'),location:v('Location'),...flags(prefix),
        itemType:e.itemType,blockType:e.blockType});
    }
    if(isDeadline&&!e.nativeId&&online()) window.__calLoadConnections?.().then(update);
    if(isDeadline&&e.nativeId&&online()){
      api('deadlines/'+encodeURIComponent(e.caseId)+'/'+encodeURIComponent(e.nativeId)).then(x=>{
        original={connectionId:x.connectionId,calendarRef:x.calendarRef};update();
      }).catch(()=>{element.querySelector('output').textContent='Bisheriges Ziel bitte prüfen.';});
    }
    const form=element.closest('#fd-editor,.cal-form-grid,.todo-form-grid,.card,#calFullNewForm,#todoFullNewForm')||element;
    for(const type of ['input','change'])form.addEventListener(type,()=>{clearTimeout(timer);timer=setTimeout(update,180);});
    queueMicrotask(update);
  }
  function formPayload(prefix,payload){
    const el=document.querySelector('[data-prefix="'+prefix+'"]');
    if(!el)return true;
    const old=el._record;
    if(!old?.id&&payload.connectionId && payload.connectionId!=='local'&&!payload.calendarRef){
      message(Error('Bitte die konkrete Zielliste wählen. Der Entwurf bleibt geöffnet.'));return false;
    }
    if(old?.blockType&&[old.startAt,old.endAt].join()!==[payload.startAt,payload.endAt].join()){
      if(!confirm('Zeitblock verschieben? Die Fälligkeit bleibt unverändert.'))return false;
      payload.confirmBlock=true;
    }
    if(old?.id&&old.recurrenceRule&&(prefix==='calNew'||$(prefix+'whole')?.checked)){
      if(!confirm('Die gesamte Serie ändern?'))return false;
      payload.seriesScope='all';
    }
    if(old?.statusVersion)payload.statusVersion=old.statusVersion;
    Object.assign(payload,flags(prefix),{clientRequestId:el.dataset.request,calendarPlan:1});
    return true;
  }

  document.addEventListener('change',ev=>{
    if(ev.target.matches('.kp-panel select[name=audience]')){
      ev.target.closest('section').querySelector('[name=display]').value=ev.target.value==='trusted'?'code':'neutral';
    }
    if(ev.target.matches('[data-kp-filter]')){category=ev.target.value;bridge.reload();}
  });
  document.addEventListener('click',async ev=>{
    const btn=ev.target.closest?.('[data-kp],[data-kp-day]');
    if(!btn)return;
    ev.preventDefault();ev.stopPropagation();
    const {kp:action,kpDay,kind}=btn.dataset;
    if(btn.disabled)return;
    btn.disabled=true;
    try {
      if(kpDay)return list(kpDay,kind);
      switch(action){
        case 'close':return close();
        case 'menu':return menu();
        case 'day':return list(btn.dataset.date);
        case 'details':case 'counts':case 'toggle':
          compact=action==='toggle'?!compact:action==='counts';
          try{localStorage.setItem(key,compact?'1':'0');}catch{}
          close();return await bridge.reload();
        case 'privacy':return await privacy();
        case 'review':return await review();
        case 'office':case 'today':case 'settings':close();return await window.__calendarReminders.open(action);
        case 'cleanup':close();return await window.__calendarCleanup.open();
        case 'reserve':{
          const x=btn.dataset;
          return await block({title:x.title,caseId:x.case,startAt:x.date,...(x.type==='todo'?{__todoId:x.source}:{deadlineId:x.source})});
        }
        case 'done':case 'undo':{
          const e=await bridge.event(btn.dataset.event);
          const occ=action==='undo'?{isRecurringInstance:true,masterId:e.id,originalDay:btn.dataset.day}:bridge.occ();
          return occurrenceDialog(e,occ,action==='undo'?'reset':'done');
        }
        default:if(panel?.contains(btn))await handler?.(action,btn);
      }
    } catch (error) { message(error); } finally { btn.disabled=false; }
  },true);
  function openLink(){
    if(location.hash!=='#calendar'||!online()||!window.openCalendarFullView)return;
    history.replaceState(null,'',location.pathname+location.search);
    window.openCalendarFullView();
  }
  window.addEventListener('hashchange',openLink);
  if(location.hash==='#calendar'){
    const interval=setInterval(()=>{if(online()){clearInterval(interval);openLink();}},500);
    window.addEventListener('pagehide',()=>clearInterval(interval),{once:true});
  }
  window.__calendarPlan={api,index,merge,count,counters,monthCount,prioritize,grouped,toolbar,refreshQueue,title,description,display,subject,caption,blockButton,
    entries:d=>byDate.get(d)||[],
    expand,occurs,occurrenceDialog,seriesActions,formFields,attach,formPayload,
    bind:b=>{bridge=b;},get compact(){return compact;},get days(){return [...current.keys()].sort();},
    get statuses(){return statusLabel;}};
  window.__calendarPlan.bind(window.__calendarBridge);
})();
