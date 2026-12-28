
/* Kalender + Aufgabenverwaltung (Phase 7, Plan Abschnitt AB) - buerobezogen (nicht an einen
   einzelnen Fall gebunden, daher NICHT Teil von state/state.ui, das beim Fallwechsel/-schliessen
   geleert wird - siehe newState()). Lokal: eigener localStorage-Schluessel, unabhaengig vom
   Fall-Lebenszyklus. Online: server/routes/calendar.js + routes/todos.js (SQLite, buerobezogen
   sichtbar wie Faelle). "Smarte" Fallzuordnung erfolgt rein anzeigeseitig ueber einen
   Namens-Teilstring-Abgleich mit dem Termin-/Aufgabentitel - kein fester caseId-Verweis auf dem
   Termin selbst, damit sich nichts nachpflegen muss, wenn Stammdaten sich aendern. */
(function(){
'use strict';

const CAL_STORAGE_KEY='betreuungsbuero.calendarEvents.v1';
const TODO_STORAGE_KEY='betreuungsbuero.todos.v1';
window.CAL_STORAGE_KEY=CAL_STORAGE_KEY;
window.TODO_STORAGE_KEY=TODO_STORAGE_KEY;

function planRecordList(items){
  if(!Array.isArray(items))throw new Error('Planungsbestand ist keine gültige Liste.');
  const ids=new Set();
  for(const item of items){if(!item||Array.isArray(item)||typeof item!=='object'||typeof item.id!=='string'||!item.id.trim()||ids.has(item.id))throw new Error('Planungsbestand enthält ungültige oder doppelte Kennungen.');ids.add(item.id)}
  return items;
}
function planRecordMode(mode){if(window.__appMode!==mode)throw new Error('Der Betriebsmodus wurde geändert. Bitte neu laden und den Bestand prüfen.')}
function loadLocal(key,strict=false){try{const raw=localStorage.getItem(key);const parsed=raw==null?[]:JSON.parse(raw);return strict?planRecordList(parsed):(Array.isArray(parsed)?parsed:[])}catch(error){if(strict)throw error;return []}}
function saveLocal(key,items,strict=false){try{const value=JSON.stringify(items);localStorage.setItem(key,value);if(strict&&localStorage.getItem(key)!==value)throw new Error('Speichern fehlgeschlagen.')}catch(_e){if(strict)throw new Error('Die Änderung konnte nicht im lokalen Speicher gespeichert werden.')}try{window.__calendarTodoLocalSaved?.()}catch(_e){}}
function isOnline(){return window.__appMode==='online'}
function uid(){return 'local-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8)}

/* ===== ICS (RFC 5545) - minimaler client-seitiger Parser fuer den Datei-Import, funktional
   dasselbe Vorgehen wie server/caldav.js (getrennter JS-Kontext, keine Code-Teilung zwischen
   Node-Backend und dieser statischen HTML-App moeglich). Bewusst kein RRULE/Zeitzonen-Datenbank-
   Support (siehe dortiger Kommentar) - fuer den Team-Kalender eines Betreuungsbueros ausreichend. */
function unfoldIcsLines(text){
  const raw=String(text||'').replace(/\r\n/g,'\n').split('\n');
  const lines=[];
  for(const line of raw){
    if((line.startsWith(' ')||line.startsWith('\t'))&&lines.length)lines[lines.length-1]+=line.slice(1);
    else if(line.trim())lines.push(line);
  }
  return lines;
}
function unescapeIcsText(v){return String(v||'').replace(/\\n/gi,'\n').replace(/\\,/g,',').replace(/\\;/g,';').replace(/\\\\/g,'\\')}
function icsDateToIso(value,isAllDay){
  const v=String(value||'').trim();
  if(!v)return '';
  if(isAllDay||/^\d{8}$/.test(v)){
    const m=v.match(/^(\d{4})(\d{2})(\d{2})/);
    return m?`${m[1]}-${m[2]}-${m[3]}T00:00:00`:'';
  }
  const m=v.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z)?$/);
  if(!m)return '';
  const [,y,mo,d,h,mi,s,z]=m;
  return `${y}-${mo}-${d}T${h}:${mi}:${s}${z?'Z':''}`;
}
function parseIcsComponents(text){
  const lines=unfoldIcsLines(text);
  const components=[];
  let current=null;
  for(const line of lines){
    const colonIdx=line.indexOf(':');
    if(colonIdx<0)continue;
    const rawName=line.slice(0,colonIdx),value=line.slice(colonIdx+1);
    const [name,...paramParts]=rawName.split(';');
    const upperName=name.toUpperCase();
    if(upperName==='BEGIN'&&(value==='VEVENT'||value==='VTODO')){current={type:value,props:{}};continue}
    if(upperName==='END'&&(value==='VEVENT'||value==='VTODO')){if(current)components.push(current);current=null;continue}
    if(!current)continue;
    const isAllDay=paramParts.some(p=>/^VALUE=DATE$/i.test(p));
    current.props[upperName]={value,isAllDay};
  }
  return components;
}
function icsPriorityToLabel(v){const n=Number(v);if(!n)return 'normal';if(n<=4)return 'high';if(n>=6)return 'low';return 'normal'}
function componentToEvent(comp){
  const p=comp.props,allDay=!!(p.DTSTART&&p.DTSTART.isAllDay);
  return {
    title:unescapeIcsText(p.SUMMARY?p.SUMMARY.value:''),
    description:unescapeIcsText(p.DESCRIPTION?p.DESCRIPTION.value:''),
    location:unescapeIcsText(p.LOCATION?p.LOCATION.value:''),
    startAt:p.DTSTART?icsDateToIso(p.DTSTART.value,allDay):'',
    endAt:p.DTEND?icsDateToIso(p.DTEND.value,allDay):(p.DTSTART?icsDateToIso(p.DTSTART.value,allDay):''),
    allDay
  };
}
function componentToTodo(comp){
  const p=comp.props,status=p.STATUS?p.STATUS.value.toUpperCase():'';
  return {
    title:unescapeIcsText(p.SUMMARY?p.SUMMARY.value:''),
    description:unescapeIcsText(p.DESCRIPTION?p.DESCRIPTION.value:''),
    dueAt:p.DUE?icsDateToIso(p.DUE.value,p.DUE.isAllDay):'',
    done:status==='COMPLETED'||!!(p['PERCENT-COMPLETE']&&Number(p['PERCENT-COMPLETE'].value)>=100),
    priority:p.PRIORITY?icsPriorityToLabel(p.PRIORITY.value):'normal'
  };
}

/* ===== ICS-Export - Kehrfunktion zum Parser oben. Exportiert wird bewusst aus der UNexpandierten
   Rohliste (calEventsRaw(), nicht calEvents()) - expandCalendarEvents() erzeugt pro Serientermin
   eine Instanz je Vorkommen (siehe dortiger Kommentar), ein Export daraus wuerde denselben Termin
   dutzendfach als Einzeltermine statt als eine einzige wiederkehrende Serie ausgeben. Das
   Wiederholungsmodell dieser App ({freq,interval,until,count}, siehe parseRecurrenceRule) bildet
   exakt eine feste "alle N Tage/Wochen/Monate/Jahre [bis DATUM|N mal]"-Regel ohne Wochentags-/
   Monatstags-Einschraenkungen ab - das ist verlustfrei 1:1 als RFC5545-RRULE (FREQ/INTERVAL/UNTIL/
   COUNT, ohne BYDAY o.ae.) darstellbar, siehe recurrenceRuleToRRule() unten. */
function icsEscapeText(v){return String(v||'').replace(/\\/g,'\\\\').replace(/;/g,'\\;').replace(/,/g,'\\,').replace(/\n/g,'\\n')}
function isoToIcsDateTime(iso){
  const d=iso?new Date(iso):null;
  if(!d||isNaN(d))return '';
  const p=n=>String(n).padStart(2,'0');
  return `${d.getFullYear()}${p(d.getMonth()+1)}${p(d.getDate())}T${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}
/* DTSTAMP muss nach RFC 5545 in UTC stehen. Bis 31.08.2026 wurde hier die LOKALE Uhrzeit aus
   isoToIcsDateTime geholt und einfach ein "Z" angehaengt - in deutscher Sommerzeit war der
   Zeitstempel damit zwei Stunden in der Zukunft. Kalenderprogramme entscheiden anhand von DTSTAMP,
   welche Fassung eines Termins die neuere ist; ein vorgestellter Zeitstempel laesst eine alte
   Ausfuhr eine echte Aenderung ueberstimmen. Deshalb hier ausdruecklich die UTC-Bestandteile. */
function icsUtcStamp(date){
  /* Nach Faehigkeit pruefen statt per instanceof: Die App oeffnet eigene Fenster (Solo-Ansicht),
     und ein dort erzeugtes Datum ist kein "instanceof Date" dieses Fensters - der Zeitstempel
     waere still auf die aktuelle Uhrzeit zurueckgefallen. */
  const d=(date&&typeof date.getUTCFullYear==='function')?date:new Date();
  const p=n=>String(n).padStart(2,'0');
  return `${d.getUTCFullYear()}${p(d.getUTCMonth()+1)}${p(d.getUTCDate())}T${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}Z`;
}
function isoToIcsDateOnly(iso){
  const m=String(iso||'').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m?`${m[1]}${m[2]}${m[3]}`:'';
}
// RFC5545 verlangt harte Zeilenumbrueche nach spaetestens 75 Oktetts (Fortsetzungszeile beginnt mit
// einem Leerzeichen) - ohne Faltung wuerden lange DESCRIPTION/SUMMARY-Zeilen manche strengeren
// Kalenderprogramme (u.a. Outlook) zum Ablehnen der ganzen Datei bringen.
function icsFoldLine(line){
  const bytes=[...line].reduce((sum,ch)=>sum+new TextEncoder().encode(ch).length,0);
  if(bytes<=75)return line;
  let out='',cur=0,chunk='';
  for(const ch of line){
    const chLen=new TextEncoder().encode(ch).length;
    if(cur+chLen>74){out+=(out?'\r\n ':'')+chunk;chunk='';cur=0}
    chunk+=ch;cur+=chLen;
  }
  return out+(out?'\r\n ':'')+chunk;
}
/* UNTIL muss nach RFC 5545 (3.3.10) dieselbe Wertart tragen wie DTSTART: bei einem ganztaegigen
   Termin ein DATE, bei einer schwebenden Ortszeit eine schwebende Zeit. Bis 31.08.2026 stand hier
   immer die UTC-Form "…T235959Z" - bei Ganztagsserien ist das nach der Norm unzulaessig, und
   strenge Gegenstellen (Outlook/Exchange, manche CalDAV-Server) verwerfen dann die Wiederholung
   oder den ganzen Termin. Die Ausfuhr dieser Datei schreibt DTSTART/DUE stets als schwebende
   Ortszeit, deshalb hier nie ein "Z". */
function recurrenceRuleToRRule(raw,untilForm){
  const rule=parseRecurrenceRule(raw);
  if(!rule)return '';
  const freqMap={daily:'DAILY',weekly:'WEEKLY',monthly:'MONTHLY',yearly:'YEARLY'};
  let s=`FREQ=${freqMap[rule.freq]}`;
  if(rule.interval>1)s+=`;INTERVAL=${rule.interval}`;
  if(rule.count)s+=`;COUNT=${rule.count}`;
  else if(rule.until)s+=`;UNTIL=${isoToIcsDateOnly(rule.until)}${untilForm==='date'?'':'T235959'}`;
  return s;
}
function eventToIcsLines(e){
  const lines=['BEGIN:VEVENT',`UID:${e.id}@betreuungsbuero-dokumentenassistent`,`DTSTAMP:${icsUtcStamp()}`];
  if(e.allDay){
    lines.push(`DTSTART;VALUE=DATE:${isoToIcsDateOnly(e.startAt)}`);
    lines.push(`DTEND;VALUE=DATE:${isoToIcsDateOnly(e.endAt||e.startAt)}`);
  }else{
    lines.push(`DTSTART:${isoToIcsDateTime(e.startAt)}`);
    lines.push(`DTEND:${isoToIcsDateTime(e.endAt||e.startAt)}`);
  }
  lines.push(`SUMMARY:${icsEscapeText(e.title)}`);
  if(e.description)lines.push(`DESCRIPTION:${icsEscapeText(e.description)}`);
  if(e.location)lines.push(`LOCATION:${icsEscapeText(e.location)}`);
  if(e.onlineUrl)lines.push(`URL:${icsEscapeText(e.onlineUrl)}`);
  const rrule=recurrenceRuleToRRule(e.recurrenceRule,e.allDay?'date':'floating');
  if(rrule)lines.push(`RRULE:${rrule}`);
  lines.push('END:VEVENT');
  return lines.map(icsFoldLine);
}
function todoToIcsLines(t){
  const prioMap={high:4,normal:5,low:6};
  const lines=['BEGIN:VTODO',`UID:${t.id}@betreuungsbuero-dokumentenassistent`,`DTSTAMP:${icsUtcStamp()}`];
  if(t.dueAt)lines.push(`DUE:${isoToIcsDateTime(t.dueAt)}`);
  if(t.startAt)lines.push(`DTSTART:${isoToIcsDateTime(t.startAt)}`);
  lines.push(`SUMMARY:${icsEscapeText(t.title)}`);
  if(t.description)lines.push(`DESCRIPTION:${icsEscapeText(t.description)}`);
  lines.push(`STATUS:${t.done?'COMPLETED':'NEEDS-ACTION'}`);
  lines.push(`PRIORITY:${prioMap[t.priority]||5}`);
  const rrule=recurrenceRuleToRRule(t.recurrenceRule,'floating');   /* DUE steht als schwebende Ortszeit */
  if(rrule)lines.push(`RRULE:${rrule}`);
  lines.push('END:VTODO');
  return lines.map(icsFoldLine);
}
function buildIcsCalendar(componentLineGroups,calName){
  return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Betreuungsbuero Dokumentenassistent//DE','CALSCALE:GREGORIAN',icsFoldLine(`X-WR-CALNAME:${icsEscapeText(calName)}`),...componentLineGroups.flat(),'END:VCALENDAR'].join('\r\n');
}

/* ===== Datenzugriff (lokal ODER online, je nach window.__appMode) ===== */
const planRecordWrites=new Map();
async function planRecordOnline(kind,method,id,input){
  if(method!=='POST'&&(typeof id!=='string'||!id.trim()))throw new Error('Vorgangskennung fehlt.');
  if(method!=='DELETE'&&(!input||Array.isArray(input)||typeof input!=='object'))throw new Error('Ungültige Planungsänderung.');
  if(input&&Object.prototype.hasOwnProperty.call(input,'id')&&(method==='POST'||input.id!==id))throw new Error('Die Vorgangskennung darf nicht geändert werden.');
  const mode=window.__appMode,body=method==='DELETE'?undefined:JSON.stringify(input),value=body?JSON.parse(body):null;
  const signature=body?JSON.stringify(value,(_key,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v):'';
  const key=JSON.stringify([mode,kind,method==='POST'?['new',signature]:['id',id]]),prior=planRecordWrites.get(key);
  if(prior){if(prior.error)throw prior.error;if(prior.method!==method||prior.signature!==signature)throw new Error('Bitte den laufenden Speichervorgang abwarten.');return prior.promise}
  const record={method,signature};
  record.promise=Promise.resolve().then(async()=>{
    let started=false;
    try{
      planRecordMode(mode);started=true;
      const base=kind==='calendar'?'/api/calendar/events':'/api/todos';
      const res=await fetch(base+(method==='POST'?'':'/'+encodeURIComponent(id)),{method,credentials:'same-origin',...(body?{headers:{'Content-Type':'application/json'},body}:{})});
      const data=await res.json();if(!res.ok)throw new Error(data.error||'Planungsänderung fehlgeschlagen.');
      planRecordMode(mode);
      if(method==='DELETE'){if(data.ok!==true)throw new Error('Löschbestätigung fehlt.');return}
      let result=planRecordList([data[kind==='calendar'?'event':'todo']])[0];
      if(typeof result.title!=='string'||!result.title.trim()||(method==='PUT'&&result.id!==id))throw new Error('Unpassende Speicherbestätigung.');
      const fields=kind==='calendar'?['title','description','location','onlineUrl','color','startAt','endAt','allDay','recurrenceRule','reminderAt']:['title','description','dueAt','startAt','done','priority','recurrenceRule','itemType','sourceType','sourceId','sourceModule','sourceRef'];
      for(const field of fields)if(value[field]!=null&&result[field]!==value[field])throw new Error('Gespeicherter Wert wurde nicht passend bestätigt: '+field);
      if(value.caseId&&result.caseId!==value.caseId)throw new Error('Fallzuordnung wurde nicht passend bestätigt.');
      if(kind==='todo')result=normalizeTodoRecord(result);
      await planRecordDocument(kind,result,'created');
      if(kind==='todo'&&value.done===true)await planRecordDocument(kind,result,'completed');
      return result;
    }catch(error){
      if(started){const uncertain=new Error('Planungsänderung nicht bestätigt. Bitte neu laden und vor Wiederholung den Bestand abgleichen. '+(error.message||''));uncertain.unconfirmed=true;record.error=uncertain;throw uncertain}
      throw error;
    }finally{if(!record.error)planRecordWrites.delete(key)}
  });
  planRecordWrites.set(key,record);return record.promise;
}
function planRecordLocal(kind,method,id,input){
  const key=kind==='calendar'?CAL_STORAGE_KEY:TODO_STORAGE_KEY,items=loadLocal(key,true);
  if(method!=='DELETE'&&(!input||Array.isArray(input)||typeof input!=='object'))throw new Error('Ungültige Planungsänderung.');
  if(input&&Object.prototype.hasOwnProperty.call(input,'id')&&(method==='POST'||input.id!==id))throw new Error('Die Vorgangskennung darf nicht geändert werden.');
  let result;
  if(method==='POST'){
    result={title:'',description:'',...(kind==='calendar'?{location:'',allDay:false}:{dueAt:'',done:false,priority:'normal'}),...input,id:uid()};
    if(kind==='todo')result=normalizeTodoRecord(result);
    items.push(result);planRecordList(items);
  }else{
    const index=items.findIndex(item=>item.id===id);
    if(index<0)throw new Error('Eintrag nicht mehr vorhanden.');
    if(method==='DELETE')items.splice(index,1);
    else{result={...items[index],...input};if(kind==='todo')result=normalizeTodoRecord(result);items[index]=result}
  }
  saveLocal(key,items,true);return result;
}

async function planRecordDocument(kind,item,action,sourceId){
  if(!item||(!item.caseId&&!item.caseLabel))return;
  try{
    const result=await (kind==='calendar'?autoDokuCalendarV168(item,action,sourceId):autoDokuTodoV168(item,action,sourceId));
    if(result&&typeof result.id==='string'&&result.id.trim())return;
  }catch(_error){/* Die bereits bestätigte Fachspeicherung bleibt erfolgreich. */}
  try{toast((kind==='calendar'?'Termin':'Aufgabe')+' ist gespeichert; automatische Dokumentation nicht bestätigt. Bitte die Dokumentation prüfen.')}catch(_error){/* Auch ein Anzeigefehler darf keinen zweiten Fachauftrag auslösen. */}
}
const planFormSaves=new WeakMap();
function planFormDraft(root){return JSON.stringify([...root.querySelectorAll('input,select,textarea')].filter(el=>el.type!=='file').map(el=>[el.id,el.type==='checkbox'?el.checked:el.value]))}
async function planFormSave(kind,payload,linkedMeta,ui){
  const root=ui.current();if(!root||ui.busy())return;
  const mode=window.__appMode,activeCase=window.__activeServerCaseId,pending=ui.pending(),field=root.querySelector('input,select,textarea'),draft=planFormDraft(root);
  let record=planFormSaves.get(root);
  if(!record||record.field!==field||record.mode!==mode||record.pending!==pending||record.id!==ui.id())record={field,mode,pending,id:ui.id()};
  const same=()=>ui.current()===root&&root.isConnected&&root.querySelector('input,select,textarea')===field&&ui.pending()===pending&&ui.id()===record.id&&window.__appMode===mode&&window.__activeServerCaseId===activeCase;
  const label=ui.label||(kind==='calendar'?'Termin':'Aufgabe'),confirmed=label+' gespeichert. ';
  const notify=message=>{try{if(same())ui.error(message);else toast(message)}catch(_error){try{toast(message)}catch(_displayError){}}};
  if(record.error){notify(record.error);return}if(record.running)return;record.running=true;
  planFormSaves.set(root,record);const files=[...new Set(pending)],wasNew=!record.id;
  let saved,released=false,closing=false;
  const changed=()=>{if(same())return false;record.error=confirmed+'Die Ansicht wurde gewechselt. Bitte neu laden und den Vorgang samt Anlagen prüfen.';notify(record.error);return true};
  ui.setBusy(true);
  try{
    saved=record.id?await (kind==='calendar'?calUpdate(record.id,payload):todoUpdate(record.id,payload)):await (kind==='calendar'?calCreate(payload):todoCreate(payload));
    if(changed())return;
    record.id=saved.id;ui.setId(saved.id);
    try{ui.saved?.(saved,wasNew)}catch(error){record.notice='Der Formularabschluss ist nicht vollständig: '+(error.message||'Anzeige fehlgeschlagen.')}
    if(wasNew&&linkedMeta){try{if(typeof window.__goalDecisionPlanningLinkedActionSaved!=='function')throw new Error('Verknüpfung nicht verfügbar.');await window.__goalDecisionPlanningLinkedActionSaved(linkedMeta,saved)}catch(error){record.notice='Die Verknüpfung ist nicht bestätigt: '+(error.message||'Bitte prüfen.')}}
    if(changed())return;
    for(const file of files){
      if(changed())return;if(!pending.includes(file))continue;
      try{await (kind==='calendar'?calAddAttachment(saved.id,file):todoAddAttachment(saved.id,file));if(same())for(let i=pending.length-1;i>=0;i--)if(pending[i]===file)pending.splice(i,1)}catch(_error){/* Auswahl und Wiederholungsschutz des Anlagenschreibers bleiben erhalten. */}
    }
    if(changed())return;
    window.__attMapVergessen(kind);
    if(pending.length||record.notice){
      let message=confirmed+(record.notice||'')+(pending.length?' '+pending.length+' Anlage(n) sind nicht bestätigt. Bitte den Anlagenbestand neu laden und vor einer Wiederholung abgleichen.':'');
      try{ui.partial?.(saved);await ui.refresh(saved.id,same)}catch(_error){message+=' Die Anlagenanzeige konnte nicht aktualisiert werden.'}
      notify(message);return;
    }
    if(planFormDraft(root)!==draft){notify(confirmed+'Neuere Eingaben bleiben im Formular erhalten. Bitte diese gesondert speichern.');return}
    ui.setBusy(false);released=true;closing=true;await ui.complete(saved,wasNew);
  }catch(error){
    const message=saved?confirmed+(closing?'Die Anzeige konnte nicht aktualisiert werden: ':'Der Abschluss ist nicht vollständig: ')+(error.message||'Bitte prüfen.'):(error.message||label+' konnte nicht gespeichert werden.');
    if(!saved&&error.unconfirmed)record.error=message;
    notify(message);
  }finally{
    record.running=false;if(!released&&same())ui.setBusy(false);
    if(!record.error&&!record.notice&&planFormSaves.get(root)===record)planFormSaves.delete(root);
  }
}
async function planLegacySave(kind,payload,linkedMeta,options={}){
  const calendar=kind==='calendar',formId=calendar?'calFullNewForm':'todoFullNewForm',current=()=>document.getElementById(formId),root=current();
  let buttons=[],savedValue;
  return planFormSave(kind,payload,linkedMeta,{
    label:options.label,current,busy:()=>false,id:()=>calendar?calFormEditId:todoFormEditId,setId:id=>{if(calendar)calFormEditId=id;else todoFormEditId=id},pending:()=>calendar?calFormPendingFiles:todoFormPendingFiles,error:message=>toast(message),
    setBusy:on=>{root.setAttribute('aria-busy',String(on));if(on){buttons=[...root.querySelectorAll('button,input,select,textarea')].map(el=>[el,el.disabled]);buttons.forEach(([el])=>el.disabled=true)}else{buttons.forEach(([el,disabled])=>el.disabled=disabled);if(savedValue){if(calendar)calMobileLockStorage(savedValue);else todoWorkLockStorage(savedValue)}}},saved:saved=>{savedValue=saved},
    refresh:async(id,same)=>{const section=root.querySelector(calendar?'#calPendingAttachments':'#todoPendingAttachments');if(!section)return;const html=await attachmentsSectionHTML(kind,id);if(same()&&section.isConnected)section.innerHTML=html+pendingAttachmentsHTML(kind,true)},
    complete:async(saved,wasNew)=>{
      delete root.dataset.gdpLinkedToken;toast((options.label||(calendar?'Termin':'Aufgabe'))+(wasNew?' gespeichert.':' aktualisiert.'));
      if(calendar){calFullSelectedDay=options.startDate;calFormEditId=null;await window.openCalendarFullView()}
      else{todoFormEditId=null;if(options.itemType==='followup'&&typeof window.__caseOverview?.openFollowups==='function')await window.__caseOverview.openFollowups();else await window.openTodoFullView()}
      scheduleMiniRender();
    }
  });
}
const planFormAttachmentLoads=new WeakMap();
async function planFormAttachments(kind,id,view){
  const root=view.current(),section=root?.querySelector(view.selector);
  if(!root?.isConnected||!section||view.id()!==id)return false;
  const field=root.querySelector('input,select,textarea'),pending=view.pending(),mode=window.__appMode,request={};
  planFormAttachmentLoads.set(section,request);
  const html=id?await attachmentsSectionHTML(kind,id):'';
  if(planFormAttachmentLoads.get(section)!==request||view.current()!==root||!root.isConnected||!section.isConnected||root.querySelector(view.selector)!==section||root.querySelector('input,select,textarea')!==field||view.id()!==id||view.pending()!==pending||window.__appMode!==mode)return false;
  section.innerHTML=view.render(html,pending);view.polish?.(section);return true;
}
async function calEventsRaw({strict=false}={}){
  if(isOnline()){
    const mode=window.__appMode;
    try{const res=await fetch('/api/calendar/events',{credentials:'same-origin'});if(!res.ok)throw new Error('Kalender konnte nicht geladen werden.');const d=await res.json();const items=planRecordList(d.events);planRecordMode(mode);promptEventsCache=items;return items}catch(error){if(strict)throw error;return []}
  }
  return loadLocal(CAL_STORAGE_KEY,strict);
}
// Serientermine werden hier zentral expandiert, damit jede Anzeige (Mini-Widget, Monats-/Wochen-/
// Tagesansicht, Indikatoren) automatisch alle Instanzen sieht, ohne selbst expandieren zu muessen.
const autoDokuElapsedCalendarSeenV168=new Set();
function autoDokuCalendarV168(ev,action,sourceId){
  if(!ev||(!ev.caseId&&!ev.caseLabel)||typeof window.createAutoDokuEntry!=='function')return Promise.resolve(null);
  return window.createAutoDokuEntry({
    sourceModule:'calendar',sourceId:String(sourceId||ev.id||''),action,
    payload:{caseId:ev.caseId||'',caseLabel:ev.caseLabel||'',date:String(ev.startAt||'').slice(0,10),
      title:ev.title||'',description:ev.description||'',location:ev.location||'',
      startAt:ev.startAt||'',endAt:ev.endAt||''}
  });
}
function autoDokuElapsedCalendarsV168(events){
  if(typeof window.createAutoDokuEntry!=='function')return;
  const now=Date.now();
  (events||[]).filter(e=>e&&(!e.isMultiDaySegment||e.segLast)&&new Date(e.endAt||e.startAt).getTime()<now)
    .filter(e=>e.caseId||e.caseLabel).slice(-250).forEach(e=>{
      const sourceId=String(e.id||e.masterId||'');
      if(!sourceId||autoDokuElapsedCalendarSeenV168.has(sourceId))return;
      autoDokuElapsedCalendarSeenV168.add(sourceId);
      Promise.resolve(autoDokuCalendarV168(e,'elapsed',sourceId)).catch(()=>{});
    });
}
async function calEvents(){
  const events=expandCalendarEvents(await calEventsRaw());
  autoDokuElapsedCalendarsV168(events);
  return events;
}
async function calCreate(ev){
  let created;
  if(isOnline()){
    return planRecordOnline('calendar','POST',null,ev);
  }else{
    created=planRecordLocal('calendar','POST',null,ev);
  }
  await planRecordDocument('calendar',created,'created');
  return created;
}
async function calUpdate(id,patch){
  let updated=null;
  if(isOnline()){
    return planRecordOnline('calendar','PUT',id,patch);
  }else{
    updated=planRecordLocal('calendar','PUT',id,patch);
  }
  if(updated)await planRecordDocument('calendar',updated,'created');
  return updated;
}
async function calRemove(id){
  if(isOnline())return planRecordOnline('calendar','DELETE',id);
  return planRecordLocal('calendar','DELETE',id);
}
window.__gdpCalendarGet=async id=>(await calEventsRaw({strict:true})).find(item=>String(item&&item.id)===String(id))||null;
window.__gdpCalendarList=async sourceId=>(await calEventsRaw({strict:true})).filter(item=>
  String(item&&item.sourceModule||'')==='goalDecisionPlanning'&&String(item&&item.sourceId||'')===String(sourceId)
);
window.__gdpCalendarDelete=async id=>{await calRemove(id);return true};
async function calSync(){
  if(!isOnline())throw new Error('Synchronisierung ist nur im Online-Modus möglich.');
  const res=await fetch('/api/calendar/sync',{method:'POST',credentials:'same-origin'});
  const data=await res.json().catch(()=>({}));
  if(!res.ok)throw new Error(data.error||'Synchronisierung fehlgeschlagen.');
  return data.events||[];
}

/* ===== Anlagen an Termine (Nutzerwunsch) - im Online-Modus serverseitig (server/data/
   calendar-event-attachments/), im Lokal-Modus ohne Server direkt als Base64 auf dem lokalen
   Termin-Objekt selbst gespeichert (gleiches Zwei-Wege-Muster wie an mehreren anderen Stellen
   dieser App, z.B. der Mail-Editor-Anlagen-Zwischenspeicher). */
/* ===== v193: gleichzeitige, identische GET-Abrufe zusammenlegen =====
   Gemessen (Timeline-Aufzeichnung, 9,82 s): 97 Anfragen für 44 Adressen; 72 davon gehen an
   19 mehrfach geholte Adressen, 53 sind vermeidbar. Die langsamste Anfrage: 4875 ms, davon
   4304 ms »blocked« - reine Warteschlange, weil Safari über HTTP/1.1 nur sechs gleichzeitige
   Verbindungen zulässt. Server (wait 280-640 ms) und JavaScript (1931 ms gesamt, davon
   747 ms eine Speicherbereinigung) sind NICHT die Ursache.
   Bewusst ohne Response.clone(): das teilt einen Datenstrom und kann einen Zweig offen lassen.
   Stattdessen wird der Rumpf einmal gelesen und je Aufrufer eine frische Antwort gebaut.
   Kein Zwischenspeicher - nach der Antwort fällt der Eintrag weg.
   Notschalter: window.__fetchDedupOff = true */
(function(){
  'use strict';
  if(typeof window.fetch!=='function'||typeof window.Response!=='function'||window.__fetchBuendelAn)return;
  window.__fetchBuendelAn=true;
  var laufend=new Map(), basis=window.fetch.bind(window);
  window.__fetchBuendelStand=function(){return laufend.size;};
  var OHNE_RUMPF={101:1,204:1,205:1,304:1};
  function strom(init){
    try{
      var h=init&&init.headers; if(!h)return false;
      var a=typeof h.get==='function'?h.get('Accept'):(h.Accept||h.accept||'');
      return String(a||'').indexOf('event-stream')>=0;
    }catch(_e){return false;}
  }
  function nachbau(k){
    var rumpf=OHNE_RUMPF[k.status]?null:k.buf.slice(0);
    var res=new window.Response(rumpf,{status:k.status,statusText:k.statusText,headers:k.headers});
    try{Object.defineProperty(res,'url',{value:k.url});}catch(_e){}
    return res;
  }
  window.fetch=function(eingabe,init){
    try{
      if(window.__fetchDedupOff)return basis(eingabe,init);
      var url=(typeof eingabe==='string')?eingabe:(eingabe&&eingabe.url)||'';
      var verfahren=String((init&&init.method)||(eingabe&&eingabe.method)||'GET').toUpperCase();
      if(verfahren!=='GET'||!url||url.indexOf('/api/')<0)return basis(eingabe,init);
      if(url.indexOf('/api/ai-relay')>=0)return basis(eingabe,init);
      if(init&&(init.body||init.signal))return basis(eingabe,init);
      if(strom(init))return basis(eingabe,init);
      var offen=laufend.get(url);
      if(!offen){
        offen=basis(eingabe,init).then(function(r){
          return r.arrayBuffer().then(function(buf){
            return {buf:buf,status:r.status,statusText:r.statusText,headers:r.headers,url:r.url||url};
          });
        });
        laufend.set(url,offen);
        var weg=function(){laufend.delete(url);};
        offen.then(weg,weg);
      }
      return offen.then(nachbau);
    }catch(_e){return basis(eingabe,init);}
  };
})();
/* ===== v189: Anlagen einmal sammeln statt 165-mal einzeln fragen =====
   Gemessen im Browser: 110 Abrufe /api/calendar/events/…/attachments und 55 für Aufgaben je
   Seitenaufbau - zwei Drittel aller API-Anfragen und rund 87 % der aufsummierten Wartezeit.
   Sie stauen sich hinter Safaris sechs gleichzeitigen Verbindungen; der Wasserfall reichte
   bis über 8 s, und die Seitenleiste wartet darauf, dass Ruhe einkehrt.
   Die 110 Aufrufer warten jetzt auf DIESELBE Zusage - deshalb genügt eine einfache
   Zwischenablage ohne Sperre. Nur eine fehlende Sammelroute (404) verwendet den Einzelabruf. Andere Fehler
   bleiben sichtbar. Geteilt wird nur der laufende Abruf, kein dauerhaft alter Bestand. */
const attMapCache={calendar:null,todo:null};
function planAttachmentList(items){
  const ids=new Set();
  if(!Array.isArray(items)||items.some(a=>!a||typeof a!=='object'||Array.isArray(a)||typeof a.id!=='string'||!a.id.trim()||ids.has(a.id)||typeof a.filename!=='string'||!a.filename.trim()||(ids.add(a.id),false)))throw new Error('Der Anlagenbestand ist unvollständig oder beschädigt.');
  return items.map(a=>({...a}));
}
function planAttachmentLocal(kind,id){
  const key=kind==='calendar'?CAL_STORAGE_KEY:TODO_STORAGE_KEY,raw=localStorage.getItem(key);
  let items;try{items=raw===null?[]:JSON.parse(raw)}catch(_){throw new Error('Der lokale Bestand konnte nicht gelesen werden.')}
  if(!Array.isArray(items)||items.some(e=>!e||typeof e!=='object'||Array.isArray(e)))throw new Error('Der lokale Bestand ist beschädigt.');
  const matches=items.filter(e=>e.id===id);if(matches.length!==1)throw new Error('Termin oder Aufgabe fehlt oder ist nicht eindeutig.');
  const item=matches[0],attachments=planAttachmentList(item.attachments===undefined?[]:item.attachments);
  return {key,items,item,attachments};
}
function planAttachmentMode(mode){if(window.__appMode!==mode)throw new Error('Der Betriebsmodus hat sich geändert. Bitte den Anlagenbestand neu prüfen.')}
function attMapLaden(kind){
  if(kind!=='calendar'&&kind!=='todo')throw new Error('Unbekannter Anlagenbereich.');
  if(!attMapCache[kind]){
    const url=kind==='calendar'?'/api/calendar/events/attachments-map':'/api/todos/attachments-map';
    const pending=(async()=>{
      const res=await fetch(url,{credentials:'same-origin'});
      if(res.status===404)return null; // Kompatibilität mit Servern ohne Sammelroute.
      if(!res.ok)throw new Error('Anlagen konnten nicht geladen werden.');
      const data=await res.json(),map=data?.map;
      if(!map||typeof map!=='object'||Array.isArray(map))throw new Error('Ungültiger Anlagenbestand vom Server.');
      Object.values(map).forEach(planAttachmentList);return map;
    })();
    attMapCache[kind]=pending;
    const clear=()=>{if(attMapCache[kind]===pending)attMapCache[kind]=null};pending.then(clear,clear);
  }
  return attMapCache[kind];
}
async function planAttachmentsRead(kind,id){
  const mode=window.__appMode;
  if(!isOnline())return planAttachmentLocal(kind,id).attachments;
  const map=await attMapLaden(kind);planAttachmentMode(mode);
  if(map&&Object.prototype.hasOwnProperty.call(map,id))return planAttachmentList(map[id]);
  const root=kind==='calendar'?'/api/calendar/events':'/api/todos';
  const res=await fetch(`${root}/${encodeURIComponent(id)}/attachments`,{credentials:'same-origin'});
  if(!res.ok)throw new Error('Anlagen konnten nicht geladen werden.');
  const data=await res.json();planAttachmentMode(mode);return planAttachmentList(data?.attachments);
}
/* Nach jeder Änderung an den Anlagen verwerfen - sonst zeigt die Karte den alten Stand. */
window.__attMapLaden=attMapLaden;   /* v190: auch andere Blöcke brauchen ihn */
window.__attMapVergessen=function(kind){
  if(kind==='calendar'||kind==='todo')attMapCache[kind]=null;
  else {attMapCache.calendar=null;attMapCache.todo=null;}
};
const planAttachmentUploads=new WeakMap(),planAttachmentDeletes=new Map();
function planAttachmentWrite(kind,id,file,attId,work){
  const mode=window.__appMode,key=JSON.stringify([mode,kind,id,attId||'']);
  if(typeof id!=='string'||!id.trim()||file&&typeof file!=='object'||!file&&(typeof attId!=='string'||!attId.trim()))return Promise.reject(new Error('Die Anlagenzuordnung ist ungültig.'));
  let records=planAttachmentDeletes;
  if(file){records=planAttachmentUploads.get(file);if(!records){records=new Map();planAttachmentUploads.set(file,records)}}
  const old=records.get(key);if(old)return old.error?Promise.reject(old.error):old.promise;
  const record={};let started=false;records.set(key,record);
  record.promise=(async()=>{
    try{return await work(mode,()=>{planAttachmentMode(mode);started=true})}
    catch(error){
      if(started){const failure=new Error('Anlagenänderung nicht bestätigt. Bitte neu laden und vor einer Wiederholung den Bestand abgleichen. '+(error.message||String(error)));failure.unconfirmed=true;record.error=failure;throw failure}
      throw error;
    }finally{if(started)window.__attMapVergessen(kind);if(!record.error)records.delete(key)}
  })();
  return record.promise;
}
async function planAttachmentAdd(kind,id,file){
  if(!file||typeof file.name!=='string'||!file.name.trim()||typeof file.arrayBuffer!=='function')throw new Error('Keine lesbare Datei ausgewählt.');
  return planAttachmentWrite(kind,id,file,'',async(mode,start)=>{
    const bytes=new Uint8Array(await file.arrayBuffer());planAttachmentMode(mode);
    if(mode==='online'){
      start();const res=await fetch(attachmentApiUrl(kind,id),{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({filename:file.name,mimeType:file.type||'application/octet-stream',dataBase64:bytesToBase64(bytes)})});
      if(!res.ok)throw new Error('Anlage konnte nicht hochgeladen werden.');
      const data=await res.json(),att=planAttachmentList([data?.attachment])[0];
      if(!Number.isSafeInteger(att.size)||att.size!==bytes.length)throw new Error('Die bestätigte Dateigröße passt nicht zur ausgewählten Datei.');
      return att;
    }
    const target=planAttachmentLocal(kind,id),att={id:uid(),filename:file.name,mimeType:file.type||'application/octet-stream',size:bytes.length,dataBase64:bytesToBase64(bytes)};
    target.item.attachments=[...target.attachments,att];saveLocal(target.key,target.items,true);return att;
  });
}
async function planAttachmentRemove(kind,id,attId){
  return planAttachmentWrite(kind,id,null,attId,async(mode,start)=>{
    if(mode==='online'){
      start();const res=await fetch(attachmentApiUrl(kind,id,attId),{method:'DELETE',credentials:'same-origin'});
      if(!res.ok)throw new Error('Anlage konnte nicht entfernt werden.');
      if((await res.json())?.ok!==true)throw new Error('Ungültige Löschbestätigung.');return;
    }
    const target=planAttachmentLocal(kind,id);
    if(!target.attachments.some(a=>a.id===attId))throw new Error('Die Anlage ist nicht mehr vorhanden.');
    target.item.attachments=target.attachments.filter(a=>a.id!==attId);saveLocal(target.key,target.items,true);
  });
}
async function planAttachmentAction(kind,id,action,value,ui){
  if(ui.busy)return;
  if(action==='remove'&&!confirm('Diese Anlage wirklich entfernen?'))return;
  const file=action==='add'?value.files?.[0]:null;if(action==='add'&&!file)return;
  const root=ui.current(),mode=window.__appMode,same=()=>ui.current()===root&&window.__appMode===mode;
  let confirmed=false;ui.setBusy(true);
  try{
    if(file)await planAttachmentAdd(kind,id,file);else await planAttachmentRemove(kind,id,value);
    confirmed=true;
    if(same()){if(file){const pending=ui.pending();for(let i=pending.length-1;i>=0;i--)if(pending[i]===file)pending.splice(i,1)}await ui.refresh(id)}else toast(file?'Anlage gespeichert.':'Anlage entfernt.');
  }catch(error){
    const result=confirmed?(file?'Anlage gespeichert; ':'Anlage entfernt; ')+'die Anzeige konnte nicht aktualisiert werden.':error.message||'Anlagenänderung fehlgeschlagen.';
    if(!same()){toast(result);return}
    if(file&&!confirmed&&!error.unconfirmed){const pending=ui.pending();if(!pending.includes(file))pending.push(file)}
    if(!confirmed)try{await ui.refresh(id)}catch(_){} // Der ursprüngliche Speicherfehler bleibt sichtbar.
    if(same())ui.error(result+(file&&!confirmed&&!error.unconfirmed?' Die Datei bleibt für einen erneuten Upload ausgewählt.':''));
  }finally{if(same())ui.setBusy(false)}
}
async function calAttachments(eventId){return planAttachmentsRead('calendar',eventId)}
async function calAddAttachment(eventId,file){return planAttachmentAdd('calendar',eventId,file)}
async function calRemoveAttachment(eventId,attId){return planAttachmentRemove('calendar',eventId,attId)}
// "kind" ist 'calendar' oder 'todo' - waehlt zwischen den beiden strukturell identischen
// Anlagen-REST-Pfaden (/api/calendar/events/:id/attachments bzw. /api/todos/:id/attachments).
function attachmentApiUrl(kind,parentId,attId){
  const base=kind==='calendar'?`/api/calendar/events/${encodeURIComponent(parentId)}/attachments`:`/api/todos/${encodeURIComponent(parentId)}/attachments`;
  return attId?`${base}/${encodeURIComponent(attId)}`:base;
}
function attachmentDownloadHref(att,kind,parentId){
  if(isOnline())return attachmentApiUrl(kind,parentId,att.id);
  return `data:${att.mimeType||'application/octet-stream'};base64,${att.dataBase64}`;
}
// readOnly=true (Ansichtsmodus eines Kalendereintrags) zeigt nur die Downloadliste ohne
// Hinzufuegen/Entfernen-Steuerung - Anlagen-Verwaltung bleibt dem Bearbeiten-Modus vorbehalten.
// Nutzerfeedback: der Anlagenbereich wirkte "lieblos" (reine lose Zeilen ohne Rahmen/Optik) -
// gemeinsame .attach-*-Klassen (siehe pendingAttachmentsHTML fuer den Neuanlage-Zwilling) geben ihm
// einen echten Karten-Rahmen, Dateisymbol, dezente Trennlinien und einen gestrichelten Upload-Button
// statt eines einfachen Text-Links.
async function attachmentsSectionHTML(kind,parentId,readOnly){
  const items=kind==='calendar'?await calAttachments(parentId):await todoAttachments(parentId);
  /* PLAN-AUFGABEN-SYNC Etappe 5 („verknüpfen statt spiegeln"): Anlagen wandern nur auf
     Knopfdruck zur verknüpften Vikunja-/OpenProject-Aufgabe. Ob die Aufgabe verknüpft ist,
     entscheidet der Server - ohne Verknüpfung kommt eine klare Meldung statt eines toten Knopfs. */
  const sendBtn=(a)=>kind==='todo'&&!readOnly&&isOnline()
    ?`<button type="button" class="attach-remove" style="color:#1c4f74" title="Diese Anlage zur verknüpften Vikunja-/OpenProject-Aufgabe übertragen" onclick="window.__attachmentSendRemote('${escAttr(parentId)}','${escAttr(a.id)}')">↗</button>`
    :'';
  const rows=items.map(a=>`<div class="attach-row"><span class="attach-icon">📎</span><a href="${attachmentDownloadHref(a,kind,parentId)}" target="_blank" rel="noopener" download="${escAttr(a.filename)}" class="attach-name">${esc(a.filename)}</a><span class="attach-size">${a.size?Math.ceil(a.size/1024)+' KB':''}</span>${sendBtn(a)}${readOnly?'':`<button type="button" class="attach-remove" title="Entfernen" aria-label="Entfernen" onclick="window.__attachmentRemove('${kind}','${escAttr(parentId)}','${escAttr(a.id)}')">×</button>`}</div>`).join('');
  const uploadHTML=readOnly?'':`<label class="attach-upload-btn">+ Datei hinzufügen<input type="file" style="display:none" onchange="window.__attachmentAdd('${kind}','${escAttr(parentId)}',this)"></label><button type="button" class="attach-upload-btn" title="Datei aus dem Datei-Explorer der Software übernehmen" onclick="window.__dokDateiNeben(this,'Als Anlage übernehmen')">Aus Datei-Explorer</button>`;
  return `${rows?`<div class="attach-box">${rows}</div>`:'<div class="attach-empty">Keine Anlagen.</div>'}${uploadHTML}`;
}
window.__attachmentAdd=async function(kind,parentId,input){
  if(kind==='todo'&&todoWorkActive()&&todoMobile.form)return todoWorkAttachment('add',parentId,input);
  if(calDesktopActive()&&calDesktop.form?.isConnected&&(kind==='calendar'||kind==='todo'&&calDesktop.todoId))return calDesktopAttachment('add',parentId,input);
  if(kind==='calendar'&&calMobileActive()&&calMobile.form?.isConnected)return calMobileAttachment('add',parentId,input);
  const file=input.files&&input.files[0];
  if(!file)return;
  const pilot=kind==='todo'&&(todoWorkActive()||todoMobileActive())&&!!todoMobile.form;
  if(pilot&&todoMobile.busy){toast('Bitte den Speichervorgang abwarten.');return}
  if(pilot)todoMobile.attachmentBusy=(todoMobile.attachmentBusy||0)+1;
  try{
    if(kind==='calendar')await calAddAttachment(parentId,file);else await todoAddAttachment(parentId,file);
    window.__attMapVergessen(kind);             /* v189: Sammelstand ist veraltet */
    if(kind==='calendar')await window.__calendarShowEditForm(parentId);else if(!(todoWorkActive()||todoMobileActive())||!await todoMobileRefreshAttachments(parentId))await window.__todoShowEditForm(parentId);
  }catch(err){toast(err.message||'Anlage konnte nicht hochgeladen werden.')}
  finally{if(pilot)todoMobile.attachmentBusy=Math.max(0,(todoMobile.attachmentBusy||1)-1)}
};
window.__attachmentRemove=async function(kind,parentId,attId){
  if(kind==='todo'&&todoWorkActive()&&todoMobile.form)return todoWorkAttachment('remove',parentId,attId);
  if(calDesktopActive()&&calDesktop.form?.isConnected&&(kind==='calendar'||kind==='todo'&&calDesktop.todoId))return calDesktopAttachment('remove',parentId,attId);
  if(kind==='calendar'&&calMobileActive()&&calMobile.form?.isConnected)return calMobileAttachment('remove',parentId,attId);
  if(!confirm('Diese Anlage wirklich entfernen?'))return;
  try{if(kind==='calendar')await calRemoveAttachment(parentId,attId);else await todoRemoveAttachment(parentId,attId)}catch(err){toast(err.message||'Anlage konnte nicht entfernt werden.');return}
  window.__attMapVergessen(kind);               /* v189: Sammelstand ist veraltet */
  if(kind==='calendar')await window.__calendarShowEditForm(parentId);else if(!(todoWorkActive()||todoMobileActive())||!await todoMobileRefreshAttachments(parentId))await window.__todoShowEditForm(parentId);
};
/* Anlage zur verknüpften Vikunja-/OpenProject-Aufgabe übertragen (PLAN-AUFGABEN-SYNC Etappe 5). */
window.__attachmentSendRemote=async function(todoId,attId){
  toast('Anlage wird übertragen …');
  try{
    const res=await fetch(`/api/todos/${encodeURIComponent(todoId)}/attachments/${encodeURIComponent(attId)}/send-remote`,{method:'POST',credentials:'same-origin'});
    const d=await res.json().catch(()=>({}));
    if(!res.ok){toast(d.error||'Übertragung fehlgeschlagen.');return}
    toast('Anlage zur verknüpften Aufgabe übertragen.');
  }catch(_e){toast('Server nicht erreichbar.');}
};

function todoItemType(todo){
  const explicit=String(todo&&todo.itemType||'').trim().toLowerCase();
  if(explicit==='task'||explicit==='followup'||explicit==='deadline')return explicit;
  const sourceType=String(todo&&todo.sourceType||'').trim().toLowerCase();
  const linkedKind=String(todo&&todo.linkedActionKind||'').trim().toLowerCase();
  const legacyKind=String(todo&&todo.followupKind||'').trim().toLowerCase();
  const title=String(todo&&todo.title||'');
  const text=[title,todo&&todo.description,todo&&todo.source,todo&&todo.sourceModule].filter(Boolean).join(' ');
  if(linkedKind==='followup'||legacyKind==='followup'||sourceType==='followup'||/^\s*wiedervorlage\s*:/i.test(title)||/\bwiedervorlage\b/i.test(text))return 'followup';
  if(linkedKind==='deadline'||legacyKind==='deadline'||sourceType==='deadline'||/^\s*frist\s*:/i.test(title))return 'deadline';
  return 'task';
}
function normalizeTodoRecord(todo){
  if(!todo||typeof todo!=='object')return todo;
  const itemType=todoItemType(todo),canonicalKind=itemType==='followup'?'followup':itemType==='deadline'?'deadline':'';
  return {
    ...todo,
    itemType,
    ...(canonicalKind?{
      followupKind:canonicalKind,
      linkedActionKind:canonicalKind
    }:{})
  };
}
async function todoItems({strict=false}={}){
  if(isOnline()){
    const mode=window.__appMode;
    try{const res=await fetch('/api/todos',{credentials:'same-origin'});if(!res.ok)throw new Error('Aufgaben konnten nicht geladen werden.');const d=await res.json();const items=planRecordList(d.todos).map(normalizeTodoRecord);planRecordMode(mode);promptTodosCache=items;return items}catch(error){if(strict)throw error;return []}
  }
  return loadLocal(TODO_STORAGE_KEY,strict).map(normalizeTodoRecord);
}
function autoDokuTodoV168(todo,action,sourceId){
  if(!todo||(!todo.caseId&&!todo.caseLabel)||typeof window.createAutoDokuEntry!=='function')return Promise.resolve(null);
  return window.createAutoDokuEntry({
    sourceModule:'task',sourceId:String(sourceId||todo.id||''),action,
    payload:{caseId:todo.caseId||'',caseLabel:todo.caseLabel||'',date:String(todo.dueAt||'').slice(0,10),
      title:todo.title||'',description:todo.description||'',note:todo.note||'',dueDate:todo.dueAt||'',contactLink:(()=>{try{return JSON.parse(todo.sourceRef||'{}').contactLink||null}catch(_){return null}})()}
  });
}
async function todoCreate(t){
  t=normalizeTodoRecord(t||{});
  let created;
  if(isOnline()){
    return planRecordOnline('todo','POST',null,t);
  }else{
    created=planRecordLocal('todo','POST',null,t);
  }
  await planRecordDocument('todo',created,'created');
  return created;
}
async function todoUpdate(id,patch){
  let updated=null;
  if(isOnline()){
    return planRecordOnline('todo','PUT',id,patch);
  }else{
    updated=planRecordLocal('todo','PUT',id,patch);
  }
  if(updated){
    await planRecordDocument('todo',updated,'created');
    if(patch&&patch.done===true)await planRecordDocument('todo',updated,'completed');
  }
  return updated;
}
async function todoRemove(id){
  if(isOnline())return planRecordOnline('todo','DELETE',id);
  return planRecordLocal('todo','DELETE',id);
}
window.__gdpTodoGet=async id=>(await todoItems({strict:true})).find(item=>String(item&&item.id)===String(id))||null;
window.__gdpTodoList=async sourceId=>(await todoItems({strict:true})).filter(item=>
  String(item&&item.sourceModule||'')==='goalDecisionPlanning'&&String(item&&item.sourceId||'')===String(sourceId)
);
window.__gdpTodoDelete=async id=>{await todoRemove(id);return true};
async function todoSync(){
  if(!isOnline())throw new Error('Synchronisierung ist nur im Online-Modus möglich.');
  const res=await fetch('/api/todos/sync',{method:'POST',credentials:'same-origin'});
  const data=await res.json().catch(()=>({}));
  if(!res.ok)throw new Error(data.error||'Synchronisierung fehlgeschlagen.');
  return data.todos||[];
}

/* ===== Anlagen an Aufgaben (Nutzerwunsch) - gleiches Muster wie Termin-Anlagen oben. ===== */
async function todoAttachments(todoId){return planAttachmentsRead('todo',todoId)}
async function todoAddAttachment(todoId,file){return planAttachmentAdd('todo',todoId,file)}
async function todoRemoveAttachment(todoId,attId){return planAttachmentRemove('todo',todoId,attId)}
/* ===== Fallliste + "clevere" Namens-Zuordnung ===== */
let knownCaseRecordsCache=[];
function knownCaseDisplay(c){
  const label=String(c&&c.label||'');const raw=String(c&&c.birthDate||'');
  const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);return label+(m?' (geb. '+m[3]+'.'+m[2]+'.'+m[1]+')':'');
}
function selectedCaseId(selectId){
  const el=document.getElementById(selectId);const opt=el&&el.selectedOptions&&el.selectedOptions[0];
  return String(opt&&opt.dataset&&opt.dataset.caseId||'');
}
async function knownCaseLabels(){
  if(isOnline()){
    try{const res=await fetch('/api/cases',{credentials:'same-origin'});if(!res.ok){knownCaseRecordsCache=[];return []}const d=await res.json();knownCaseRecordsCache=(d.cases||[]).filter(c=>!c.archived).map(c=>({id:String(c.id||''),label:String(c.label||''),birthDate:String(c.birthDate||'')})).filter(c=>c.label);return knownCaseRecordsCache.map(c=>c.label)}catch(_e){knownCaseRecordsCache=[];return []}
  }
  knownCaseRecordsCache=(window.caseRegistry||[]).map((e,index)=>{const cd=e&&e.state&&e.state.caseData||{};return {id:String(e&&((e.id||e.caseId||e.key))||('local-'+index)),label:String(e&&e.label||''),birthDate:String(cd.person&&cd.person.birthDate||'')}}).filter(c=>c.label);
  return knownCaseRecordsCache.map(c=>c.label);
}
function caseNameFromLabel(label){return String(label||'').replace(/\s*\([^)]*\)\s*$/,'').trim()}
// Nutzerfeedback (mehrfach wiederholt): "Zuordnung/Filterung von Aufgaben nach Fall klappt nicht" -
// Root Cause war NICHT itemMatchesCase()/das Fall-Filter-Dropdown der vollen Aufgabenliste selbst
// (beides per direktem Test bestaetigt korrekt), sondern dass das Aufgaben-MINI-WIDGET in der
// Seitenleiste (renderTodoMini) ueberhaupt keine Fall-Filterung anwendet - es zeigt IMMER
// ausnahmslos alle Aufgaben aller Faelle, unabhaengig davon, welcher Fall gerade geoeffnet ist. Da
// das Mini-Widget die einzige Stelle ist, die waehrend der eigentlichen Fallarbeit sichtbar ist
// (die volle Liste mit Dropdown ist ein separater Dialog), wirkte die Zuordnung fuer den Nutzer
// dadurch komplett wirkungslos. Liefert die Bezeichnung des GERADE GEOEFFNETEN Online-Falls, oder
// null, wenn keiner offen ist (Startseite/Lokal-Modus) - das Mini-Widget zeigt dann bewusst weiterhin
// ungefiltert alle Aufgaben (fallübergreifende Gesamtuebersicht, siehe Abschnitt AB). WICHTIG: dieser
// Skriptblock (calendar-todo-script-v1) ist eine eigene IIFE, getrennt vom Hauptskript, das "state"
// deklariert - ein bare "state"-Zugriff hier waere ein ReferenceError bzw. (schlimmer) ein STILLER
// Fehlschlag ueber optional chaining. Nur `window.__activeServerCaseId` (von
// online-case-sync-script-v1 bewusst global gesetzt) ist von hier aus sicher erreichbar.
function caseRefRecords(extra){
  const out=[],seen=new Set();
  const add=(id,label,birthDate)=>{
    id=String(id||'').trim();label=String(label||'').trim();
    if(!id&&!label)return;
    const key=id?('id:'+id):('label:'+label);
    if(seen.has(key))return;seen.add(key);
    out.push({id,label,birthDate:String(birthDate||'')});
  };
  (Array.isArray(extra)?extra:[]).forEach(c=>add(c&&c.id,c&&c.label,c&&c.birthDate));
  (knownCaseRecordsCache||[]).forEach(c=>add(c&&c.id,c&&c.label,c&&c.birthDate));
  try{
    const cache=window.__onlineCaseCache;
    if(cache&&cache.forEach)cache.forEach((c,id)=>{
      const d=c&&c.data||{},cd=(d.stammdaten&&(d.stammdaten.person||d.stammdaten.care))?d.stammdaten:(d.caseData||d.stammdaten||d||{});
      add(id,c&&c.label,(c&&c.birthDate)||(cd.person&&cd.person.birthDate));
    });
  }catch(_e){}
  try{
    (window.caseRegistry||[]).forEach((e,index)=>{
      const cd=e&&e.state&&e.state.caseData||{};
      add(e&&((e.id||e.caseId||e.key))||('local-'+index),e&&(e.label||e.name),cd.person&&cd.person.birthDate);
    });
  }catch(_e){}
  return out;
}
function caseRefMatchCore(item,caseId,caseLabel,records,titleMatcher){
  const list=Array.isArray(records)?records:[];
  let targetId=String(caseId||'').trim();
  let targetLabel=String(caseLabel||'').trim();
  if(!targetId&&targetLabel){
    const hits=list.filter(c=>c&&String(c.label||'')===targetLabel&&String(c.id||''));
    if(hits.length!==1)return false;
    targetId=String(hits[0].id);
  }
  if(!targetId)return false;
  const targetRecord=list.find(c=>c&&String(c.id||'')===targetId);
  if(targetRecord&&targetRecord.label)targetLabel=String(targetRecord.label);
  const itemId=String(item&&((item.caseId||item.case_id))||'').trim();
  if(itemId)return itemId===targetId;
  if(!targetLabel)return false;
  const sameLabel=list.filter(c=>c&&String(c.label||'')===targetLabel&&String(c.id||''));
  if(sameLabel.length!==1||String(sameLabel[0].id)!==targetId)return false;
  const itemLabel=String(item&&((item.caseLabel||item.case_label))||'').trim();
  if(itemLabel)return itemLabel===targetLabel;
  return typeof titleMatcher==='function'&&titleMatcher(item&&item.title,targetLabel);
}
window.__caseRefMatchCore=caseRefMatchCore;
window.__caseRefRecords=caseRefRecords;
async function activeCaseRef(){
  /* Vorführung: der offene Fall kommt aus der RAM-Registry - ohne das fehlten alle
     Fallbezüge der Seitenleisten-Module (Umschalter, Fallnamen, Filter). */
  if(window.__demoModus){
    const dId=window.__offenerFallId?window.__offenerFallId():'';
    return dId?{caseId:dId,caseLabel:window.__offenerFallLabel?window.__offenerFallLabel():''}:null;
  }
  if(!isOnline())return null;
  const id=String(window.__activeServerCaseId||'');
  if(!id)return null;
  try{
    const res=await fetch('/api/cases',{credentials:'same-origin'});
    if(res.ok){
      const d=await res.json();
      knownCaseRecordsCache=(d.cases||[]).filter(c=>!c.archived).map(c=>({id:String(c.id||''),label:String(c.label||''),birthDate:String(c.birthDate||'')})).filter(c=>c.label);
    }
  }catch(_e){}
  const c=caseRefRecords().find(x=>x.id===id);
  return {caseId:id,caseLabel:c?c.label:''};
}
// Explizite IDs sind autoritativ. Nur Altbestand ohne ID darf über ein im gesamten Fallbestand
// genau einmal vorkommendes Label (oder dessen Namensnennung im Titel) zugeordnet werden.
function titleMatchesCaseName(title,caseLabel){
  const norm=s=>String(s||'').toLowerCase().replace(/\(.*?\)/g,'').replace(/[^a-zäöüß0-9 ]/gi,' ').replace(/\s+/g,' ').trim();
  const name=norm(caseNameFromLabel(caseLabel));
  const t=norm(title);
  if(!name||!t)return false;
  if(t.includes(name))return true;
  const toks=name.split(' ').filter(x=>x.length>=3);
  if(!toks.length)return false;
  return toks.every(tok=>t.includes(tok));
}
window.__titleMatchesCaseName=titleMatchesCaseName;
window.__caseRefMatches=function(item,caseId,caseLabel,records){
  return caseRefMatchCore(item,caseId,caseLabel,caseRefRecords(records),titleMatchesCaseName);
};
function itemMatchesCase(item,caseRef){
  if(!caseRef||caseRef==='__all__')return true;
  const records=caseRefRecords();
  if(typeof caseRef==='object')return caseRefMatchCore(item,caseRef.caseId,caseRef.caseLabel,records,titleMatchesCaseName);
  const token=String(caseRef);
  const byId=records.find(c=>c.id===token);
  return caseRefMatchCore(item,byId?byId.id:'',byId?byId.label:token,records,titleMatchesCaseName);
}
function itemCaseLabel(item){
  const direct=String(item&&((item.caseLabel||item.case_label))||'').trim();
  if(direct)return direct;
  const id=String(item&&((item.caseId||item.case_id))||'').trim();
  if(!id)return '';
  const rec=caseRefRecords().find(c=>String(c&&c.id||'')===id);
  return rec?String(rec.label||'').trim():'';
}
function shouldShowCaseContext(filter){return !filter||filter==='__all__'||filter==='all'}
function itemTitleWithCase(item,title,showCase){
  const label=showCase?itemCaseLabel(item):'';
  return label?label+' · '+String(title||''):String(title||'');
}
function caseContextChipHTML(item){
  const label=itemCaseLabel(item);
  return label?'<span class="case-ref-chip" title="Fall: '+escAttr(label)+'">'+esc(label)+'</span>':'';
}
function caseContextLineHTML(item){
  const label=itemCaseLabel(item);
  /* v196: Beschriftung „Fall" entfernt (Nutzerwunsch) - der Fallname steht ohnehin da,
     und die Regel .case-ref-line span{text-transform:uppercase} machte daraus ein lautes
     „FALL". Die Zeile bleibt samt Tooltip, nur das Wort ist weg. */
  return label?'<div class="case-ref-line"><strong title="'+escAttr(label)+'">'+esc(label)+'</strong></div>':'';
}
function caseMiniLineHTML(item){
  const label=itemCaseLabel(item);
  return label?'<span class="calmini-case" title="Fall: '+escAttr(label)+'">'+esc(label)+'</span>':'';
}

/* ===== KI-Kontext (Nutzerwunsch): fallbezogene Termine + offene Aufgaben SYNCHRON fuer die
   Prompt-Builder des Hauptskripts bereitstellen (caseChatSystemPrompt/createPrompt sind synchron).
   Online wird der letzte Lade-Stand genutzt (die Mini-Widgets laden ohnehin jede Minute frisch,
   siehe scheduleMiniRender) und bei jedem Aufruf im Hintergrund nachgeladen - der NAECHSTE Aufruf
   ist damit garantiert aktuell. Lokal wird direkt (synchron) aus localStorage gelesen. =====*/
let promptEventsCache=null,promptTodosCache=null;
function promptCtxMatches(item,hints){
  const norm=s=>String(s||'').toLowerCase().replace(/\(.*?\)/g,'').replace(/[^a-zäöüß0-9 ]/gi,' ').replace(/\s+/g,' ').trim();
  const label=norm(item.caseLabel),title=norm(item.title);
  return (hints||[]).some(h=>{
    const n=norm(h);if(!n)return false;
    if(label&&(label===n||label.includes(n)||n.includes(label)))return true;
    // Namens-Token (>=3 Zeichen) muessen alle im Fall-Label ODER alle im Titel vorkommen -
    // "Vorname Nachname" trifft so auch "Nachname, Vorname (Az)"-Labels und Titel-Nennungen.
    const toks=n.split(' ').filter(t=>t.length>=3);
    if(!toks.length)return false;
    return (label&&toks.every(t=>label.includes(t)))||toks.every(t=>title.includes(t));
  });
}
window.__calEventsAll=calEvents;
window.__todoItemsAll=todoItems;
window.__followupNextOccurrence=nextTodoOccurrence;
window.__todoSetDone=todoSetDone;
window.__todoItemType=todoItemType;
window.__calRemoveItem=calRemove; /* Fallabschluss nimmt einen vorgemerkten Aufbewahrungs-Termin zurueck, wenn Jahre/Haekchen nachtraeglich geaendert werden. */
window.__calCreateItem=calCreate; /* Fallübersicht-Schnellaktion „Termin" speichert direkt - analog __todoCreateItem. calCreate deckt online (POST /api/calendar/events) UND lokal (CAL_STORAGE_KEY) ab, inkl. autoDokuCalendarV168. */
window.__todoCreateItem=todoCreate;
window.__todoUpdateItem=todoUpdate;
window.__todoRemoveItem=todoRemove;
window.__followupItemsAll=async function(){
  return (await todoItems()).filter(todo=>todoItemType(todo)==='followup');
}; /* Dashboard und Fallübersicht lesen dieselbe kanonische Wiedervorlagen-Liste. */
window.__calendarTodoPromptContext=function(hints){
  let events,todos;
  if(isOnline()){
    events=promptEventsCache||[];todos=promptTodosCache||[];
    calEventsRaw().catch(()=>{});todoItems().catch(()=>{}); // Hintergrund-Refresh fuer den naechsten Aufruf
  }else{
    events=loadLocal(CAL_STORAGE_KEY);todos=loadLocal(TODO_STORAGE_KEY);
  }
  const now=Date.now(),past=now-90*86400000,future=now+365*86400000;
  const termine=(events||[]).filter(e=>promptCtxMatches(e,hints)).filter(e=>{
    const t=new Date(e.startAt).getTime();
    // Serien bleiben auch mit aelterem Startdatum relevant (laufen ja weiter), Einzeltermine nur ±Fenster.
    return Number.isFinite(t)&&t<=future&&(e.recurrenceRule?true:t>=past);
  }).sort((a,b)=>String(a.startAt).localeCompare(String(b.startAt))).slice(0,40).map(e=>({
    titel:e.title,beginn:e.startAt,ende:e.endAt||'',ganztaegig:!!e.allDay,ort:e.location||'',
    wiederholung:(typeof recurrenceLabel==='function'?recurrenceLabel(e.recurrenceRule):'')||'',
    notiz:String(e.description||'').slice(0,300)
  }));
  const offeneAufgaben=(todos||[]).filter(t=>!t.done).filter(t=>promptCtxMatches(t,hints))
    .sort((a,b)=>String(a.dueAt||'9999').localeCompare(String(b.dueAt||'9999'))).slice(0,40).map(t=>({
    titel:t.title,faellig:t.dueAt||'',beginn:t.startAt||'',prioritaet:t.priority||'normal',
    wiederholung:(typeof recurrenceLabel==='function'?recurrenceLabel(t.recurrenceRule):'')||'',
    notiz:String(t.description||'').slice(0,300)
  }));
  return {termine,offeneAufgaben};
};
/* ===== ALLE Termine/Aufgaben ALLER Faelle - fuer das Buero-Gesamtbild des Posteingangs (Nutzerwunsch:
   „um Aenderungen einzuschaetzen, benoetigt die KI alle Daten aller Faelle und alle Kalender").
   Bewusst ASYNC und ueber calEventsRaw()/todoItems(): das ist derselbe Zwei-Wege-Lesepfad (online
   /api/..., lokal localStorage), den auch die Kalenderansicht nutzt - der Posteingang bekommt damit
   garantiert denselben Stand. __calendarTodoPromptContext taugt hier NICHT: es ist synchron (liest
   online einen evtl. veralteten Cache) und filtert auf EINEN Fall; der Posteingang braucht ungefiltert
   alle. Und es ist der Grund, diesen Lesepfad endlich zu exportieren, statt ihn - wie das
   Fahrtkosten-Modul (mileageLoadCalendarEvents, s. dortigen Kommentar) - ein drittes Mal abzuschreiben.
   OHNE Serien-Expansion: eine expandierte Serie waere im Prompt hunderte Zeilen; der Basistermin plus
   Wiederholungs-Text sagt der KI dasselbe. */
window.__calTodoAllForInbox=async function(){
  try{
    const [events,todos]=await Promise.all([calEventsRaw(),todoItems()]);
    const lbl=r=>{try{return (typeof recurrenceLabel==='function'?recurrenceLabel(r):'')||''}catch(_e){return ''}};
    return {
      events:(events||[]).map(e=>({title:e.title||'',startAt:e.startAt||'',endAt:e.endAt||'',allDay:!!e.allDay,location:e.location||'',caseLabel:e.caseLabel||'',recurrence:lbl(e.recurrenceRule),note:String(e.description||'').slice(0,200)})),
      todos:(todos||[]).map(t=>({title:t.title||'',dueAt:t.dueAt||'',done:!!t.done,priority:t.priority||'normal',caseLabel:t.caseLabel||'',recurrence:lbl(t.recurrenceRule),note:String(t.description||'').slice(0,200)}))
    };
  }catch(_e){return {events:[],todos:[]}}
};

/* ===== Datum/Zeit-Hilfsfunktionen (Anzeige - reine Browser-Lokalzeit, kein Server-Rundlauf hier,
   daher unproblematisch bzgl. Zeitzonen, siehe caldav.js-Kommentar zum gegenteiligen Server-Fall) ===== */
function fmtDateDE(iso){try{return new Date(iso).toLocaleDateString('de-DE')}catch(_e){return ''}}
function fmtTimeDE(iso){try{return new Date(iso).toLocaleTimeString('de-DE',{hour:'2-digit',minute:'2-digit'})}catch(_e){return ''}}
function isSameLocalDay(iso,ref){
  try{const d=new Date(iso);return d.getFullYear()===ref.getFullYear()&&d.getMonth()===ref.getMonth()&&d.getDate()===ref.getDate()}catch(_e){return false}
}
function localDateKey(d){return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`}
function toLocalInputDate(iso){try{const d=new Date(iso);return localDateKey(d)}catch(_e){return ''}}
function toLocalInputTime(iso){try{const d=new Date(iso);return `${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`}catch(_e){return ''}}
function composeLocalIso(dateStr,timeStr){
  if(!dateStr)return '';
  return `${dateStr}T${timeStr||'00:00'}:00`;
}
// Nutzerfeedback: die Standard-Unterstreichung eines <a>-Elements zog sich bisher ueber Icon UND
// Text (samt dem Leerzeichen dazwischen) - optisch verwirrend bei einem Emoji. Icon und Text jetzt
// als eigene <span>s, Unterstreichung nur noch auf dem Text-Span, Icon bewusst ohne.
function mapsLinkHTML(location){
  if(!location)return '';
  // Ziel-Website ist einstellbar (Karten-Einstellungen → „Karten-/Navigationsseite für Ort-Links",
  // window.__mapLinkUrl/__mapLinkProvider). Fallback = bisheriges Verhalten (Google Maps).
  const href=(typeof window.__mapLinkUrl==='function')?window.__mapLinkUrl(location):`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location)}`;
  const prov=(window.__mapLinkProvider&&window.__mapLinkProvider.label)?window.__mapLinkProvider.label():'Karten';
  return ` <a href="${escAttr(href)}" target="_blank" rel="noopener" class="todomini-due cal-icon-link" onclick="event.stopPropagation()" title="In ${escAttr(prov)} öffnen"><span class="cal-icon-link-icon"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg></span><span class="cal-icon-link-text">${esc(location)}</span></a>`;
}
// Nutzerwunsch: Online-Besprechungen (Video-Call-Link) sollen sich an einem Termin hinterlegen
// lassen, damit dieser direkt anklickbar erscheint - analog zum Karten-Link fuer den Ort.
function onlineLinkHTML(url){
  if(!url)return '';
  return ` <a href="${escAttr(url)}" target="_blank" rel="noopener" class="todomini-due cal-icon-link" onclick="event.stopPropagation()" title="Online-Termin öffnen"><span class="cal-icon-link-icon">💻</span><span class="cal-icon-link-text">Online-Termin</span></a>`;
}

/* ===== Wiederholung (Serientermine/wiederkehrende Aufgaben, Nutzerwunsch) - JSON-Regel statt
   RRULE-String: {freq,interval,until,count}. Bewusst kein echtes RFC5545-RRULE, da die Wiederholung
   ausschliesslich clientseitig fuer die Anzeige expandiert wird (siehe expandCalendarEvents) - ein
   einfaches JSON-Objekt ist dafuer direkter nutzbar. Kalender-Termine werden zu virtuellen
   Einzelinstanzen expandiert (ein Kalenderraster muss jede Instanz gleichzeitig zeigen koennen,
   z.B. "jeden Montag"); eine wiederkehrende AUFGABE rueckt beim Abhaken stattdessen einfach auf die
   naechste Faelligkeit vor (nextTodoOccurrence) - eine Aufgabenliste soll die naechste faellige
   Instanz zeigen, nicht alle zukuenftigen auf einmal. Server-seitig werden wiederkehrende Eintraege
   bewusst NIE zu externen CalDAV-/OAuth-Verbindungen gespiegelt (siehe server/db.js-Kommentar) - kein
   gemeinsames Wiederholungs-Datenmodell zwischen RFC5545/Google/Microsoft, das waere ein eigenes,
   deutlich groesseres Feature. Editieren/Loeschen einer Instanz wirkt IMMER auf die gesamte Serie
   (keine Einzelinstanz-Ausnahmen in dieser ersten Umsetzung) - bewusste Vereinfachung. */
// Nutzerwunsch: Kalendereintraegen soll eine eigene Farbe zugewiesen werden koennen, um sie im
// Raster/den Chips optisch auseinanderzuhalten. Feste, kuratierte Palette (kein freier Farbwaehler) -
// haelt die Chips/Blocks bei jeder Farbe weiterhin gut lesbar (weisser Text, siehe calendarEventColor
// unten), statt beliebige, evtl. zu helle/zu dunkle Nutzerfarben zulassen zu muessen.
const CAL_EVENT_COLORS=[
  {key:'',hex:'#1f4e78',label:'Standard (Blau)'},
  {key:'red',hex:'#a4342b',label:'Rot'},
  {key:'orange',hex:'#c9701c',label:'Orange'},
  {key:'green',hex:'#2f7a4f',label:'Grün'},
  {key:'teal',hex:'#1f7a72',label:'Türkis'},
  {key:'purple',hex:'#6a3fa0',label:'Violett'},
  {key:'pink',hex:'#b23a72',label:'Pink'},
  {key:'gray',hex:'#5c6670',label:'Grau'}
];
function calendarEventColorHex(colorKey){if(/^#[0-9a-f]{6}$/i.test(String(colorKey||'')))return colorKey;const found=CAL_EVENT_COLORS.find(c=>c.key===(colorKey||''));return found?found.hex:'#1f4e78'}
// Anzeigefarbe eines Termins: eigene Terminfarbe hat Vorrang, sonst die Farbe seines Kalenders
// (Nutzerwunsch: Kalender einfärben) - '' = keine, dann Standard-Chip-Stil.
function eventHex(e){
  if(e&&e.__calItemKind==='todo')return calTodoColor(e);
  if(e&&e.color)return calendarEventColorHex(e.color);
  const c=(e&&typeof calRefColor==='function')?calRefColor('event',calItemSourceRef('event',e)):'';
  return c||CAL_DEFAULT_COLOR;
}
function colorPickerHTML(idPrefix,selected,fullWidth){
  const sel=selected||'',calendar=idPrefix==='calNew',label=calendar?'Kalenderfarbe übernehmen':'Listenfarbe übernehmen';
  const span=fullWidth?' style="grid-column:1/-1"':'';
  return `<div class="review-field"${span}><label>Farbe</label><div class="cal-color-picker" id="${idPrefix}ColorPicker">${CAL_EVENT_COLORS.map(c=>`<button type="button" class="cal-color-swatch${c.key===sel?' active':''}" style="background:${c.hex}" title="${escAttr(c.key?c.label:label)}" data-color="${escAttr(c.key)}" onclick="window.__calendarPickColor('${idPrefix}','${escAttr(c.key)}')"></button>`).join('')}</div><input type="hidden" id="${idPrefix}Color" value="${escAttr(sel)}">${calendar?`<div class="cal-custom-color"><label><input type="checkbox" id="calNewInheritColor" ${sel?'':'checked'} onchange="window.__calendarPickColor('calNew',this.checked?'':document.getElementById('calNewCustomColor').value)"> Kalenderfarbe übernehmen</label><label>Eigene Farbe <input type="color" aria-label="Eigene Terminfarbe" id="calNewCustomColor" value="${escAttr(calendarEventColorHex(sel))}" ${sel?'':'disabled'} onchange="window.__calendarPickColor('calNew',this.value)"></label></div>`:''}</div>`;
}
window.__calendarPickColor=function(idPrefix,color){
  document.getElementById(`${idPrefix}Color`).value=color;
  document.querySelectorAll(`#${idPrefix}ColorPicker .cal-color-swatch`).forEach(b=>{b.classList.toggle('active',b.dataset.color===color);b.setAttribute('aria-pressed',String(b.dataset.color===color))});
  if(idPrefix==='calNew'){const inherit=document.getElementById('calNewInheritColor'),custom=document.getElementById('calNewCustomColor');if(inherit)inherit.checked=!color;if(custom){custom.disabled=!color;if(color)custom.value=calendarEventColorHex(color)}}
};
const RECUR_FREQ_LABELS={daily:'Täglich',weekly:'Wöchentlich',monthly:'Monatlich',yearly:'Jährlich'};
function parseRecurrenceRule(raw){
  if(!raw)return null;
  try{
    const r=JSON.parse(raw);
    return (r&&r.freq&&RECUR_FREQ_LABELS[r.freq])?{freq:r.freq,interval:Math.max(1,Number(r.interval)||1),until:r.until||'',count:Math.max(0,Number(r.count)||0)}:null;
  }catch(_e){return null}
}
function recurrenceLabel(raw){
  const rule=parseRecurrenceRule(raw);
  if(!rule)return '';
  const base=RECUR_FREQ_LABELS[rule.freq];
  return rule.interval>1?`${base} (alle ${rule.interval})`:base;
}
function addByFreq(d,freq,interval){
  const x=new Date(d);
  if(freq==='daily')x.setDate(x.getDate()+interval);
  else if(freq==='weekly')x.setDate(x.getDate()+7*interval);
  else if(freq==='monthly')x.setMonth(x.getMonth()+interval);
  else if(freq==='yearly')x.setFullYear(x.getFullYear()+interval);
  return x;
}
// Festes, grosszuegiges Expansionsfenster (180 Tage zurueck, 730 Tage voraus) statt eines je
// Aufruf durchgereichten sichtbaren Bereichs - deckt normale Monats-/Wochen-/Tagesnavigation ab,
// ohne dass jede Render-Funktion einen eigenen Zeitraum an calEvents() durchreichen muss.
// Iterationsgrenze (800) als Sicherheitsnetz gegen sehr kurze Intervalle (z.B. taeglich, kein Ende).
function expandCalendarEvents(events){
  const now=new Date();
  const rangeStart=addDays(now,-180),rangeEnd=addDays(now,730);
  const out=[];
  events.forEach(e=>{
    const rule=parseRecurrenceRule(e.recurrenceRule);
    if(!rule){out.push(e);return}
    const durationMs=Math.max(0,new Date(e.endAt||e.startAt)-new Date(e.startAt));
    let cursor=new Date(e.startAt);
    const until=rule.until?new Date(rule.until+'T23:59:59'):null;
    let n=0,iterations=0;
    while(cursor<=rangeEnd&&iterations<800&&(!rule.count||n<rule.count)){
      if(until&&cursor>until)break;
      if(cursor>=rangeStart){
        out.push({...e,id:`${e.id}::${localDateKey(cursor)}`,masterId:e.id,startAt:dateToLocalIso(cursor),endAt:dateToLocalIso(new Date(cursor.getTime()+durationMs)),isRecurringInstance:true});
      }
      cursor=addByFreq(cursor,rule.freq,rule.interval);
      n++;iterations++;
    }
  });
  return splitMultiDay(out);
}
// Mehrtagestermine (Nutzerwunsch): einen Termin, dessen Start- und Endtag verschieden sind, in je
// einen Tagesabschnitt (Ganztags-Balken) pro betroffenem Tag aufteilen, damit er in Monats-, Wochen-
// und Tagesansicht an ALLEN Tagen erscheint (vorher nur am Starttag - jede Tag-Zuordnung im Code
// vergleicht toLocalInputDate(startAt) gegen die Zelle). Jeder Abschnitt ist ein Ein-Tages-Ganztags-
// Termin (damit alle bestehenden Render-Pfade unveraendert greifen), traegt masterId (Klick/Bearbeiten
// -> Original ueber realItemId) und isMultiDaySegment (nicht ziehbar). Die genauen Uhrzeiten bleiben
// in der Detailansicht des Originals erhalten. Konvention dieser App: Ganztags-Termine speichern das
// Ende als 00:00 des INKLUSIVEN Endtags; ein getakteter Termin, der exakt um Mitternacht endet, belegt
// den Folgetag NICHT (daher dort ein Tag zurueck).
function splitMultiDay(events){
  const out=[];
  (events||[]).forEach(e=>{
    const start=new Date(e.startAt),end=new Date(e.endAt||e.startAt);
    if(isNaN(start)||isNaN(end)){out.push(e);return}
    let lastDay=new Date(end);
    // Termine (ganztags ODER getaktet), deren Ende exakt Mitternacht ist, belegen den Endtag NICHT
    // (exklusives Ende = iCalendar/Outlook-Konvention). Deckt importierte 1-Tages-Ganztagstermine
    // (z.B. 26.->27.) UND echte Mehrtagestermine (15.07.->02.08. = bis 01.08.) korrekt ab.
    if(end>start&&end.getHours()===0&&end.getMinutes()===0&&end.getSeconds()===0)lastDay=addDays(end,-1);
    const startKey=localDateKey(start),lastKey=localDateKey(lastDay);
    if(lastKey<=startKey){out.push(e);return}
    let cursor=new Date(start.getFullYear(),start.getMonth(),start.getDate()),guard=0;
    while(localDateKey(cursor)<=lastKey&&guard<400){
      const dk=localDateKey(cursor);
      // segGroup haelt die Abschnitte GENAU DIESES Vorkommens zusammen (das Monatsraster setzt sie
      // daraus wieder zu einem durchgehenden Balken zusammen). masterId taugt dafuer nicht: bei einem
      // Serientermin tragen alle Wiederholungen dieselbe masterId, zwei Vorkommen wuerden verschmelzen.
      out.push({...e,id:`${e.id}::md${dk}`,segGroup:e.id,masterId:realItemId(e),isMultiDaySegment:true,allDay:true,startAt:`${dk}T00:00:00`,endAt:`${dk}T23:59:59`,segFirst:dk===startKey,segLast:dk===lastKey});
      cursor=addDays(cursor,1);guard++;
    }
  });
  return out;
}
function realItemId(e){return e&&e.masterId?e.masterId:(e&&e.id)}
function todoPseudoDate(t){
  const raw=String(t&&((t.dueAt)||(t.startAt))||'').slice(0,10);
  return /^\d{4}-\d{2}-\d{2}$/.test(raw)?raw:'';
}
function todoPseudoKind(t){
  const itemType=todoItemType(t);
  if(itemType==='followup'){
    return {list:'followups',label:'Wiedervorlage',color:'orange'};
  }
  if(itemType==='deadline'){
    return {list:'fristen',label:'Frist',color:'red'};
  }
  return {list:'tasks',label:'Aufgabe',color:'purple'};
}
function todoAsCalendarEvent(t){
  const date=todoPseudoDate(t);
  if(!date)return null;
  const end=addDays(new Date(date+'T00:00:00'),1);
  const kind=todoPseudoKind(t);
  const rawTitle=String(t.title||kind.label).trim()||kind.label;
  const hasTypePrefix=/^(frist|wiedervorlage|aufgabe|erinnerung vor fristablauf)\s*:/i.test(rawTitle);
  const title=hasTypePrefix?rawTitle:(kind.list==='tasks'?'Aufgabe: '+rawTitle:(kind.list==='followups'?'Wiedervorlage: '+rawTitle:rawTitle));
  return {id:'todo:'+String(t.id||''),masterId:'todo:'+String(t.id||''),__calItemKind:'todo',__todoId:String(t.id||''),__pseudoList:kind.list,title,description:t.description||'',location:'',onlineUrl:'',color:kind.color,startAt:date+'T00:00',endAt:localDateKey(end)+'T00:00',allDay:true,recurrenceRule:t.recurrenceRule||'',caseId:t.caseId||'',caseLabel:t.caseLabel||'',calendarRef:t.calendarRef||'',connectionId:t.connectionId||'',itemType:todoItemType(t),source:t.source||'',category:kind.label,tags:[kind.label]};
}
async function calTodoPseudoEvents(caseFilter){
  const todos=await todoItems();
  return (todos||[]).filter(t=>t&&!t.done).filter(t=>itemMatchesCase(t,caseFilter)).filter(calTodoVisible).map(todoAsCalendarEvent).filter(Boolean).filter(calPseudoVisible);
}
function repeatIconHTML(e){return (e&&(e.isRecurringInstance||e.recurrenceRule))?'<span title="Wiederkehrend" style="opacity:.8">↻</span> ':''}
// Wiederkehrende Aufgabe: beim Abhaken NICHT einfach done=true setzen, sondern (falls ein
// Faelligkeitsdatum + Regel vorhanden ist) auf die naechste Faelligkeit vorruecken, done bleibt
// false - gaengiges "Wiederholung"-Verhalten aus Aufgaben-Apps. Ohne berechenbare naechste Instanz
// (kein Faelligkeitsdatum, oder "bis"-Datum erreicht) verhaelt sie sich wie eine normale Aufgabe.
function nextTodoOccurrence(todo){
  const rule=parseRecurrenceRule(todo.recurrenceRule);
  if(!rule||!todo.dueAt||rule.count===1)return null;
  const next=addByFreq(new Date(todo.dueAt),rule.freq,rule.interval);
  if(!Number.isFinite(next.getTime()))return null;
  if(rule.until&&next>new Date(rule.until+'T23:59:59'))return null;
  return dateToLocalIso(next);
}
// Gemeinsamer Abschluss für Aufgabenliste, Kalender, Seitenleiste und Wiedervorlagen.
// COUNT bezeichnet die einschließlich der aktuellen Fälligkeit verbleibenden Vorkommen.
async function todoSetDone(id,checked){
  const current=(await todoItems({strict:true})).find(t=>String(t.id)===String(id));
  if(!current)throw new Error('Aufgabe nicht mehr vorhanden.');
  const next=checked?nextTodoOccurrence(current):null,patch={done:!!checked};
  if(next){
    patch.done=false;patch.dueAt=next;
    const rule=parseRecurrenceRule(current.recurrenceRule);
    if(rule?.count>1)patch.recurrenceRule=JSON.stringify({...JSON.parse(current.recurrenceRule),count:rule.count-1});
  }
  const updated=await todoUpdate(current.id,patch);
  if(next)await planRecordDocument('todo',current,'completed',`${id}:${String(current.dueAt||'').slice(0,10)}`);
  return updated;
}
function recurrencePickerHTML(idPrefix,rule){
  rule=rule||{freq:'',interval:1,until:''};
  return `<div class="review-field"><label>Wiederholung</label><select id="${idPrefix}RecurFreq" onchange="document.getElementById('${idPrefix}RecurDetails').style.display=this.value?'':'none';window.__calRecurUnit('${idPrefix}')"><option value="">Keine</option>${Object.keys(RECUR_FREQ_LABELS).map(f=>`<option value="${f}" ${rule.freq===f?'selected':''}>${RECUR_FREQ_LABELS[f]}</option>`).join('')}</select></div>
    <div class="review-field cal-recur-details" id="${idPrefix}RecurDetails" style="display:${rule.freq?'':'none'}"><label>Intervall / Enddatum (optional)</label><div style="display:flex;gap:6px"><span>Alle</span><input id="${idPrefix}RecurInterval" type="number" min="1" value="${rule.interval||1}" data-count="${rule.count||0}" style="width:70px" title="Alle N Tage/Wochen/Monate/Jahre"><span id="${idPrefix}RecurUnit">${esc(({daily:'Tage',weekly:'Wochen',monthly:'Monate',yearly:'Jahre'})[rule.freq]||'Intervall')}</span><input id="${idPrefix}RecurUntil" type="date" value="${escAttr(rule.until||'')}" style="flex:1" title="Wiederholung endet am (optional)"></div></div>`;
}
window.__calRecurUnit=function(prefix){const unit=document.getElementById(prefix+'RecurUnit');if(unit)unit.textContent=({daily:'Tage',weekly:'Wochen',monthly:'Monate',yearly:'Jahre'})[document.getElementById(prefix+'RecurFreq').value]||'Intervall'};
function recurrenceRuleFromForm(idPrefix){
  const freq=document.getElementById(`${idPrefix}RecurFreq`).value;
  if(!freq)return '';
  const interval=Math.max(1,Number(document.getElementById(`${idPrefix}RecurInterval`).value)||1);
  const until=document.getElementById(`${idPrefix}RecurUntil`).value||'';
  const count=Number(document.getElementById(`${idPrefix}RecurInterval`).dataset.count)||0;
  return JSON.stringify({freq,interval,until,...(count?{count}:{})});
}
// Notiz-Textarea soll klein starten und mit dem Text automatisch mitwachsen (Nutzerwunsch), aber
// weiterhin manuell per Maus verkleinerbar/vergroesserbar bleiben - "resize:vertical" bleibt daher
// bewusst aktiv (siehe .review-field textarea), nur die AUTOMATISCHE Hoehe wird per oninput
// nachgefuehrt. Einmaliger Aufruf direkt nach dem Rendern noetig, damit ein bereits vorhandener
// mehrzeiliger Text (Bearbeiten-Modus) nicht erst nach dem ersten Tastendruck korrekt hoch ist.
// Zusaetzlich auf window.__autoGrowNotiz gespiegelt (siehe unten): das "oninput"-HTML-Attribut
// wertet freie Bezeichner im globalen Scope aus, nicht in dieser IIFE - ein reiner Closure-Aufruf
// waere dort ein ReferenceError (gleiches, in dieser Sitzung bereits mehrfach dokumentiertes
// Closure-Scope-Problem). Bare-Aufrufe INNERHALB dieser IIFE (renderCalendarForm/renderTodoForm)
// nutzen weiterhin die normale Funktionsdeklaration.
function autoGrowNotiz(el){
  if(!el)return;
  el.style.height='auto';
  el.style.height=Math.max(54,el.scrollHeight+2)+'px';
}
window.__autoGrowNotiz=autoGrowNotiz;

/* ===== Sidebar-Mini-Widgets ===== */
// Nutzerwunsch: einstellbar machen, ob die Mini-Widgets nur den Kalender/die Aufgaben des gerade
// geoeffneten Falls zeigen oder alle - 'case' (Default, sobald ein Fall offen ist) oder 'all'. Ohne
// geoeffneten Fall (Startseite) ist die Unterscheidung irrelevant, dort zeigen beide Widgets ohnehin
// immer alle Eintraege (siehe activeCaseLabel()-Kommentar).
let calMiniFilter='all',todoMiniFilter='all',calFullMonth=null,calFullFilter='__all__',calFullSelectedDay=null,todoFullFilter='__all__',todoFullShowDone=false;
let calFullSearchOpen=true,calFullSearchQuery='',calFullKeywordFilter='',calFullSearchTimer=null,calFullAgendaScope='month';
let calFullAgendaCustomStart='',calFullAgendaCustomEnd='',calFullRangePickerOpen=false,calFullRangePickerMonth=null,calFullRangePickTarget='start';
// Nutzerwunsch: Aufgabenliste sortierbar (Sortier-Dropdown) + manuelle Reihenfolge (Pfeile +
// Drag&Drop). Die manuelle Reihenfolge ist eine persoenliche Sichtpraeferenz und wird lokal als
// ID-Liste gehalten (kein Server-Schema-Eingriff noetig, funktioniert in beiden Modi identisch;
// gleiche Haltung wie bei den Mini-Widget-Filtern). todoDisplayedIds haelt die aktuell sichtbare
// Reihenfolge fuer die Pfeil-/Drag-Handler.
let todoSortMode='due',todoDisplayedIds=[];
const TODO_ORDER_KEY='betreuungsbuero.todoManualOrder.v1';
function todoManualOrderGet(){try{return JSON.parse(localStorage.getItem(TODO_ORDER_KEY)||'[]')}catch(_e){return []}}
function todoManualOrderSet(arr){try{localStorage.setItem(TODO_ORDER_KEY,JSON.stringify(arr||[]))}catch(_e){}}
// Sichtbare Neu-Reihenfolge in die globale Ordnung zuruueckschreiben, unsichtbare Aufgaben bleiben
// an ihrem Platz (nur die sichtbaren Slots werden durch die neue sichtbare Sequenz ersetzt).
function todoReorderVisible(newVisibleIds){
  const order=todoManualOrderGet();
  const known=new Set(order);
  // fehlende (noch nie einsortierte) sichtbare IDs vorab anhaengen, damit jeder Slot existiert
  newVisibleIds.forEach(id=>{if(!known.has(id)){order.push(id);known.add(id)}});
  const vis=new Set(newVisibleIds);let vi=0;
  const result=order.map(id=>vis.has(id)?newVisibleIds[vi++]:id);
  todoManualOrderSet(result);
}
// Nutzerfeedback: die Detailansicht eines Termins oeffnete bisher immer in einem separaten Bereich
// OBERHALB der Tagesagenda-Liste (#calFullNewForm, zwischen Monatsraster und Liste) - beim Klick auf
// eine Karte in der Liste "sprang" die Ansicht dadurch nach oben statt die Details direkt an Ort und
// Stelle zu zeigen. calFullExpandedEventId haelt die ID der aktuell in der Liste aufgeklappten Karte
// (siehe calFullEventRowHTML/__calendarToggleAgendaDetail) - nur eine gleichzeitig (Akkordeon).
let calFullExpandedEventId=null;
function miniScopeToggleHTML(kind,activeLabel,filter){
  if(!activeLabel)return '';
  // Nutzerwunsch: "Alle" links, "Dieser Fall" rechts.
  return `<div class="mini-scope-toggle"><button type="button" class="mini-scope-btn${filter==='all'?' active':''}" onclick="window.__miniScopeToggle('${kind}','all')">Alle</button><button type="button" class="mini-scope-btn${filter==='case'?' active':''}" onclick="window.__miniScopeToggle('${kind}','case')">Dieser Fall</button></div>`;
}
window.__miniScopeToggle=function(kind,filter){
  /* v199: dritter Bereich - die Fristen. Eigener Zustand, eigener Neuaufbau; Kalender und
     Aufgaben bleiben unberührt. */
  if(kind==='calendar')calMiniFilter=filter;
  else if(kind==='fristen'){ window.__frMiniFilter=filter; try{window.__frMiniRender&&window.__frMiniRender()}catch(_e){} return; }
  else todoMiniFilter=filter;
  scheduleMiniRender();
};
// Wochen-/Tagesansicht + Drag-and-Drop (Nutzerwunsch nach dem ersten Kalender-Ausbau): eigener
// Zustand fuer die aktive Ansicht sowie die aktuell gezogene Terminkarte (Dauer wird beim
// dragstart gemerkt, damit sie beim Ablegen an der neuen Zeit/dem neuen Tag erhalten bleibt).
let calFullViewMode='month',calFullWeekStart=null,calFullDay=null,calDragInfo=null;
// Fruehere feste Stundenhoehe des Zeitrasters. Sie ist jetzt einstellbar (Ansichts-Menue): die
// Voreinstellung steht in CAL_VIEW_DEFAULTS.hourHeight, gerechnet wird mit calHourHeight() - und in
// den Drag-Handlern mit dem TATSAECHLICH gezeichneten Wert aus --caltime-hour am .caltime-wrap.
const HOUR_HEIGHT=48;
function mondayOf(d){const x=new Date(d);const diff=(x.getDay()+6)%7;x.setDate(x.getDate()-diff);x.setHours(0,0,0,0);return x}
function addDays(d,n){const x=new Date(d);x.setDate(x.getDate()+n);return x}
// Gegenstueck zu new Date(iso) fuer "Z"-lose (lokale) Zeitstempel - liest die Datumsteile direkt
// aus dem Date-Objekt in der Browser-Lokalzeit aus, statt ueber toISOString() zu gehen (das wuerde
// nach UTC umrechnen und je nach Zeitzone das Datum/die Uhrzeit verschieben, siehe der bereits an
// anderer Stelle in dieser App behobene Zeitzonen-Fehler bei caldav.js).
function dateToLocalIso(d){const pad=n=>String(n).padStart(2,'0');return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`}

function calendarMonthGridHTML(monthDate,events,onDayAttrClickable){
  const year=monthDate.getFullYear(),month=monthDate.getMonth();
  const first=new Date(year,month,1);
  const startOffset=(first.getDay()+6)%7; // Montag als erster Wochentag
  const daysInMonth=new Date(year,month+1,0).getDate();
  const today=new Date();
  const eventDays=new Set();
  const fristDays=new Set(); // Tage mit Fristablauf -> roter Punkt (Frist-Termine sind rot markiert)
  events.forEach(e=>{try{const d=new Date(e.startAt);if(d.getFullYear()===year&&d.getMonth()===month){eventDays.add(d.getDate());if((e.color||'')==='red'||e.isFrist)fristDays.add(d.getDate());}}catch(_e){}});
  let cells='';
  for(let i=0;i<startOffset;i++)cells+='<div class="calmini-cell calmini-empty"></div>';
  for(let day=1;day<=daysInMonth;day++){
    const isToday=today.getFullYear()===year&&today.getMonth()===month&&today.getDate()===day;
    const hasEvents=eventDays.has(day);
    const hasFrist=fristDays.has(day);
    const dateKey=`${year}-${String(month+1).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
    cells+=`<div class="calmini-cell${isToday?' calmini-today':''}${hasEvents?' calmini-has-events':''}${hasFrist?' calmini-has-frist':''}"${onDayAttrClickable?` data-cal-day="${dateKey}" onclick="window.__calendarSelectDay('${dateKey}')" style="cursor:pointer" ondragover="event.preventDefault()" ondrop="window.__calDropOnMonthDay(event,'${dateKey}')"`:''}>${day}</div>`;
  }
  const weekdayLabels=['Mo','Di','Mi','Do','Fr','Sa','So'];
  return `<div class="calmini-header">${esc(monthDate.toLocaleDateString('de-DE',{month:'long',year:'numeric'}))}</div><div class="calmini-grid calmini-weekdays">${weekdayLabels.map(w=>`<div class="calmini-cell calmini-weekday">${w}</div>`).join('')}</div><div class="calmini-grid">${cells}</div>`;
}

async function renderCalendarMini(){
  const bodies=document.querySelectorAll('[data-calendar-body]');
  if(!bodies.length)return;
  // Nutzerwunsch: einstellbar, ob nur der Kalender des gerade geoeffneten Falls oder alle Termine
  // gezeigt werden (siehe miniScopeToggleHTML/calMiniFilter) - ohne geoeffneten Fall irrelevant,
  // dort weiterhin immer die fallübergreifende Gesamtuebersicht.
  const activeRef=await activeCaseRef();
  await loadCalConnections();
  const allEvents=(await calEvents()).filter(calEventVisible);
  const events=(activeRef&&calMiniFilter==='case')?allEvents.filter(e=>itemMatchesCase(e,activeRef)):allEvents;
  /* Fristen, Aufgaben und Wiedervorlagen im MONATSRASTER (Nutzerfund 30.08.2026: „Im
     Kalender-Widget sollen Fristen mit einem roten Punkt dargestellt werden"). Bisher las
     das Widget ausschliesslich calEvents() - die Pseudo-Einträge (todoAsCalendarEvent,
     Frist=rot, Wiedervorlage=orange, Aufgabe=lila) kannte NUR die Vollansicht. Die
     Tagesliste darunter bleibt bewusst bei echten Terminen; die Punkte zeigen den Tag. */
  let rasterEvents=events;
  try{
    const pseudo=await calTodoPseudoEvents((activeRef&&calMiniFilter==='case')?activeRef:null);
    rasterEvents=events.concat(pseudo||[]);
  }catch(_e){}
  const now=new Date();
  const todays=events.filter(e=>isSameLocalDay(e.startAt,now)).sort((a,b)=>String(a.startAt).localeCompare(String(b.startAt)));
  const showCase=shouldShowCaseContext(calMiniFilter)||!activeRef;
  const todayListHTML=todays.length
    ?todays.map(e=>`<div class="calmini-agenda-row calmini-agenda-clickable" title="${escAttr(itemTitleWithCase(e,e.title,showCase))}" onclick="event.preventDefault();event.stopPropagation();window.__calendarOpenFromMini('${escAttr(realItemId(e))}')">${calEntryIconHTML(e)}<strong>${e.allDay?'Ganztägig':esc(fmtTimeDE(e.startAt))}</strong> ${esc(e.title)}${showCase?caseMiniLineHTML(e):''}</div>`).join('')
    :'<div class="calmini-agenda-empty">Heute keine Termine.</div>';
  const gridHTML=calendarMonthGridHTML(now,rasterEvents,false);
  const html=`${miniScopeToggleHTML('calendar',activeRef,calMiniFilter)}<div class="calmini-today-label">Heute, ${esc(now.toLocaleDateString('de-DE',{weekday:'long',day:'2-digit',month:'2-digit'}))}</div><div class="calmini-agenda">${todayListHTML}</div>${gridHTML}<div class="button-row" style="margin-top:8px"><button type="button" class="calmini-open-btn" onclick="event.preventDefault();event.stopPropagation();window.openCalendarFullView()">Vollständigen Kalender öffnen</button></div>`;
  bodies.forEach(b=>{b.innerHTML=html});
}

async function renderTodoMini(){
  const bodies=document.querySelectorAll('[data-todo-body]');
  if(!bodies.length)return;
  // Nutzerwunsch: einstellbar, ob nur die Aufgaben des gerade geoeffneten Falls oder alle gezeigt
  // werden (siehe miniScopeToggleHTML/todoMiniFilter) - ohne geoeffneten Fall weiterhin bewusst die
  // fallübergreifende Gesamtuebersicht.
  const activeRef=await activeCaseRef();
  await loadCalConnections();
  const allItems=(await todoItems()).filter(t=>todoItemType(t)==='task').filter(calTodoVisible);
  const items=(activeRef&&todoMiniFilter==='case')?allItems.filter(t=>itemMatchesCase(t,activeRef)):allItems;
  const now=new Date();
  const open=items.filter(t=>!t.done);
  const overdue=open.filter(t=>t.dueAt&&new Date(t.dueAt)<now).sort((a,b)=>String(a.dueAt).localeCompare(String(b.dueAt)));
  const upcoming=open.filter(t=>!t.dueAt||new Date(t.dueAt)>=now).sort((a,b)=>String(a.dueAt||'9999').localeCompare(String(b.dueAt||'9999'))).slice(0,5-Math.min(overdue.length,5));
  const prioLabel={high:'Hoch',normal:'Normal',low:'Niedrig'};
  const prioBadgeHTML=p=>`<span class="todomini-prio todomini-prio-${p==='high'?'high':p==='low'?'low':'normal'}">${prioLabel[p]||'Normal'}</span>`;
  function rowHTML(t,isOverdue){
    const showCase=shouldShowCaseContext(todoMiniFilter)||!activeRef;
    return `<label class="todomini-row${isOverdue?' todomini-overdue':''}${showCase&&itemCaseLabel(t)?' has-case-context':''}" title="${escAttr(itemTitleWithCase(t,t.title,showCase))}"><input type="checkbox" onclick="event.stopPropagation()" onchange="window.__todoMiniToggle('${escAttr(t.id)}',this.checked)"><span class="todomini-main"><span class="todomini-mainline"><span class="todomini-title">${esc(t.title)}</span>${prioBadgeHTML(t.priority)}${t.dueAt?`<span class="todomini-due">${esc(fmtDateDE(t.dueAt))}</span>`:''}</span>${showCase?caseMiniLineHTML(t):''}</span></label>`;
  }
  const rows=[...overdue.slice(0,5),...upcoming].map(t=>rowHTML(t,!!(t.dueAt&&new Date(t.dueAt)<now)));
  const html=`${miniScopeToggleHTML('todo',activeRef,todoMiniFilter)}<div class="todomini-summary">${overdue.length?`<span class="todomini-badge todomini-badge-overdue">${overdue.length} überfällig</span>`:''}<span class="todomini-badge">${open.length} offen</span></div><div class="todomini-list-wrap">${rows.length?rows.join(''):'<div class="calmini-agenda-empty">Keine offenen Aufgaben.</div>'}</div><div class="button-row" style="margin-top:8px"><button type="button" class="calmini-open-btn" onclick="event.preventDefault();event.stopPropagation();window.openTodoFullView()">Vollständige Aufgabenliste öffnen</button></div>`;
  bodies.forEach(b=>{b.innerHTML=html});
}

window.__todoMiniToggle=async function(id,checked){
  try{await todoSetDone(id,checked);scheduleMiniRender()}catch(_e){toast('Aufgabe konnte nicht aktualisiert werden.')}
};
window.__calendarSelectDay=function(dateKey){
  calFullSelectedDay=dateKey;
  return window.openCalendarFullView(dateKey);
};

// ISO-8601-Kalenderwoche (Montag als Wochenbeginn, Woche 1 = die Woche mit dem ersten Donnerstag
// des Jahres) - Standardformel, hier auf UTC-Basis berechnet, um DST-Randfaelle zu vermeiden.
function isoWeekNumber(d){
  const date=new Date(Date.UTC(d.getFullYear(),d.getMonth(),d.getDate()));
  const dayNum=(date.getUTCDay()+6)%7;
  date.setUTCDate(date.getUTCDate()-dayNum+3);
  const firstThursday=new Date(Date.UTC(date.getUTCFullYear(),0,4));
  const diff=date-firstThursday;
  return 1+Math.round(diff/(7*86400000));
}

// Klick = Tag auswaehlen (duenne Umrandung, Agenda darunter); Doppelklick = direkt in die
// Tagesansicht wechseln. Ueber ein kurzes Timeout unterschieden, da der Browser bei einem
// Doppelklick trotzdem zwei einzelne click-Events feuert.
let calDayClickTimer=null;
window.__calendarDayClick=function(dateKey){
  if(calDayClickTimer){
    clearTimeout(calDayClickTimer);calDayClickTimer=null;
    calFullDay=new Date(dateKey+'T00:00:00');calFullWeekStart=mondayOf(calFullDay);calFullSelectedDay=dateKey;
    calFullViewMode='day';
    window.openCalendarFullView();
    return;
  }
  calDayClickTimer=setTimeout(()=>{calDayClickTimer=null;calMobileDates(dateKey);window.openCalendarFullView()},230);
};
window.__calendarWeekFromKw=function(mondayKey){
  calMobileDates(mondayKey);
  calFullViewMode='week';
  return window.openCalendarFullView();
};
window.__calendarGoToday=function(){
  const now=new Date();
  calFullMonth=now;calFullWeekStart=mondayOf(now);calFullDay=now;calFullSelectedDay=localDateKey(now);
  return window.openCalendarFullView();
};

/* ===== Ansichts-Einstellungen des Monatsrasters =====
   Persoenliche Voreinstellung wie die Farben und die Listen-Sichtbarkeit direkt daneben: sie liegt
   im localStorage dieses Geraets, NICHT auf dem Server. Bewusst so - der ganze uebrige Kalender
   haelt seine Sichtpraeferenzen genauso (CAL_VIS_KEY/CAL_COLOR_KEY), und damit wirken die Schalter
   auch im Lokal-Modus ohne Anmeldung. Bedient werden sie ueber das Ausklappmenue "Ansicht" in der
   Kalender-Vollansicht; es erscheint nur in der Monatsansicht, weil dort auch alles davon wirkt
   (ein sichtbarer Schalter ohne Wirkung waere der schlimmere Fehler). */
const CAL_VIEW_KEY='betreuung.calendarView.v1';
const CAL_VIEW_DEFAULTS={
  // Monatsraster
  weekNumbers:true,lanes:3,alignSingles:true,carryLanes:true,laneNumbers:false,
  // Monat UND Woche/Tag: ob eine Fortsetzung (Folgewoche bzw. Folgetag) ihren Titel wiederholt
  repeatTitle:true,
  // Woche/Tag
  hours:'0-24',hourHeight:48,weekends:true,
  // Liste
  agendaPast:true,agendaMeta:true,agendaCompact:false
};
const CAL_VIEW_LANE_CHOICES=[2,3,4,0]; // 0 = alle Zeilen zeigen, nichts unter "+N weitere" verbergen
// Zeitfenster der Woche-/Tagesansicht. Es ist eine UNTERGRENZE: liegt ein Termin frueher oder
// spaeter, weitet calTimeWindow() das Fenster auf - so kann eine Einstellung nie etwas verstecken.
const CAL_VIEW_HOUR_CHOICES=[['0-24','Ganzer Tag'],['6-20','06–20 Uhr'],['7-19','07–19 Uhr'],['8-18','08–18 Uhr']];
const CAL_VIEW_HEIGHT_CHOICES=[[34,'kompakt'],[48,'normal'],[66,'groß']];
function calViewPrefs(){
  const out={...CAL_VIEW_DEFAULTS};
  try{
    const p=JSON.parse(localStorage.getItem(CAL_VIEW_KEY)||'{}')||{};
    Object.keys(CAL_VIEW_DEFAULTS).forEach(k=>{
      if(k==='lanes'){if(CAL_VIEW_LANE_CHOICES.includes(Number(p.lanes)))out.lanes=Number(p.lanes)}
      else if(k==='hours'){if(CAL_VIEW_HOUR_CHOICES.some(c=>c[0]===p.hours))out.hours=p.hours}
      else if(k==='hourHeight'){if(CAL_VIEW_HEIGHT_CHOICES.some(c=>c[0]===Number(p.hourHeight)))out.hourHeight=Number(p.hourHeight)}
      else if(typeof p[k]==='boolean')out[k]=p[k];
    });
  }catch(_e){}
  return out;
}
// Stundenhoehe und Zeitfenster der Woche-/Tagesansicht. Das Fenster wird so weit aufgezogen, dass
// JEDER zeitgebundene Termin der gezeigten Tage hineinpasst - die Einstellung kuerzt nur leere
// Randstunden weg, sie verbirgt nie einen Termin.
function calHourHeight(){return calViewPrefs().hourHeight}
function calTimeWindow(days,events){
  const parts=String(calViewPrefs().hours||'0-24').split('-');
  let from=Math.max(0,Math.min(23,parseInt(parts[0],10)||0));
  let to=Math.max(from+1,Math.min(24,parseInt(parts[1],10)||24));
  const keys=new Set((days||[]).map(localDateKey));
  (events||[]).forEach(e=>{
    if(e.allDay||!keys.has(toLocalInputDate(e.startAt)))return;
    const s=new Date(e.startAt),en=new Date(e.endAt||e.startAt);
    if(isNaN(s))return;
    from=Math.min(from,s.getHours());
    if(!isNaN(en)&&en>s){
      const endH=en.getHours()+(en.getMinutes()||en.getSeconds()?1:0);
      to=Math.max(to,Math.min(24,localDateKey(en)===localDateKey(s)?endH:24));
    }else to=Math.max(to,s.getHours()+1);
  });
  return {from,to,span:to-from};
}
// Die beim Zeichnen tatsaechlich verwendeten Werte stehen als CSS-Variablen am Rahmen des
// Zeitrasters. Die Drag-Handler lesen sie von dort, statt sie neu herzuleiten - sonst rechnete ein
// Ablegen mit einem anderen Fenster als die gezeichneten Termine, und der Termin landete falsch.
function calTimeGridVar(el,name,fallback){
  const wrap=el&&el.closest?el.closest('.caltime-wrap'):null;
  if(!wrap)return fallback;
  const raw=parseFloat(getComputedStyle(wrap).getPropertyValue(name));
  return isNaN(raw)?fallback:raw;
}
function calTimeGridHourPx(el){return calTimeGridVar(el,'--caltime-hour',calHourHeight())||48}
function calTimeGridFromHour(el){return calTimeGridVar(el,'--caltime-from',0)}
function calSaveViewPrefs(p){try{localStorage.setItem(CAL_VIEW_KEY,JSON.stringify(p))}catch(_e){}}
window.__calViewPrefSet=function(name,value){
  if(!Object.prototype.hasOwnProperty.call(CAL_VIEW_DEFAULTS,name))return;
  const p=calViewPrefs(),art=typeof CAL_VIEW_DEFAULTS[name];
  p[name]=art==='number'?Number(value):art==='string'?String(value):!!value;
  calSaveViewPrefs(p);
  __calVisPanelOpen='view'; // Menue nach dem Neuzeichnen offen lassen - man stellt selten nur eines um
  return window.openCalendarFullView();
};
window.__calViewPrefReset=function(){
  calSaveViewPrefs({...CAL_VIEW_DEFAULTS});
  __calVisPanelOpen='view';
  return window.openCalendarFullView();
};
// Ausklappmenue "Ansicht" - nutzt bewusst dieselbe Mechanik wie die Kalender-Sichtbarkeitsleiste
// (Klasse cal-vis-panel/cal-vis-drop): Ausserhalb-Klick, Neupositionierung bei resize und das
// Offenbleiben ueber __calVisPanelOpen haengen alle an diesen Klassen.
// Gezeigt wird je Ansicht NUR, was dort auch wirkt - ein sichtbarer Schalter ohne Wirkung waere der
// schlimmere Fehler. Deshalb bekommt jede Ansicht ihren eigenen Satz; 'repeatTitle' teilen sich
// Monat und Woche/Tag, weil es dort dieselbe Frage ist (traegt eine Fortsetzung ihren Titel?).
const CAL_VIEW_SCOPES={
  month:{label:'Monatsansicht',switches:['weekNumbers','repeatTitle','alignSingles','carryLanes','laneNumbers']},
  week:{label:'Wochenansicht',switches:['weekends','repeatTitle']},
  day:{label:'Tagesansicht',switches:['repeatTitle']},
  agenda:{label:'Listenansicht',switches:['agendaPast','agendaMeta','agendaCompact']}
};
const CAL_VIEW_TEXTS={
  weekNumbers:['Kalenderwochen anzeigen','Schmale KW-Spalte links; ein Klick springt in die Wochenansicht.'],
  repeatTitle:['Titel in Fortsetzungen wiederholen','Ein Termin über mehrere Wochen bzw. Tage trägt seinen Titel in jedem Abschnitt.'],
  alignSingles:['Einzeltermine bündig unter den Balken','Sie beginnen unterhalb der tiefsten Balkenzeile der Woche und stehen dadurch auf einer Linie.'],
  carryLanes:['Zeilentreue über den Wochenwechsel','Ein mehrwöchiger Termin behält seine Zeile, wenn sie in der Folgewoche frei ist.'],
  laneNumbers:['Zeilennummern einblenden','Blendet vor jedem Titel die belegte Zeile ein — hilfreich beim Prüfen der Anordnung.'],
  weekends:['Wochenenden anzeigen','Ausgeschaltet zeigt die Woche nur Montag bis Freitag. Termine, die nur am Wochenende liegen, sind dann nicht zu sehen.'],
  agendaPast:['Vergangene Einträge anzeigen','Ausgeschaltet beginnt die Liste beim heutigen Tag.'],
  agendaMeta:['Zusatzzeilen anzeigen','Ort, Online-Link und die erste Zeile der Beschreibung unter dem Titel.'],
  agendaCompact:['Kompakte Zeilen','Weniger Höhe je Eintrag — mehr Einträge ohne Scrollen.']
};
// Ausklappmenue "Ansicht" - nutzt bewusst dieselbe Mechanik wie die Kalender-Sichtbarkeitsleiste
// (Klasse cal-vis-panel/cal-vis-drop): Ausserhalb-Klick, Neupositionierung bei resize und das
// Offenbleiben ueber __calVisPanelOpen haengen alle an diesen Klassen.
function calViewMenuHTML(mode){
  const scope=CAL_VIEW_SCOPES[mode]||CAL_VIEW_SCOPES.month;
  const v=calViewPrefs();
  const sw=(name)=>{
    const [label,hint]=CAL_VIEW_TEXTS[name]||[name,''];
    return `<label class="cal-view-row" style="display:grid;grid-template-columns:auto minmax(0,1fr);align-items:start;gap:9px;padding:6px 9px;border-radius:6px;cursor:pointer">
    <input type="checkbox" ${v[name]?'checked':''} onchange="window.__calViewPrefSet('${name}',this.checked)" style="width:auto;margin:2px 0 0;flex:0 0 auto">
    <span style="min-width:0;line-height:1.3;font-size:13px">${esc(label)}<br><span style="font-size:11px;color:var(--muted)">${esc(hint)}</span></span>
  </label>`;
  };
  const pick=(name,value,text)=>`<button type="button" class="btn light" onclick="window.__calViewPrefSet('${name}',${typeof value==='string'?`'${value}'`:value})" style="font-size:11px;padding:3px 10px${v[name]===value?';background:var(--blue);color:#fff;border-color:var(--blue);font-weight:700':''}">${esc(text)}</button>`;
  const group=(title,buttons)=>`<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:6px 9px">
    <span style="font-size:13px">${esc(title)}</span><span style="display:flex;gap:5px;flex-wrap:wrap">${buttons}</span></div>`;
  let groups='';
  if(mode==='month'){
    groups=group('Zeilen je Woche',CAL_VIEW_LANE_CHOICES.map(n=>pick('lanes',n,n===0?'alle':String(n))).join(''));
  }else if(mode==='week'||mode==='day'){
    groups=group('Zeitfenster',CAL_VIEW_HOUR_CHOICES.map(([val,text])=>pick('hours',val,text)).join(''))
      +group('Stundenhöhe',CAL_VIEW_HEIGHT_CHOICES.map(([val,text])=>pick('hourHeight',val,text)).join(''));
  }
  return `<details class="cal-vis-panel cal-view-panel" data-kind="view" ${__calVisPanelOpen==='view'?'open':''} ontoggle="window.__calVisPanelToggle(this)">
    <summary style="cursor:pointer;list-style:none;display:inline-flex;align-items:center;gap:5px;font-size:12px;font-weight:600;color:var(--blue);padding:0 10px;border:1px solid var(--line);border-radius:6px;background:#fff;white-space:nowrap;height:34px;box-sizing:border-box">▾ Ansicht</summary>
    <div class="cal-vis-drop" style="position:fixed;display:none;z-index:130;overflow:auto;background:#fff;border:1px solid var(--line-strong,#b9c8d4);border-radius:9px;box-shadow:0 12px 32px rgba(20,40,60,.22);padding:6px 4px">
      <div class="cal-vis-head" style="display:flex;gap:8px;align-items:center;padding:4px 8px 6px;border-bottom:1px solid var(--line);margin-bottom:4px;flex-wrap:wrap">
        <span style="font-size:11px;color:var(--muted)">Gilt für die ${esc(scope.label)}</span>
        <button type="button" class="btn light" style="font-size:11px;padding:3px 9px;margin-left:auto" onclick="window.__calViewPrefReset()">Alles zurücksetzen</button>
      </div>
      ${groups}
      ${scope.switches.map(sw).join('')}
    </div>
  </details>`;
}

/* Wochenabschnitte: aus den Tagessegmenten von splitMultiDay() wird je Vorkommen und Woche EIN
   Abschnitt mit erster/letzter betroffener Spalte. Ohne diesen Schritt gaebe es weiterhin ein
   Element je Tag - und damit die alte, zellenweise Zeilenvergabe. */
function calGridSegKey(e){return (e&&e.segGroup)||(e&&e.id)||''}
function calGridWeekSegments(weekCells,events){
  const colOf={};weekCells.forEach((c,i)=>{colOf[c.key]=i});
  const byKey=new Map();
  (events||[]).forEach(e=>{
    const col=colOf[toLocalInputDate(e.startAt)];
    if(col===undefined)return;
    const key=calGridSegKey(e),bar=!!e.isMultiDaySegment,cur=byKey.get(key);
    if(cur&&cur.bar===bar){
      cur.col0=Math.min(cur.col0,col);cur.col1=Math.max(cur.col1,col);
      if(e.segFirst)cur.first=true;
      if(e.segLast)cur.last=true;
      if(col<cur.anchor){cur.anchor=col;cur.e=e}
      return;
    }
    if(cur)return; // gleiche Kennung, andere Art - kann nicht vorkommen, aber nichts still ueberschreiben
    byKey.set(key,{key,e,bar,col0:col,col1:col,anchor:col,
      first:bar?!!e.segFirst:true,last:bar?!!e.segLast:true});
  });
  return Array.from(byKey.values()).map(s=>Object.assign(s,{
    span:s.col1-s.col0+1,
    // Stabile Reihenfolge bei gleicher Laenge: Einzeltermine nach Uhrzeit, Balken nach Kennung.
    sortKey:(s.bar?'':String(s.e.startAt||''))+'|'+String(s.key)
  }));
}
/* Zeilenvergabe - der eigentliche Fehlerbehebung. Sie laeuft EINMAL JE WOCHE ueber die ganze Spanne
   eines Termins statt einmal je Tageszelle: Jeder Abschnitt bekommt die erste Zeile, die ueber
   SEINE GANZE Spanne frei ist. Laengere Termine zuerst, weil sie das Bild der Woche bestimmen. */
function calGridAssignLanes(weeks,prefs){
  const carried=new Map(); // Kennung -> Zeile der Vorwoche
  weeks.forEach(week=>{
    const bars=week.segs.filter(s=>s.bar),singles=week.segs.filter(s=>!s.bar);
    const byLength=a=>a.sort((x,y)=>(y.span-x.span)||(x.col0-y.col0)||x.sortKey.localeCompare(y.sortKey));
    const busy=[];
    const free=(lane,s)=>!(busy[lane]||[]).some(o=>o.from<=s.col1&&o.to>=s.col0);
    const place=(s,lane)=>{(busy[lane]=busy[lane]||[]).push({from:s.col0,to:s.col1});s.lane=lane};
    // 1. Durchgang: was aus der Vorwoche weiterlaeuft, bleibt in seiner Zeile, wenn sie frei ist.
    byLength(bars);
    const rest=[];
    bars.forEach(s=>{
      const want=(prefs.carryLanes&&!s.first)?carried.get(s.key):undefined;
      if(want!==undefined&&free(want,s))place(s,want);else rest.push(s);
    });
    // 2. Durchgang: alles Uebrige von oben herab.
    rest.forEach(s=>{let l=0;while(!free(l,s))l++;place(s,l)});
    // Einzeltermine: entweder buendig unterhalb aller Balken (Voreinstellung, ruhige Linie quer
    // durch die Woche) oder platzsparend in die erste freie Zeile.
    const belowBars=bars.length?Math.max(...bars.map(s=>s.lane))+1:0;
    byLength(singles);
    singles.forEach(s=>{let l=prefs.alignSingles?belowBars:0;while(!free(l,s))l++;place(s,l)});
    bars.forEach(s=>{if(s.last)carried.delete(s.key);else carried.set(s.key,s.lane)});
  });
}

// Professionellere Monatsraster-Darstellung fuer die volle Kalenderansicht (Nutzerfeedback nach dem
// ersten Wochen-/Tagesansicht-Ausbau: "grob" wirkendes Design) - echtes Tabellenraster mit
// Kalenderwochen-Spalte links, Termin-Kurztiteln direkt in der Zelle (statt nur einem Punkt) und
// einer kreisfoermigen Hervorhebung des heutigen Tages, angelehnt an gängige Kalender-Apps. Die
// bestehende, kompaktere calendarMonthGridHTML() bleibt unveraendert fuer das Sidebar-Mini-Widget
// (dort ist schlicht kein Platz fuer Kalenderwochen/Terminkurztitel).
function calendarMonthGridProHTML(monthDate,events,selectedDayKey){
  const year=monthDate.getFullYear(),month=monthDate.getMonth();
  const first=new Date(year,month,1);
  const startOffset=(first.getDay()+6)%7;
  const daysInMonth=new Date(year,month+1,0).getDate();
  const prevMonthDays=new Date(year,month,0).getDate();
  const today=new Date();
  const totalCells=Math.ceil((startOffset+daysInMonth)/7)*7;
  const cells=[];
  for(let i=0;i<totalCells;i++){
    const dayOffset=i-startOffset+1;
    let cellDate,outside=false;
    if(dayOffset<1){cellDate=new Date(year,month-1,prevMonthDays+dayOffset);outside=true}
    else if(dayOffset>daysInMonth){cellDate=new Date(year,month+1,dayOffset-daysInMonth);outside=true}
    else cellDate=new Date(year,month,dayOffset);
    cells.push({date:cellDate,outside});
  }
  const prefs=calViewPrefs();
  const showCase=shouldShowCaseContext(calFullFilter);
  const laneNo=s=>prefs.laneNumbers?`<span class="calgrid-lane-no">${s.lane+1}</span>`:'';
  // Wochen bilden, je Woche die Abschnitte sammeln, DANN die Zeilen vergeben - der Packer braucht
  // alle Wochen am Stueck, weil ein mehrwoechiger Termin seine Zeile in die Folgewoche mitnimmt.
  const weeks=[];
  for(let w=0;w<cells.length/7;w++){
    const weekCells=cells.slice(w*7,w*7+7).map(c=>({...c,key:localDateKey(c.date)}));
    weeks.push({cells:weekCells,segs:calGridWeekSegments(weekCells,events)});
  }
  calGridAssignLanes(weeks,prefs);
  const weekdayLabels=['Mo','Di','Mi','Do','Fr','Sa','So'];
  const todayKey=localDateKey(today);
  const maxLanes=prefs.lanes>0?prefs.lanes:Infinity;
  let rows='';
  weeks.forEach(week=>{
    const kw=isoWeekNumber(week.cells[0].date);
    const kwMonday=week.cells[0].key;
    const visible=week.segs.filter(s=>s.lane<maxLanes);
    const hidden=week.segs.filter(s=>s.lane>=maxLanes);
    // "+N weitere" zaehlt je Spalte, was dort verborgen bleibt, und bekommt eine eigene Zeile -
    // nur dann, wenn tatsaechlich etwas verborgen ist.
    const hiddenPerCol=[0,0,0,0,0,0,0];
    hidden.forEach(s=>{for(let c=s.col0;c<=s.col1;c++)hiddenPerCol[c]++});
    const needMoreRow=hiddenPerCol.some(n=>n>0);
    const depth=Math.max(1,visible.length?Math.max(...visible.map(s=>s.lane))+1:0);
    const gridRows=`28px repeat(${depth},22px)${needMoreRow?' 20px':''} 1fr`;
    const daysHTML=week.cells.map(({date,outside,key},col)=>{
      const cls='calgrid-day'+(outside?' calgrid-outside':'')+(key===todayKey?' calgrid-today':'')
        +(key===selectedDayKey?' calgrid-selected':'')+(col===6?' calgrid-day-last':'');
      return `<div class="${cls}" style="grid-column:${col+2}" data-cal-day="${key}" onclick="window.__calendarDayClick('${key}')" ondragover="window.__calDragOverCell(event)" ondragleave="window.__calDragLeaveCell(event)" ondrop="window.__calDropOnMonthDay(event,'${key}')"><span class="calgrid-daynum">${date.getDate()}</span></div>`;
    }).join('');
    const itemsHTML=visible.map(s=>{
      const e=s.e,hex=eventHex(e),title=itemTitleWithCase(e,e.title,showCase);
      const place=`grid-column:${s.col0+2}/${s.col1+3};grid-row:${s.lane+2};`;
      if(s.bar){
        // Mehrtagestermin: EIN Element ueber alle betroffenen Spalten. Runde Kappen nur am echten
        // Anfang/Ende. Ob eine Fortsetzungswoche den Titel wiederholt, entscheidet der Nutzer.
        const cls='calgrid-bar'+(s.first?' md-first':'')+(s.last?' md-last':'');
        const label=(s.first||prefs.repeatTitle)?`${calEntryIconHTML(e)}${repeatIconHTML(e)}${esc(title)}`:'';
        return `<div class="${cls}" style="${place}${hex?`--cal-bar-color:${hex}`:''}" title="${escAttr(title)}" onclick="event.stopPropagation();window.__calendarShowEditForm('${escAttr(realItemId(e))}','${escAttr(toLocalInputDate(e.startAt))}')">${laneNo(s)}${label}</div>`;
      }
      // Einzeltermin: heller Chip in genau einer Spalte. Er liegt UEBER der Tageszelle und erbt
      // deren Klick daher nicht mehr - der Tagesklick haengt deshalb direkt am Chip.
      const draggable=!e.isRecurringInstance&&!e.isMultiDaySegment;
      const dayKey=week.cells[s.col0].key;
      return `<div class="calgrid-chip" style="${place}${hex?`--cal-bar-color:${hex};background:${hex}22;color:${hex}`:''}" title="${escAttr(title)}" draggable="${draggable}" onclick="window.__calendarShowEditForm('${escAttr(realItemId(e))}','${escAttr(toLocalInputDate(e.startAt))}')" ${draggable?`ondragstart="event.stopPropagation();window.__calDragStart(event,'${escAttr(e.id)}','${escAttr(e.startAt)}','${escAttr(e.endAt)}')"`:''}>${laneNo(s)}${calEntryIconHTML(e)}${repeatIconHTML(e)}${e.allDay?'':esc(fmtTimeDE(e.startAt))+' '}${esc(title)}</div>`;
    }).join('');
    const moreHTML=needMoreRow?hiddenPerCol.map((n,col)=>n
      ?`<div class="calgrid-more" style="grid-column:${col+2};grid-row:${depth+2}" onclick="window.__calendarDayClick('${week.cells[col].key}')">+${n} weitere</div>`
      :'').join(''):'';
    const kwHTML=prefs.weekNumbers?`<div class="calgrid-kw" onclick="window.__calendarWeekFromKw('${kwMonday}')" title="Zur Kalenderwoche ${kw} wechseln">${kw}</div>`:'';
    rows+=`<div class="calgrid-week-row" style="grid-template-rows:${gridRows}">${kwHTML}${daysHTML}${itemsHTML}${moreHTML}</div>`;
  });
  const headKW=prefs.weekNumbers?'<div class="calgrid-kw-spacer">KW</div>':'';
  return `<div class="calgrid-wrap${prefs.weekNumbers?'':' calgrid-no-kw'}"><div class="calgrid-weekday-row">${headKW}${weekdayLabels.map((w,i)=>`<div class="calgrid-weekday" style="grid-column:${i+2}">${w}</div>`).join('')}</div>${rows}</div>`;
}

function calFilterNorm(v){
  return String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
}
function calEventSearchText(e){
  return [e.title,e.description,e.location,e.onlineUrl,e.caseLabel,e.source,e.category,e.tag,Array.isArray(e.tags)?e.tags.join(' '):''].filter(Boolean).join(' ');
}
function calEventKeywords(e){
  const out=[];
  function add(v){v=String(v||'').trim();if(v&&!out.includes(v))out.push(v)}
  if(Array.isArray(e.tags))e.tags.forEach(add);
  add(e.tag);add(e.category);add(e.keyword);
  const hay=calFilterNorm(calEventSearchText(e));
  if(/\bfrist(en)?\b/.test(hay))add('Frist');
  if(/\bwiedervorlage\b/.test(hay))add('Wiedervorlage');
  return out;
}
function calEventMatchesSearch(e){
  const q=calFilterNorm(calFullSearchQuery);
  if(!q)return true;
  return calFilterNorm(calEventSearchText(e)).includes(q);
}
function calEventMatchesKeyword(e){
  const q=calFilterNorm(calFullKeywordFilter);
  if(!q)return true;
  const keywords=calFilterNorm(calEventKeywords(e).join(' '));
  const hay=calFilterNorm(calEventSearchText(e));
  return keywords.includes(q)||hay.includes(q);
}
function calEntryKind(event){
  const type=typeof event==='string'?event:event.__pseudoList||({task:'tasks',deadline:'fristen',followup:'followups'})[event.itemType]||(event.__calItemKind==='todo'?(event.category==='Frist'?'fristen':'tasks'):'events');
  return ['events','tasks','fristen','followups'].includes(type)?type:'events';
}
function calEntryTitle(event){return calEntryKind(event)==='events'?event.title:String(event.title||'').replace(/^(Aufgabe|Frist|Wiedervorlage):\s*/,'')}
function calEntryIconHTML(event){
  const type=calEntryKind(event),label={events:'Termin',tasks:'Aufgabe',fristen:'Frist',followups:'Wiedervorlage'}[type];
  const shapes={events:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 11h18"/>',tasks:'<rect x="3" y="3" width="18" height="18" rx="3"/><path d="m7 12 3 3 7-7"/>',fristen:'<path d="M5 21V3m0 1c5-4 9 4 14 0v10c-5 4-9-4-14 0"/>',followups:'<path d="M3 11a9 9 0 1 1 2.6 7.4M3 5v6h6M12 7v5l3 2"/>'};
  return `<span class="cal-entry-icon" data-cal-kind="${type}" title="${label}" aria-hidden="true"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${shapes[type]}</svg></span>`;
}
function calGroupedAgendaHTML(events){
  let last='';return events.map(event=>{const key=toLocalInputDate(event.startAt),heading=key===last?'':`<h4 class="cal-agenda-date">${esc(new Date(key+'T00:00:00').toLocaleDateString('de-DE',{weekday:'long',day:'numeric',month:'long'}))}</h4>`;last=key;return heading+calFullEventRowHTML(event)}).join('');
}
function calWeekOverviewHTML(days,events){
  const selected=localDateKey(calFullDay),today=localDateKey(new Date());
  const groups=days.map(date=>({date,key:localDateKey(date),entries:events.filter(e=>toLocalInputDate(e.startAt)===localDateKey(date))}));
  const rail=groups.map(({date,key,entries})=>`<button type="button" data-week-jump="${key}" aria-pressed="${key===selected}" aria-label="${escAttr(date.toLocaleDateString('de-DE',{weekday:'long',day:'numeric',month:'long'}))}, ${entries.length} Einträge" onclick="window.__calWeekJump('${key}')"><span>${esc(date.toLocaleDateString('de-DE',{weekday:'short'}))}</span><strong>${date.getDate()}</strong><small>${entries.length||'–'}</small></button>`).join('');
  const columns=groups.map(({date,key,entries})=>`<section class="cal-week-day${key===today?' today':''}" data-week-day="${key}" aria-label="${escAttr(date.toLocaleDateString('de-DE',{weekday:'long'}))}"><header><button type="button" onclick="window.__calDesktopDay('${key}')">${esc(date.toLocaleDateString('de-DE',{weekday:'long'}))}<strong>${esc(date.toLocaleDateString('de-DE',{day:'numeric',month:'long'}))}</strong></button></header><div class="cal-week-entries">${entries.length?entries.map(e=>`<button type="button" class="cal-week-entry cal-mobile-event" data-calendar-event="${escAttr(e.id)}" aria-label="Details: ${escAttr(e.title)}" style="--cal-mobile-event-color:${eventHex(e)||'#245d7b'}" onclick="window.__calWeekOpen('${escAttr(e.id)}')"><span class="cal-week-entry-meta">${calEntryIconHTML(e)}<time>${e.allDay?'Ganztägig':esc(fmtTimeDE(e.startAt))}</time></span><strong>${esc(calEntryTitle(e))}</strong>${e.caseLabel?`<small>${esc(e.caseLabel)}</small>`:''}</button>`).join(''):'<p class="cal-week-empty">Keine Einträge</p>'}</div></section>`).join('');
  return `<section class="cal-week-overview" aria-label="Wochenübersicht"><nav class="cal-week-jump" aria-label="Tage der Woche" style="--cal-week-days:${days.length}">${rail}</nav><p class="cal-week-hint">Seitlich wischen oder einen Wochentag wählen · Tagesname öffnet den Tag</p><div class="cal-week-scroll" tabindex="0" aria-label="Woche, horizontal scrollbar"><div class="cal-week-board" style="--cal-week-days:${days.length}">${columns}</div></div></section>`;
}
window.__calWeekJump=function(key){
  calMobileDates(key);const root=document.querySelector('.cal-week-overview'),scroll=root?.querySelector('.cal-week-scroll'),day=root?.querySelector('[data-week-day="'+key+'"]');
  if(!scroll||!day)return;scroll.scrollLeft+=day.getBoundingClientRect().left-scroll.getBoundingClientRect().left;
  root.querySelectorAll('[data-week-jump]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.weekJump===key)));
};
window.__calWeekOpen=function(id){
  const mobile=calMobileActive(),events=mobile?calMobile.events:calDesktop.events,event=events.find(e=>String(e.id)===String(id));if(!event)return;
  calMobileDates(toLocalInputDate(event.startAt));
  if(mobile){calMobile.occurrence=event;calMobile.scroll=calMobile.view.content.scrollTop}
  return window.__calendarShowEditForm(realItemId(event),toLocalInputDate(event.startAt));
};
function calSearchIconHTML(){
  return '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><line x1="16.5" y1="16.5" x2="21" y2="21"></line></svg>';
}
function calParseDateKey(v){
  const m=String(v||'').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if(!m)return null;
  const d=new Date(Number(m[1]),Number(m[2])-1,Number(m[3]));
  d.setHours(0,0,0,0);
  return localDateKey(d)===v?d:null;
}
function calNormalizeCustomRange(){
  let s=calParseDateKey(calFullAgendaCustomStart),e=calParseDateKey(calFullAgendaCustomEnd);
  if(s&&e&&s>e){
    const tmp=calFullAgendaCustomStart;
    calFullAgendaCustomStart=calFullAgendaCustomEnd;
    calFullAgendaCustomEnd=tmp;
    s=calParseDateKey(calFullAgendaCustomStart);e=calParseDateKey(calFullAgendaCustomEnd);
  }
  return {start:s,end:e};
}
function calDateLabel(d){
  return d?d.toLocaleDateString('de-DE',{day:'2-digit',month:'2-digit',year:'numeric'}):'';
}
function calAgendaScopeRange(){
  if(calFullAgendaScope==='custom'){
    const r=calNormalizeCustomRange();
    if(r.start&&r.end)return {start:r.start,end:addDays(r.end,1),label:`${calDateLabel(r.start)} – ${calDateLabel(r.end)}`};
    if(r.start)return {start:r.start,end:null,label:`ab ${calDateLabel(r.start)}`};
    if(r.end)return {start:null,end:addDays(r.end,1),label:`bis ${calDateLabel(r.end)}`};
    return {start:null,end:null,label:'Zeitraum wählen'};
  }
  if(calFullAgendaScope==='day'){
    const d=new Date(calFullDay||new Date());d.setHours(0,0,0,0);
    return {start:d,end:addDays(d,1),label:d.toLocaleDateString('de-DE',{weekday:'long',day:'2-digit',month:'2-digit',year:'numeric'})};
  }
  if(calFullAgendaScope==='year'){
    const y=(calFullMonth||new Date()).getFullYear();
    return {start:new Date(y,0,1),end:new Date(y+1,0,1),label:String(y)};
  }
  if(calFullAgendaScope==='all')return {start:null,end:null,label:'Alle Termine'};
  const m=calFullMonth||new Date();
  return {start:new Date(m.getFullYear(),m.getMonth(),1),end:new Date(m.getFullYear(),m.getMonth()+1,1),label:m.toLocaleDateString('de-DE',{month:'long',year:'numeric'})};
}
function calAgendaFilteredEvents(events){
  const r=calAgendaScopeRange();
  return (events||[]).filter(e=>{
    const s=new Date(e.startAt),en=new Date(e.endAt||e.startAt);
    if(r.start&&en<r.start)return false;
    if(r.end&&s>=r.end)return false;
    return true;
  }).sort((a,b)=>String(a.startAt).localeCompare(String(b.startAt)));
}
function calRangePickerHTML(){
  const r=calNormalizeCustomRange();
  const base=calFullRangePickerMonth||r.start||new Date();
  calFullRangePickerMonth=new Date(base.getFullYear(),base.getMonth(),1);
  const first=new Date(calFullRangePickerMonth.getFullYear(),calFullRangePickerMonth.getMonth(),1);
  const startOffset=(first.getDay()+6)%7;
  const startDate=addDays(first,-startOffset);
  const startKey=calFullAgendaCustomStart,endKey=calFullAgendaCustomEnd;
  const todayKey=localDateKey(new Date());
  const week=['Mo','Di','Mi','Do','Fr','Sa','So'];
  const cells=Array.from({length:42},(_,i)=>{
    const d=addDays(startDate,i),key=localDateKey(d);
    const outside=d.getMonth()!==calFullRangePickerMonth.getMonth();
    const inRange=startKey&&endKey&&key>=startKey&&key<=endKey;
    const cls=['cal-range-day',outside?'outside':'',key===todayKey?'today':'',inRange?'in-range':'',key===startKey?'start':'',key===endKey?'end':''].filter(Boolean).join(' ');
    return `<button type="button" class="${cls}" onclick="window.__calendarRangePickDay('${key}')">${d.getDate()}</button>`;
  }).join('');
  return `<div class="cal-range-pop">
    <div class="cal-range-mini-head"><button type="button" class="cal-nav-btn" onclick="window.__calendarRangePickerNav(-1)">‹</button><strong>${esc(calFullRangePickerMonth.toLocaleDateString('de-DE',{month:'long',year:'numeric'}))}</strong><button type="button" class="cal-nav-btn" onclick="window.__calendarRangePickerNav(1)">›</button></div>
    <div class="cal-range-mode"><button type="button" class="${calFullRangePickTarget==='start'?'active':''}" onclick="window.__calendarRangePickMode('start')">Von-Datum</button><button type="button" class="${calFullRangePickTarget==='end'?'active':''}" onclick="window.__calendarRangePickMode('end')">Bis-Datum</button></div>
    <div class="cal-range-weekdays">${week.map(w=>`<span>${w}</span>`).join('')}</div>
    <div class="cal-range-grid">${cells}</div>
    <div class="cal-range-pop-footer"><button type="button" class="cal-action-btn" onclick="window.__calendarRangeClear()">Zurücksetzen</button><button type="button" class="cal-action-btn primary" onclick="window.__calendarRangePickerToggle()">Fertig</button></div>
  </div>`;
}
function calAgendaRangeControlsHTML(){
  if(calFullAgendaScope!=='custom')return '';
  calNormalizeCustomRange();
  return `<div class="cal-range-controls">
    <label class="cal-range-field">Von <input type="date" class="cal-range-input" value="${escAttr(calFullAgendaCustomStart)}" onchange="window.__calendarAgendaDateChange('start',this.value)"></label>
    <label class="cal-range-field">Bis <input type="date" class="cal-range-input" value="${escAttr(calFullAgendaCustomEnd)}" onchange="window.__calendarAgendaDateChange('end',this.value)"></label>
    <span class="cal-range-picker-wrap"><button type="button" class="cal-action-btn" onclick="window.__calendarRangePickerToggle()">Mini-Kalender</button>${calFullRangePickerOpen?calRangePickerHTML():''}</span>
  </div>`;
}
function calendarAgendaListHTML(events){
  const prefs=calViewPrefs();
  let rows=calAgendaFilteredEvents(events);
  // "Vergangene Einträge anzeigen" schneidet tageweise ab, nicht minutengenau - ein Termin von
  // heute Morgen gehoert noch zum heutigen Tag und soll nicht mitten aus der Liste verschwinden.
  const versteckt=(()=>{
    if(prefs.agendaPast)return 0;
    const heute=localDateKey(new Date());
    const alle=rows.length;
    rows=rows.filter(e=>toLocalInputDate(e.startAt)>=heute);
    return alle-rows.length;
  })();
  const scope=calAgendaScopeRange();
  const scopeOptions=[['day','Tag'],['month','Monat'],['year','Jahr'],['all','Alle Termine'],['custom','Zeitraum']];
  const controls=`<div class="cal-agenda-controls"><div class="cal-agenda-main"><div class="cal-agenda-scope"><label for="calAgendaScope">Zeitraum</label><select id="calAgendaScope" class="cal-filter-select" onchange="window.__calendarAgendaScopeChange(this.value)">${scopeOptions.map(([v,l])=>`<option value="${v}" ${calFullAgendaScope===v?'selected':''}>${l}</option>`).join('')}</select><span>${esc(scope.label)}</span></div>${calAgendaRangeControlsHTML()}</div><span class="muted">${rows.length} Eintr${rows.length===1?'ag':'äge'}${versteckt?` · ${versteckt} vergangene ausgeblendet`:''}</span></div>`;
  if(!rows.length)return controls+`<div class="calmini-agenda-empty">Keine Termine, Aufgaben, Fristen oder Wiedervorlagen im gewählten Zeitraum.${versteckt?` (${versteckt} vergangene sind ausgeblendet.)`:''}</div>`;
  let last='';
  const list=rows.map(e=>{
    const key=toLocalInputDate(e.startAt);
    let heading='';
    if(key!==last){
      last=key;
      heading=`<h4 class="cal-agenda-date">${esc(new Date(key+'T00:00:00').toLocaleDateString('de-DE',{weekday:'long',day:'2-digit',month:'2-digit',year:'numeric'}))}</h4>`;
    }
    return heading+calFullEventRowHTML(e);
  }).join('');
  return controls+`<div class="calagenda-list calagenda-list-all${prefs.agendaCompact?' calagenda-compact':''}">${list}</div>`;
}

/* ===== Kalender: eigener mobiler Terminablauf ===== */
const calMobile={initialized:false,raw:[],events:[],searchOpen:false,types:['events','tasks','fristen','followups'],calendar:'all',grid:false,loading:false,error:'',load:0,form:null,guard:null,busy:false,occurrence:null,scroll:0,view:null};
function calMobileActive(){return !!window.__mobileUI&&(!!calMobile.form?.isConnected||(document.documentElement.classList.contains('mobile-online-active')&&!calDesktop.form?.isConnected))}
function calMobileNode(tag,cls,text){return window.__mobileUI.node(tag,cls,text)}
function calMobileMount(options){const view=window.__mobileUI.mount('calendar',window.__mobileUI.createView(options),'cal-mobile-view');calMobile.view=view;document.getElementById('modal').classList.remove('calendar-mobile-form-open');return view}
function calMobileDates(day){const d=new Date(day+'T00:00:00');if(Number.isNaN(d.getTime()))return;calFullSelectedDay=day;calFullDay=d;calFullWeekStart=mondayOf(d);calFullMonth=new Date(d.getFullYear(),d.getMonth(),1)}
function calMobileFiltered(events,filters={types:calMobile.types,calendar:calMobile.calendar,caseId:calFullFilter}){
  return events.filter(e=>itemMatchesCase(e,filters.caseId)).filter(e=>e.__calItemKind==='todo'?(calTodoVisible(e)&&calPseudoVisible(e)):calEventVisible(e)).filter(e=>filters.types.includes(e.__pseudoList||'events')).filter(e=>filters.calendar==='all'||(e.__calItemKind!=='todo'&&calItemSourceRef('event',e)===filters.calendar)).filter(calEventMatchesSearch).filter(calEventMatchesKeyword).sort((a,b)=>String(a.startAt).localeCompare(String(b.startAt)));
}
async function calMobileOpen(preselectDay){
  if(calMobile.guard?.active()||document.querySelector('[data-mobile-chat-layer]'))return;
  if(!calMobile.initialized){calMobile.initialized=true;calFullViewMode='day'}
  calFullMonth=calFullMonth||new Date();calFullWeekStart=calFullWeekStart||mondayOf(new Date());calFullDay=calFullDay||new Date();
  if(preselectDay)calMobileDates(preselectDay);
  const active=document.activeElement,focus=active?.id==='calFullSearchInput'?{start:active.selectionStart,end:active.selectionEnd}:null;
  const request=++calMobile.load;calMobile.loading=true;calMobile.error='';calMobile.form=null;calMobile.guard?.release();
  const settings=document.querySelector('#mobileOnlineSheet [data-cal-settings]')?.dataset.calSettings;
  const pending=settings&&calMobile.view?.root.isConnected?calMobile.view:calMobileRender();
  try{
    const [raw,todos]=await Promise.all([calEventsRaw({strict:true}),calTodoPseudoEvents('__all__'),loadCalConnections(),knownCaseLabels()]);
    if(request!==calMobile.load||!pending.root.isConnected||document.querySelector('[data-mobile-chat-layer]'))return;
    calMobile.raw=raw;calMobile.events=[...expandCalendarEvents(raw),...todos];autoDokuElapsedCalendarsV168(calMobile.events.filter(e=>e.__calItemKind!=='todo'));
  }catch(error){if(request===calMobile.load)calMobile.error=error.message||'Kalender konnte nicht geladen werden.'}
  finally{if(request===calMobile.load)calMobile.loading=false}
  if(request!==calMobile.load||!pending.root.isConnected||document.querySelector('[data-mobile-chat-layer]'))return;
  calMobileRender();
  if(settings&&document.querySelector('#mobileOnlineSheet [data-cal-settings]')?.dataset.calSettings===settings)calMobileSettings(settings);
  if(focus){const input=document.getElementById('calFullSearchInput');if(input){input.focus({preventScroll:true});input.setSelectionRange(focus.start,focus.end)}}
}
function calMobileRangeEvents(events,range){
  return events.filter(event=>{const start=new Date(event.startAt),end=new Date(event.endAt||event.startAt);return (!range.end||start<range.end)&&(!range.start||(end>start?end>range.start:start>=range.start))});
}
function calMobileMovePatch(event,day,time){
  const previous=new Date(event.startAt),previousEnd=new Date(event.endAt||event.startAt),start=new Date(day+'T'+(event.allDay?'00:00':time));
  if(Number.isNaN(start.getTime())||Number.isNaN(previous.getTime()))throw new Error('Bitte ein gültiges Datum und eine Uhrzeit wählen.');
  let end;
  if(event.allDay){const days=Math.max(1,Math.round((Date.UTC(previousEnd.getFullYear(),previousEnd.getMonth(),previousEnd.getDate())-Date.UTC(previous.getFullYear(),previous.getMonth(),previous.getDate()))/86400000));end=new Date(start);end.setDate(end.getDate()+days)}
  else end=new Date(start.getTime()+Math.max(0,previousEnd-previous));
  const patch={startAt:dateToLocalIso(start),endAt:dateToLocalIso(end),allDay:!!event.allDay};
  if(event.reminderAt){const reminder=new Date(event.reminderAt);if(!Number.isNaN(reminder.getTime()))patch.reminderAt=dateToLocalIso(new Date(reminder.getTime()+start.getTime()-previous.getTime()))}
  return patch;
}
function calMobileMove(event){
  const ui=window.__mobileUI,body=calMobileNode('div','mobile-module-filter'),origin=calMobile.view.root;
  body.append(calMobileNode('p','mobile-module-notice',event.recurrenceRule?'Der Beginn der gesamten Serie wird verschoben. Dauer und Abstand der Erinnerung bleiben erhalten.':'Dauer und Abstand der Erinnerung bleiben erhalten.'));
  const inputs={};for(const [id,label,type,value] of [['date','Neuer Beginn','date',toLocalInputDate(event.startAt)],['time','Neue Uhrzeit','time',toLocalInputTime(event.startAt)]]){if(event.allDay&&id==='time')continue;const field=calMobileNode('label','mobile-module-field',label),input=calMobileNode('input');input.type=type;input.value=value;input.required=true;input.setAttribute('aria-label',label);field.append(input);body.append(field);inputs[id]=input}
  ui.openFilter({title:'Termin verschieben',content:body,applyLabel:'Verschieben',onApply:async()=>{for(const input of Object.values(inputs))if(!input.reportValidity())return false;const patch=calMobileMovePatch(event,inputs.date.value,inputs.time?.value||'00:00');await calUpdate(event.id,patch);calMobileDates(inputs.date.value);if(origin.isConnected)await calMobileOpen();scheduleMiniRender()}});
}

function calMobileHeading(){
  if(calFullViewMode==='month')return calFullMonth.toLocaleDateString('de-DE',{month:'long',year:'numeric'});
  if(calFullViewMode==='week')return 'KW '+isoWeekNumber(calFullWeekStart)+' · '+calFullWeekStart.toLocaleDateString('de-DE',{day:'2-digit',month:'2-digit'})+' – '+addDays(calFullWeekStart,6).toLocaleDateString('de-DE',{day:'2-digit',month:'2-digit',year:'numeric'});
  if(calFullViewMode==='agenda')return calAgendaScopeRange().label;
  return calFullDay.toLocaleDateString('de-DE',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
}
function calMobileNavigate(delta){
  if(calFullViewMode==='month'){calFullMonth=new Date(calFullMonth.getFullYear(),calFullMonth.getMonth()+delta,1);calFullSelectedDay=localDateKey(calFullMonth);calFullDay=new Date(calFullMonth);return calMobileOpen();}
  if(calFullViewMode==='week'){calFullWeekStart=addDays(calFullWeekStart,delta*7);calFullDay=addDays(calFullDay,delta*7);calFullSelectedDay=localDateKey(calFullDay);return calMobileOpen();}
  if(calFullViewMode==='agenda')return window.__calendarAgendaNav(delta);
  calMobileDates(localDateKey(addDays(calFullDay,delta)));return calMobileOpen();
}
function calMobileRender(){
  const ui=window.__mobileUI,rows=calMobileNode('div','mobile-module-rows cal-mobile-rows'),events=calMobileFiltered(calMobile.events);
  const view=calMobileMount({kind:'list',title:'Kalender',subtitle:calFullFilter==='__all__'?'Alle Fälle':knownCaseRecordsCache.find(c=>c.id===calFullFilter)?.label||calFullFilter,body:rows,actions:[
    {label:'Kalender durchsuchen',icon:'search',iconOnly:true,onClick:()=>{calMobile.searchOpen=!calMobile.searchOpen;calMobileRender();document.getElementById('calFullSearchInput')?.focus()}},
    {label:'Kalender filtern',icon:'filter',iconOnly:true,onClick:calMobileFilterSheet},
    {label:'Weitere Kalenderaktionen',icon:'more',iconOnly:true,onClick:calMobileMore}
  ]});
  const controls=calMobileNode('div','mobile-module-controls cal-mobile-controls');view.header.after(controls);
  // Dieser bestehende Einstieg wird auch von externen Aktualisierungen und Farbauswahlen benutzt.
  const context=calMobileNode('input');context.type='hidden';context.id='calFullCaseFilter';context.value=calFullFilter;view.root.append(context);
  if(calMobile.searchOpen||calFullSearchQuery){const wrap=calMobileNode('div','mobile-module-search'),input=calMobileNode('input');input.id='calFullSearchInput';input.type='search';input.value=calFullSearchQuery;input.placeholder='Titel, Ort, Notiz oder Fall';input.setAttribute('aria-label','Kalender durchsuchen');input.oninput=()=>{calFullSearchQuery=input.value;drawRows()};wrap.append(input,ui.button({label:'Kalendersuche löschen',icon:'close',iconOnly:true,onClick:()=>{calFullSearchQuery='';input.value='';drawRows();input.focus()}}));controls.append(wrap)}
  const modes=calMobileNode('div','mobile-module-segments');for(const [mode,label] of [['day','Tag'],['week','Woche'],['month','Monat'],['agenda','Liste']]){const button=ui.button({label,onClick:()=>{if(mode==='week')calFullWeekStart=mondayOf(calFullDay);if(mode==='month'){calFullMonth=new Date(calFullDay.getFullYear(),calFullDay.getMonth(),1);calFullSelectedDay=localDateKey(calFullDay)}calFullViewMode=mode;calMobileRender()}});button.setAttribute('aria-pressed',String(mode===calFullViewMode));modes.append(button)}controls.append(modes);
  const nav=calMobileNode('div','cal-mobile-date-nav'),title=calMobileNode('strong','',calMobileHeading());nav.append(ui.button({label:'Vorheriger Zeitraum',icon:'back',iconOnly:true,disabled:calFullViewMode==='agenda'&&['all','custom'].includes(calFullAgendaScope),onClick:()=>calMobileNavigate(-1)}),title,ui.button({label:'Nächster Zeitraum',icon:'arrow',iconOnly:true,disabled:calFullViewMode==='agenda'&&['all','custom'].includes(calFullAgendaScope),onClick:()=>calMobileNavigate(1)}));controls.append(nav);
  const today=ui.button({label:'Heute',onClick:()=>{calMobileDates(localDateKey(new Date()));calMobileRender()}});today.classList.add('cal-mobile-today');nav.append(today);
  if(calFullViewMode==='day'){
    const strip=calMobileNode('div','cal-mobile-week');const start=calFullViewMode==='week'?calFullWeekStart:mondayOf(calFullDay);
    for(let i=0;i<7;i++){const date=addDays(start,i),key=localDateKey(date),button=ui.button({label:date.toLocaleDateString('de-DE',{weekday:'long',day:'numeric',month:'long'}),onClick:()=>{calMobileDates(key);calFullViewMode='day';calMobileRender()}});button.replaceChildren(calMobileNode('small','',date.toLocaleDateString('de-DE',{weekday:'short'})),calMobileNode('strong','',String(date.getDate())));button.setAttribute('aria-pressed',String(key===localDateKey(calFullDay)));strip.append(button)}controls.append(strip);
  }
  if(calFullViewMode==='agenda'){const scope=calMobileNode('div','cal-mobile-range');ui.field(scope,'Zeitraum',[['day','Tag'],['month','Monat'],['year','Jahr'],['all','Alle Termine'],['custom','Eigener Zeitraum']],calFullAgendaScope,value=>{calFullAgendaScope=value;calMobileRender()});if(calFullAgendaScope==='custom')for(const [which,label,value] of [['start','Von',calFullAgendaCustomStart],['end','Bis',calFullAgendaCustomEnd]]){const field=calMobileNode('label','mobile-module-field',label),input=calMobileNode('input');input.type='date';input.value=value||'';input.setAttribute('aria-label',label);input.onchange=()=>{if(which==='start')calFullAgendaCustomStart=input.value;else calFullAgendaCustomEnd=input.value;calNormalizeCustomRange();calMobileRender()};field.append(input);scope.append(field)}controls.append(scope)}
  if(calMobile.loading||calMobile.error){const notice=calMobileNode('div','mobile-module-notice',calMobile.loading?'Kalender wird geladen …':calMobile.error+' Bereits geladene Einträge bleiben sichtbar.');notice.setAttribute('role',calMobile.error?'alert':'status');if(calMobile.error)notice.append(ui.button({label:'Erneut laden',onClick:()=>calMobileOpen()}));controls.append(notice)}
  const filterCount=[calFullFilter!=='__all__',!!calFullKeywordFilter,calMobile.types.length!==4,calMobile.calendar!=='all',calHiddenSet().size>0].filter(Boolean).length;
  if(filterCount)controls.append(calMobileNode('small','mobile-module-count',filterCount+' Filter aktiv'));
  const count=calMobileNode('div','mobile-module-count');rows.before(count);
  function drawRows(){
    rows.replaceChildren();const filtered=calMobileFiltered(calMobile.events),prefs=calViewPrefs();let visible;
    if(calFullViewMode==='agenda')visible=calMobileRangeEvents(calAgendaFilteredEvents(filtered),calAgendaScopeRange()).filter(e=>prefs.agendaPast||toLocalInputDate(e.startAt)>=localDateKey(new Date()));
    else if(calFullViewMode==='week'){const start=localDateKey(calFullWeekStart),end=localDateKey(addDays(calFullWeekStart,7));visible=filtered.filter(e=>toLocalInputDate(e.startAt)>=start&&toLocalInputDate(e.startAt)<end&&(prefs.weekends||![0,6].includes(new Date(e.startAt).getDay())))}
    else visible=filtered.filter(e=>toLocalInputDate(e.startAt)===(calFullViewMode==='month'?calFullSelectedDay||localDateKey(calFullDay):localDateKey(calFullDay)));
    if(calFullViewMode==='month'&&!calMobile.grid)rows.append(calMobileMonth(filtered));
    if(calMobile.grid&&calFullViewMode!=='agenda'){
      const grid=calMobileNode('div','cal-mobile-planning');grid.setAttribute('aria-label','Planungsraster, horizontal scrollbar');grid.tabIndex=0;
      if(calFullViewMode==='month')grid.innerHTML=calendarMonthGridProHTML(calFullMonth,filtered,calFullSelectedDay||localDateKey(calFullDay));
      else{const days=calFullViewMode==='day'?[calFullDay]:Array.from({length:7},(_,i)=>addDays(calFullWeekStart,i)).filter(d=>prefs.weekends||![0,6].includes(d.getDay()));grid.innerHTML=calendarTimeGridHTML(days,filtered)}rows.append(grid);
    }
    count.textContent=visible.length+(visible.length===1?' Eintrag · ':' Einträge · ')+(calFullViewMode==='month'?new Date((calFullSelectedDay||localDateKey(calFullDay))+'T00:00:00').toLocaleDateString('de-DE'):calMobileHeading());
    const weekOverview=calFullViewMode==='week'&&!calMobile.grid;
    if(weekOverview){const holder=calMobileNode('div','cal-mobile-week-overview');holder.innerHTML=calWeekOverviewHTML(Array.from({length:7},(_,i)=>addDays(calFullWeekStart,i)).filter(d=>prefs.weekends||![0,6].includes(d.getDay())),visible);rows.append(holder)}
    if(!visible.length&&!weekOverview)rows.append(calMobileNode('p','mobile-module-empty','Keine Einträge für diesen Zeitraum und die gewählten Filter.'));
    let group='';for(const event of weekOverview?[]:visible){const key=toLocalInputDate(event.startAt);if(key!==group){group=key;rows.append(calMobileNode('h3','mobile-module-group',new Date(key+'T00:00:00').toLocaleDateString('de-DE',{weekday:'long',day:'numeric',month:'long'})))}rows.append(calMobileEventRow(event,prefs))}
    const target=calMobileNode('div');target.id='calFullNewForm';rows.append(target);
  }
  drawRows();
  if(calFullViewMode==='week'&&!calMobile.grid)requestAnimationFrame(()=>{if(view.root.isConnected)window.__calWeekJump(localDateKey(calFullDay))});
  const fab=ui.button({label:'Neuer Termin',icon:'plus',iconOnly:true,primary:true,disabled:calMobile.loading,onClick:()=>window.__calendarShowNewForm()});fab.classList.add('mobile-module-fab');view.root.append(fab);if(calMobile.loading)view.root.querySelectorAll('button,input').forEach(el=>el.disabled=true);return view;
}
function calMobileMonth(events){
  const ui=window.__mobileUI,month=calFullMonth,grid=calMobileNode('div','cal-mobile-month'),first=new Date(month.getFullYear(),month.getMonth(),1),start=addDays(first,-((first.getDay()+6)%7));
  for(const weekday of ['Mo','Di','Mi','Do','Fr','Sa','So'])grid.append(calMobileNode('small','',weekday));
  for(let i=0;i<42;i++){const date=addDays(start,i),key=localDateKey(date),count=events.filter(e=>toLocalInputDate(e.startAt)===key).length,b=ui.button({label:date.toLocaleDateString('de-DE',{day:'numeric',month:'long',year:'numeric'})+', '+count+(count===1?' Eintrag':' Einträge'),onClick:()=>{calFullSelectedDay=key;calFullDay=date;calMobileRender()}});b.replaceChildren(calMobileNode('strong','',String(date.getDate())),calMobileNode('small','',count?'•':''));if(key===localDateKey(new Date()))b.classList.add('today');b.dataset.calendarDay=key;b.setAttribute('aria-pressed',String(key===(calFullSelectedDay||localDateKey(calFullDay))));if(date.getMonth()!==month.getMonth())b.classList.add('outside');grid.append(b)}return grid;
}
function calMobileEventRow(event,prefs){
  const row=calMobileNode('button','mobile-module-row cal-mobile-event');row.type='button';row.dataset.calendarEvent=event.id;row.setAttribute('aria-label','Details: '+event.title);
  const time=calMobileNode('time','',event.allDay?'Ganztägig':fmtTimeDE(event.startAt));time.insertAdjacentHTML('afterbegin',calEntryIconHTML(event));if(!event.allDay)time.append(calMobileNode('small','',fmtTimeDE(event.endAt||event.startAt)));
  const copy=calMobileNode('span','mobile-module-row-copy'),color=eventHex(event);row.style.setProperty('--cal-mobile-event-color',color||'var(--mobile-fill)');
  copy.append(calMobileNode('strong','',calEntryTitle(event)),calMobileNode('small','',[event.caseLabel,event.__calItemKind==='todo'?event.category:calMobileCalendarName(event),event.isRecurringInstance||event.recurrenceRule?'Wiederkehrend':''].filter(Boolean).join(' · ')));
  if(calFullViewMode!=='agenda'||prefs.agendaMeta)copy.append(calMobileNode('small','',[event.location,event.onlineUrl,event.description?.split('\n')[0]].filter(Boolean).join(' · ')));
  row.append(time,copy);if(calFullViewMode==='agenda'&&prefs.agendaCompact)row.classList.add('compact');row.onclick=()=>{calMobile.occurrence=event;calMobile.scroll=calMobile.view.content.scrollTop;window.__calendarShowEditForm(realItemId(event))};return row;
}
async function calMobileTodoDetail(id){
  const origin=calMobile.view?.root,scroll=calMobile.view?.content.scrollTop||0;
  try{
    const [items]=await Promise.all([todoItems({strict:true}),loadCalConnections(),knownCaseLabels()]);
    if(!origin?.isConnected||document.querySelector('[data-mobile-chat-layer]'))return;
    if(!items.some(t=>t.id===id)){toast('Eintrag nicht gefunden.');return}
    todoMobile.items=items.filter(t=>['task','followup'].includes(todoItemType(t)));todoMobile.error='';
    todoMobile.returnTo=async()=>{await calMobileOpen();if(calMobile.view?.root.isConnected)calMobile.view.content.scrollTop=scroll};
    await todoMobileDetail(id);
  }catch(error){toast(error.message||'Eintrag konnte nicht geladen werden.')}
}
function calMobileCalendarName(event){const row=calSourceRows('event').find(c=>c.ref===calItemSourceRef('event',event));return row?calSourceLabel(row):'Lokaler Kalender · In dieser Software'}
function calMobileFilterSheet(){
  const ui=window.__mobileUI,body=calMobileNode('div','mobile-module-filter'),draft={caseId:calFullFilter,keyword:calFullKeywordFilter,types:[...calMobile.types],calendar:calMobile.calendar};
  ui.field(body,'Fall',[['__all__','Alle Fälle'],...knownCaseRecordsCache.map(c=>[c.id,knownCaseDisplay(c)])],draft.caseId,v=>draft.caseId=v);
  const calendars=calSourceRows('event').map(c=>[c.ref,calSourceLabel(c)]);
  ui.field(body,'Kalender',[['all','Alle Kalender und Aufgabenlisten'],...calendars],draft.calendar,v=>draft.calendar=v);
  const types=calMobileNode('fieldset','cal-mobile-type-filter');types.append(calMobileNode('legend','','Eintragsarten'));
  const choices=[['events','Termine'],['tasks','Aufgaben'],['fristen','Fristen'],['followups','Wiedervorlagen']];
  for(const [value,label] of choices){const field=calMobileNode('label'),checkbox=calMobileNode('input');checkbox.type='checkbox';checkbox.value=value;checkbox.checked=draft.types.includes(value);checkbox.onchange=()=>{draft.types=[...types.querySelectorAll('input:checked')].map(el=>el.value)};field.append(checkbox);field.insertAdjacentHTML('beforeend',calEntryIconHTML(value));field.append(calMobileNode('span','',label));types.append(field)}body.append(types);
  const field=calMobileNode('label','mobile-module-field','Schlagwort'),input=calMobileNode('input');input.value=draft.keyword;input.type='search';input.setAttribute('aria-label','Schlagwort');input.oninput=()=>draft.keyword=input.value;field.append(input);body.append(field);
  ui.openFilter({title:'Kalender filtern',content:body,applyLabel:'Anwenden',onReset:()=>{draft.caseId='__all__';draft.keyword='';draft.types=choices.map(([value])=>value);draft.calendar='all';body.querySelectorAll('select').forEach((s,i)=>s.value=i?'all':'__all__');types.querySelectorAll('input').forEach(el=>el.checked=true);input.value=''},onApply:()=>{calFullFilter=draft.caseId;calFullKeywordFilter=draft.keyword;calMobile.types=[...draft.types];calMobile.calendar=draft.calendar;calMobileRender()}});
}
function calMobileSettings(kind){
  const ui=window.__mobileUI,holder=calMobileNode('div');holder.innerHTML=kind==='view'?calViewMenuHTML(calFullViewMode):calUnifiedVisPanelHTML();
  holder.querySelector('details')?.removeAttribute('ontoggle');
  const content=holder.querySelector('.cal-vis-drop');content.className='cal-mobile-settings';content.dataset.calSettings=kind;content.removeAttribute('style');
  // Nur das Einstellungsblatt wird neu aufgebaut; der fachliche Handler speichert wie bisher.
  const current=document.querySelector('#mobileOnlineSheet .cal-mobile-settings');
  if(current&&current.dataset.calSettings===kind)current.replaceWith(content);
  else ui.openSheet(kind==='view'?'Kalenderansicht einstellen':'Kalender und Listen',body=>{body.append(content);body.classList.add('cal-mobile-settings-sheet')});
  const update=event=>{if(event.target.closest('.cal-source-settings')||event.type==='click'&&!event.target.closest('button'))return;setTimeout(()=>{if(document.querySelector('#mobileOnlineSheet .cal-mobile-settings'))calMobileSettings(kind)},0)};
  content.addEventListener('change',update);content.addEventListener('click',update);
}
function calMobileMore(){
  const ui=window.__mobileUI;ui.openSheet('Kalenderaktionen',body=>{body.classList.add('mobile-module-menu');
    body.append(ui.button({label:'Kalender und Listen anzeigen / ausblenden',onClick:()=>calMobileSettings('calendars')}),ui.button({label:calFullViewMode==='agenda'?'Listenansicht einstellen':'Planungsraster einstellen',onClick:()=>{if(calFullViewMode!=='agenda'&&!calMobile.grid){calMobile.grid=true;calMobileRender()}calMobileSettings('view')}}));
    if(calFullViewMode!=='agenda')body.append(ui.button({label:calMobile.grid?'Kompakte Agenda anzeigen':'Planungsraster anzeigen',onClick:()=>{ui.closeSheet();calMobile.grid=!calMobile.grid;calMobileRender()}}));
    body.append(ui.button({label:'Kalender neu laden',onClick:()=>{ui.closeSheet();calMobileOpen()}}));
    if(isOnline())body.append(ui.button({label:'Kalender synchronisieren',onClick:()=>{ui.closeSheet();window.__calendarDoSync()}}));
    body.append(ui.button({label:'Termine des Fallfilters als ICS exportieren',onClick:()=>{ui.closeSheet();window.__calendarExportIcs()}}));
    const label=calMobileNode('label','mobile-ui-button','ICS-Datei importieren'),input=calMobileNode('input');input.type='file';input.accept='.ics,text/calendar';input.setAttribute('aria-label','ICS-Datei importieren');input.onchange=()=>{ui.closeSheet();window.__calendarImportIcs(input)};label.append(input);body.append(label);
  });
}
async function calMobileDetail(event){
  const ui=window.__mobileUI,body=calMobileNode('div');const occurrence=calMobile.occurrence&&realItemId(calMobile.occurrence)===event.id?calMobile.occurrence:event;
  const displayEnd=event.allDay&&event.endAt?new Date(new Date(event.endAt).getTime()-1):new Date(event.endAt||event.startAt);
  body.append(calMobileNode('h2','cal-mobile-detail-title',event.title));body.querySelector('h2').insertAdjacentHTML('afterbegin',calEntryIconHTML(event));
  body.append(ui.section('Termindaten',[['Beginn',new Date(event.startAt).toLocaleString('de-DE',event.allDay?{dateStyle:'long'}:{dateStyle:'long',timeStyle:'short'})],['Ende',displayEnd.toLocaleString('de-DE',event.allDay?{dateStyle:'long'}:{dateStyle:'long',timeStyle:'short'})],['Ganztägig',event.allDay?'Ja':'Nein'],['Fall',event.caseLabel],['Kalender',calMobileCalendarName(event)],['Erinnerung',event.reminderAt?new Date(event.reminderAt).toLocaleString('de-DE',{dateStyle:'medium',timeStyle:'short'}):'Keine'],['Wiederholung',recurrenceLabel(event.recurrenceRule)||'Keine']]));
  if(event.recurrenceRule)body.prepend(calMobileNode('p','mobile-module-notice','Wiederkehrender Termin. Bearbeiten, Verschieben und Löschen gelten für die gesamte Serie.'+(occurrence!==event?' Gewähltes Vorkommen: '+toLocalInputDate(occurrence.startAt)+'.':'')));
  const place=calMobileNode('section','mobile-module-section');place.innerHTML=mapsLinkHTML(event.location)+(event.onlineUrl?'<div>'+onlineLinkHTML(event.onlineUrl)+'</div>':'');if(place.textContent)body.append(place);
  body.append(ui.section('Notiz',[['Inhalt',event.description]]));
  if(event.sourceModule||event.sourceId)body.append(ui.section('Verknüpfung',[['Ursprungsmodul',event.sourceModule],['Referenz',event.sourceRef||event.sourceId]]));
  const attachments=calMobileNode('section','mobile-module-section');attachments.append(calMobileNode('h3','','Anlagen'));const files=calMobileNode('div','','Anlagen werden geladen …');attachments.append(files);body.append(attachments);
  const view=calMobileMount({kind:'detail',title:'Termin',subtitle:calMobileCalendarName(event),onBack:()=>{calMobileRender();calMobile.view.content.scrollTop=calMobile.scroll},body,actions:[{label:'Weitere Terminaktionen',icon:'more',iconOnly:true,onClick:()=>ui.openSheet('Terminaktionen',host=>{host.classList.add('mobile-module-menu');host.append(ui.button({label:'Termin verschieben',onClick:()=>calMobileMove(event)}),ui.button({label:'Als ICS exportieren',onClick:()=>{ui.closeSheet();window.__calendarExportSingleIcs(event.id)}}),ui.button({label:event.recurrenceRule?'Gesamte Serie löschen':'Termin löschen',onClick:()=>{ui.closeSheet();calMobileDelete(event)}}))})}],footer:[{label:'Bearbeiten',primary:true,onClick:()=>window.__calendarEnterEdit(event.id)}]});
  const target=calMobileNode('div');target.id='calFullNewForm';view.root.append(target);
  try{const html=await attachmentsSectionHTML('calendar',event.id,true);if(view.root.isConnected)files.innerHTML=html}catch(error){if(view.root.isConnected)files.textContent=error.message||'Anlagen konnten nicht geladen werden.'}
}
async function calMobileDelete(event){
  if(calMobile.detailBusy)return;
  if(!confirm(event.recurrenceRule?'Dies ist ein wiederkehrender Termin – die gesamte Serie wird gelöscht. Fortfahren?':'Diesen Termin wirklich löschen?'))return;
  const origin=calMobile.view.root;calMobile.detailBusy=true;
  try{await calRemove(event.id);if(origin.isConnected)await calMobileOpen();scheduleMiniRender()}catch(error){toast(error.message||'Termin konnte nicht gelöscht werden.')}finally{calMobile.detailBusy=false}
}
function calMobilePrepareForm(){
  ++calMobile.load;calMobile.loading=false;
  if(!document.getElementById('calFullNewForm')){const body=calMobileNode('div');body.id='calFullNewForm';calMobileMount({kind:'form',title:'Termin',body})}
}
function calMobileDiscard(){
  const target=document.getElementById('calFullNewForm'),token=target?.dataset.gdpLinkedToken;
  if(token&&typeof window.__goalDecisionPlanningCancelLinkedAction==='function')window.__goalDecisionPlanningCancelLinkedAction('calendar',token);
  if(target)delete target.dataset.gdpLinkedToken;calFormPendingFiles=[];calFormEditId=null;calMobile.form=null;
}
function calMobileAdoptForm(event){
  const ui=window.__mobileUI,target=document.getElementById('calFullNewForm'),card=target?.querySelector('.cal-mform-keep');if(!card)return;
  const returnId=calFormEditId,grid=card.querySelector('.cal-form-grid'),actions=card.querySelector(':scope>.button-row');actions.remove();
  const fields=[...grid.children],sections=[['Termin',['calNewTitle','calNewCaseLabel']],['Datum und Erinnerung',['calNewStartDate','calNewStartTime','calNewEndDate','calNewEndTime','calNewAllDay','calNewReminder']],['Organisation',['calNewLocation','calNewOnlineUrl','calNewConnection','calNewCalendar','calNewColor','calNewDescription']],['Wiederholung',['calNewRecurFreq','calNewRecurDetails']]];
  const used=new Set();grid.replaceChildren();for(const [title,ids] of sections){const section=calMobileNode('section','mobile-module-section');section.append(calMobileNode('h3','',title));for(const id of ids){const field=fields.find(f=>f.id===id||f.querySelector('#'+id));if(field&&!used.has(field)){used.add(field);section.append(field)}}if(section.children.length>1)grid.append(section)}for(const field of fields)if(!used.has(field))grid.append(field);
  const attachments=card.querySelector(':scope>.review-field');if(attachments){attachments.classList.add('mobile-module-section');attachments.dataset.calMobileAttachments='true'}
  const error=calMobileNode('p','mobile-module-notice cal-mobile-error');error.id='calMobileError';error.hidden=true;error.setAttribute('role','alert');card.prepend(error);
  const back=()=>calMobile.guard.leave(()=>{calMobileDiscard();const original=calMobile.raw.find(e=>e.id===returnId);if(original)calMobileDetail(original);else calMobileOpen()});
  const view=calMobileMount({kind:'form',title:returnId?'Termin bearbeiten':'Neuer Termin',subtitle:returnId?(event.recurrenceRule?'Gesamte Serie bearbeiten':calMobileCalendarName(event)):'Noch nicht gespeichert',onBack:back,body:target,footer:[{label:'Abbrechen',onClick:back},{label:'Speichern',primary:true,onClick:()=>window.__calendarSaveForm()}]});calMobile.form=view.root;
  card.querySelectorAll('.cal-color-swatch').forEach(button=>{button.setAttribute('aria-label',button.title);button.setAttribute('aria-pressed',String(button.classList.contains('active')))});
  for(const field of card.querySelectorAll('.review-field')){const label=field.querySelector('label'),input=field.querySelector('input,select,textarea');if(label&&input?.id)label.htmlFor=input.id}
  const allDay=document.getElementById('calNewAllDay'),freq=document.getElementById('calNewRecurFreq');
  function updateRequired(){for(const id of ['calNewStartTime','calNewEndTime']){const input=document.getElementById(id);input.disabled=allDay.checked;input.required=!allDay.checked}for(const id of ['calNewRecurInterval','calNewRecurUntil'])document.getElementById(id).disabled=!freq.value}
  allDay.addEventListener('change',updateRequired);freq.addEventListener('change',updateRequired);updateRequired();
  for(const id of ['calNewTitle','calNewStartDate','calNewEndDate'])document.getElementById(id).required=true;
  document.getElementById('calNewRecurInterval').setAttribute('aria-label','Wiederholungsintervall');document.getElementById('calNewRecurUntil').setAttribute('aria-label','Wiederholung endet am');
  // Die bestehende PUT-API ändert den Speicherort nicht. Die Anzeige bewahrt dessen reale Werte.
  if(returnId)calMobileLockStorage(event);
  calMobile.guard=ui.guardForm({root:view.root,discard:calMobileDiscard,extra:()=>calFormPendingFiles.map(f=>[f.name,f.size,f.lastModified])});
  autoGrowNotiz(document.getElementById('calNewDescription'));return view;
}
function calMobileLockStorage(event){
  for(const [suffix,value] of [['Connection',event.connectionId||'local'],['Calendar',event.calendarRef||'']]){
    const input=document.getElementById('calNew'+suffix);if(!input)continue;
    if(![...input.options].some(o=>o.value===value)){const option=calMobileNode('option','',value||'Standardkalender');option.value=value;input.append(option)}
    input.value=value;input.disabled=true;input.title='Bestehender Speicherort';
    const field=input.closest('.review-field');if(!field.querySelector('.cal-mobile-storage-hint'))field.append(calMobileNode('small','mobile-module-count cal-mobile-storage-hint','Bestehender Speicherort'));
    for(const saved of [...(calMobile.disabled||[]),...(calDesktop.disabled||[])])if(saved[0]===input)saved[1]=true;
  }
}
function calMobileFormError(message){const error=document.getElementById('calMobileError');if(error){error.textContent=message;error.hidden=!message;if(message)error.scrollIntoView({block:'nearest'})}else toast(message)}
function calMobileValidForm(){
  if(calMobile.busy||calMobile.guard?.busy)return false;
  const form=calMobile.form;if(!form)return false;
  for(const el of form.querySelectorAll('input,select,textarea')){el.setCustomValidity?.('');if(!el.disabled&&!el.checkValidity()){el.reportValidity();return false}}
  const value=id=>document.getElementById(id).value,allDay=document.getElementById('calNewAllDay').checked;
  const start=value('calNewStartDate')+'T'+(allDay?'00:00':value('calNewStartTime')),end=value('calNewEndDate')+'T'+(allDay?'00:00':value('calNewEndTime'));
  if(allDay?end<start:end<=start){calMobileFormError('Das Ende muss nach dem Beginn liegen. Bei ganztägigen Terminen darf der Endtag dem Beginn entsprechen.');return false}
  if(value('calNewRecurFreq')&&value('calNewRecurUntil')&&value('calNewRecurUntil')<value('calNewStartDate')){calMobileFormError('Das Ende der Wiederholung darf nicht vor dem Terminbeginn liegen.');return false}
  calMobileFormError('');return true;
}
function calMobileBusy(on){calMobile.busy=on;if(calMobile.guard)calMobile.guard.busy=on;const root=calMobile.form;if(!root){if(!on)calMobile.disabled=[];return}root.setAttribute('aria-busy',String(on));if(on){calMobile.disabled=[...root.querySelectorAll('button,input,select,textarea')].map(el=>[el,el.disabled]);calMobile.disabled.forEach(([el])=>el.disabled=true)}else{(calMobile.disabled||[]).forEach(([el,disabled])=>el.disabled=disabled);calMobile.disabled=[]}}
async function calMobileRefreshAttachments(id){
  return planFormAttachments('calendar',id,{current:()=>calMobile.form,id:()=>calFormEditId,pending:()=>calFormPendingFiles,selector:'[data-cal-mobile-attachments]',render:(html,pending)=>'<label>Anlagen</label>'+html+(pending.length||!id?'<div id="calPendingAttachments">'+pendingAttachmentsHTML('calendar',!!id)+'</div>':'')});
}
async function calMobileAttachment(action,parentId,value){
  return planAttachmentAction('calendar',parentId,action,value,{busy:calMobile.busy,current:()=>calMobile.form,pending:()=>calFormPendingFiles,setBusy:calMobileBusy,refresh:calMobileRefreshAttachments,error:calMobileFormError});
}
async function calMobileSave(payload,linkedMeta,startDate){
  return planFormSave('calendar',payload,linkedMeta,{
    current:()=>calMobile.form,busy:()=>calMobile.busy,id:()=>calFormEditId,setId:id=>{calFormEditId=id},pending:()=>calFormPendingFiles,setBusy:calMobileBusy,error:calMobileFormError,refresh:calMobileRefreshAttachments,
    saved:(saved,wasNew)=>{if(wasNew)calMobileLockStorage(saved)},
    partial:()=>{const root=calMobile.form;root.querySelector('.mobile-ui-heading h2').textContent='Termin bearbeiten';root.querySelector('.mobile-ui-heading small').textContent='Termin gespeichert · Abschluss prüfen'},
    complete:async(saved,wasNew)=>{calMobile.guard?.release();calMobile.form=null;calFormEditId=null;calMobileDates(startDate);toast(wasNew?'Termin gespeichert.':'Termin aktualisiert.');await window.openCalendarFullView();scheduleMiniRender()}
  });
}
/* ===== Ende mobiler Kalender ===== */

/* Kalender-Arbeitsbereich: vorhandene Datenwege, einheitliche Desktop-Details und Entwurfsschutz. */
let calDesktopNarrow=window.innerWidth<=650,calDesktopResizeTimer;
window.addEventListener('resize',()=>{const narrow=window.innerWidth<=650;if(narrow===calDesktopNarrow)return;calDesktopNarrow=narrow;clearTimeout(calDesktopResizeTimer);calDesktopResizeTimer=setTimeout(()=>{if(calDesktopActive()&&!document.querySelector('.cal-workspace.has-drawer'))window.openCalendarFullView()},120)});
const calDesktop={load:0,detailLoad:0,todoId:null,events:[],form:null,busy:false,snapshot:'',origin:null,pending:null,list:false,sideMonth:null};
function calDesktopActive(){return !!document.querySelector('#modal:not(.hidden) .cal-workspace')&&!calMobileActive()}
function calDesktopSnapshot(){return JSON.stringify([...calDesktop.form?.querySelectorAll('input,select,textarea')||[]].map(el=>[el.id,el.type==='checkbox'?el.checked:el.type==='file'?'':el.value]).concat([(calDesktop.todoId?todoFormPendingFiles:calFormPendingFiles).map(f=>[f.name,f.size,f.lastModified])]))}
function calDesktopDiscard(){calMobileDiscard();todoFormPendingFiles=[];todoFormEditId=null;calDesktop.form=null;calDesktop.pending=null}
function calDesktopLeave(proceed){
  if(calDesktop.busy){toast('Bitte den Speichervorgang abwarten.');return false}
  if(calDesktop.form?.isConnected&&calDesktopSnapshot()!==calDesktop.snapshot){
    calDesktop.pending=proceed;const note=document.getElementById('calDiscard');note.hidden=false;note.querySelector('button').focus();return false;
  }
  calDesktopDiscard();proceed();return true;
}
window.__calDesktopDiscard=function(discard){const proceed=calDesktop.pending;calDesktop.pending=null;document.getElementById('calDiscard').hidden=true;if(discard){calDesktopDiscard();proceed?.()}else (document.getElementById('calNewTitle')||document.getElementById('todoNewTitle'))?.focus()};
window.__calDesktopClose=function(){return calDesktopLeave(()=>{const drawer=document.getElementById('calFullNewForm');if(drawer){drawer.replaceChildren();drawer.hidden=true}calDesktop.todoId=null;calDesktop.restoreScroll=calDesktop.returnScroll;window.openCalendarFullView();document.querySelector('.cal-workspace')?.classList.remove('has-drawer');for(const n of document.querySelectorAll('.cal-workspace>.cal-work-head,.cal-workspace>.cal-layout'))n.inert=false;if(calDesktop.origin?.isConnected)calDesktop.origin.focus();else document.querySelector('.cal-create')?.focus()})};
function calDesktopDrawer(title,subtitle=''){
  clearTimeout(calDesktopResizeTimer);++calDesktop.load;
  document.querySelectorAll('.cal-sidebar details,.cal-main-head details').forEach(menu=>menu.open=false);
  const drawer=document.getElementById('calFullNewForm');if(!drawer)return;
  if(drawer.hidden){calDesktop.origin=document.activeElement;calDesktop.returnScroll={main:document.querySelector('.cal-main>.modal-scroll')?.scrollTop||0,time:document.getElementById('calTimeScroll')?.scrollTop||0}}
  drawer.hidden=false;drawer.setAttribute('role','dialog');drawer.setAttribute('aria-modal','true');drawer.setAttribute('aria-labelledby','calDrawerHeading');
  const header=document.createElement('header');header.className='cal-drawer-head';header.innerHTML=`<div><h3 id="calDrawerHeading">${calEntryIconHTML(title.startsWith('Frist')?'fristen':title.startsWith('Wiedervorlage')?'followups':title.startsWith('Aufgabe')?'tasks':'events')}${esc(title)}</h3><p>${esc(subtitle)}</p></div><button type="button" class="cal-icon-btn" aria-label="Terminbereich schließen" onclick="window.__calDesktopClose()">×</button>`;
  drawer.prepend(header);const note=document.createElement('div');note.id='calDiscard';note.className='cal-discard';note.hidden=true;note.setAttribute('role','alert');note.innerHTML='<strong>Änderungen verwerfen?</strong><p>Die noch nicht gespeicherten Eingaben gehen verloren.</p><div class="button-row"><button type="button" class="btn" onclick="window.__calDesktopDiscard(false)">Weiter bearbeiten</button><button type="button" class="btn secondary" onclick="window.__calDesktopDiscard(true)">Änderungen verwerfen</button></div>';header.after(note);
  document.querySelector('.cal-workspace')?.classList.add('has-drawer');for(const n of document.querySelectorAll('.cal-workspace>.cal-work-head,.cal-workspace>.cal-layout'))n.inert=true;
  drawer.querySelectorAll('.review-field').forEach(field=>{const label=field.querySelector('label'),input=field.querySelector('input,select,textarea');if(label&&input?.id)label.htmlFor=input.id});
  drawer.querySelectorAll('.cal-color-swatch').forEach(b=>{b.setAttribute('aria-label',b.title);b.setAttribute('aria-pressed',String(b.classList.contains('active')))});
  drawer.querySelector('button')?.focus({preventScroll:true});
  if(!window.closeModal.__calDesktopGuard){const previous=window.closeModal;const close=function(){if(calDesktopActive()&&calDesktop.form?.isConnected)return calDesktopLeave(()=>previous.apply(this,arguments));return previous.apply(this,arguments)};close.__calDesktopGuard=true;window.closeModal=close}
}
window.addEventListener('beforeunload',event=>{if(calDesktopActive()&&calDesktop.form?.isConnected&&(calDesktop.busy||calDesktopSnapshot()!==calDesktop.snapshot)){event.preventDefault();event.returnValue=''}});
document.addEventListener('keydown',event=>{
  if(!calDesktopActive())return;
  const drawer=document.getElementById('calFullNewForm');if(!drawer||drawer.hidden)return;
  if(event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();window.__calDesktopClose()}
  if(event.key==='Tab'){const items=[...drawer.querySelectorAll('button,input,select,textarea,a[href]')].filter(n=>!n.disabled&&n.tabIndex!==-1&&n.getClientRects().length);const first=items[0],last=items.at(-1);if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus()}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus()}}
  if(event.key==='Enter'&&!event.isComposing&&event.target.matches('input:not([type]),input[type=text],input[type=url]')&&calDesktop.form){event.preventDefault();if(calDesktop.todoId)window.__todoSaveForm();else window.__calendarSaveForm()}
},true);
function calDesktopForm(event){
  const target=document.getElementById('calFullNewForm'),card=target.querySelector('.cal-mform-keep'),grid=card.querySelector('.cal-form-grid');
  const fields=[...grid.children],used=new Set();grid.replaceChildren();
  for(const [title,ids] of [['Termin',['calNewTitle','calNewCaseLabel']],['Datum und Erinnerung',['calNewStartDate','calNewStartTime','calNewEndDate','calNewEndTime','calNewAllDay','calNewReminder']],['Kalender und Farbe',['calNewConnection','calNewCalendar','calNewColor']],['Ort und Notiz',['calNewLocation','calNewOnlineUrl','calNewDescription']],['Wiederholung',['calNewRecurFreq','calNewRecurDetails']]]){
    const section=document.createElement('section');section.className='cal-form-section';section.innerHTML=`<h4>${title}</h4>`;for(const id of ids){const field=fields.find(f=>f.id===id||f.querySelector('#'+id));if(field&&!used.has(field)){section.append(field);used.add(field)}}if(section.children.length>1)grid.append(section);
  }
  fields.filter(f=>!used.has(f)).forEach(f=>grid.append(f));card.querySelector(':scope>.review-field').dataset.calDesktopAttachments='true';
  const actions=card.querySelector(':scope>.button-row');actions.classList.add('cal-drawer-actions');actions.lastElementChild.setAttribute('onclick','window.__calDesktopClose()');
  const error=document.createElement('p');error.id='calDesktopError';error.className='cal-form-error';error.hidden=true;error.setAttribute('role','alert');card.prepend(error);
  for(const id of ['Title','StartDate','EndDate'])document.getElementById('calNew'+id).required=true;
  const allDay=document.getElementById('calNewAllDay'),freq=document.getElementById('calNewRecurFreq');
  const update=()=>{for(const id of ['StartTime','EndTime']){const el=document.getElementById('calNew'+id);el.disabled=allDay.checked;el.required=!allDay.checked}for(const id of ['RecurInterval','RecurUntil'])document.getElementById('calNew'+id).disabled=!freq.value};allDay.addEventListener('change',update);freq.addEventListener('change',update);update();
  document.getElementById('calNewRecurInterval').setAttribute('aria-label','Wiederholungsintervall');document.getElementById('calNewRecurUntil').setAttribute('aria-label','Wiederholung endet am');
  calDesktopDrawer(calFormEditId?'Termin bearbeiten':'Neuer Termin',event.recurrenceRule?'Änderungen gelten für die gesamte Serie':calFormEditId?calMobileCalendarName(event):'Noch nicht gespeichert');
  if(calFormEditId)calMobileLockStorage(event);
  calDesktop.form=target;calDesktop.snapshot=calDesktopSnapshot();autoGrowNotiz(document.getElementById('calNewDescription'));document.getElementById('calNewTitle').focus({preventScroll:true});
}
function calDesktopError(message){const el=document.getElementById('calDesktopError');if(el){el.textContent=message;el.hidden=!message;if(message)el.scrollIntoView({block:'nearest'})}else toast(message)}
function calDesktopValid(){
  if(calDesktop.busy||!calDesktop.form?.isConnected)return false;
  for(const el of calDesktop.form.querySelectorAll('input,select,textarea'))if(!el.disabled&&!el.checkValidity()){el.reportValidity();return false}
  const value=id=>document.getElementById('calNew'+id).value,allDay=document.getElementById('calNewAllDay').checked;
  const start=value('StartDate')+'T'+(allDay?'00:00':value('StartTime')),end=value('EndDate')+'T'+(allDay?'00:00':value('EndTime'));
  if(allDay?end<start:end<=start){calDesktopError('Das Ende muss nach dem Beginn liegen. Ganztägige Termine dürfen am selben Tag beginnen und enden.');return false}
  if(value('RecurFreq')&&value('RecurUntil')&&value('RecurUntil')<value('StartDate')){calDesktopError('Das Ende der Wiederholung darf nicht vor dem Terminbeginn liegen.');return false}calDesktopError('');return true;
}
function calDesktopBusy(on){calDesktop.busy=on;const root=calDesktop.form;if(!root)return;root.setAttribute('aria-busy',String(on));if(on){calDesktop.disabled=[...root.querySelectorAll('button,input,select,textarea')].map(el=>[el,el.disabled]);calDesktop.disabled.forEach(([el])=>el.disabled=true)}else{(calDesktop.disabled||[]).forEach(([el,disabled])=>el.disabled=disabled);calDesktop.disabled=[]}}
async function calDesktopRefreshAttachments(id){
  const kind=calDesktop.todoId?'todo':'calendar';
  return planFormAttachments(kind,id,{current:()=>(calDesktop.todoId?'todo':'calendar')===kind?calDesktop.form:null,id:()=>kind==='todo'?todoFormEditId:calFormEditId,pending:()=>kind==='todo'?todoFormPendingFiles:calFormPendingFiles,selector:'[data-cal-desktop-attachments]',render:(html,pending)=>'<label>Anlagen</label>'+html+(pending.length||!id?'<div id="'+(kind==='todo'?'todo':'cal')+'PendingAttachments">'+pendingAttachmentsHTML(kind,!!id)+'</div>':'')});
}
async function calDesktopAttachment(action,id,value){
  const kind=calDesktop.todoId?'todo':'calendar';
  return planAttachmentAction(kind,id,action,value,{busy:calDesktop.busy,current:()=>calDesktop.form,pending:()=>kind==='todo'?todoFormPendingFiles:calFormPendingFiles,setBusy:calDesktopBusy,refresh:calDesktopRefreshAttachments,error:calDesktopError});
}
async function calDesktopSave(payload,linkedMeta,startDate){
  return planFormSave('calendar',payload,linkedMeta,{
    current:()=>calDesktop.form,busy:()=>calDesktop.busy,id:()=>calFormEditId,setId:id=>{calFormEditId=id},pending:()=>calFormPendingFiles,setBusy:calDesktopBusy,error:calDesktopError,refresh:calDesktopRefreshAttachments,
    saved:(saved,wasNew)=>{if(wasNew)calMobileLockStorage(saved)},partial:()=>{document.getElementById('calDrawerHeading').textContent='Termin bearbeiten'},
    complete:async(saved,wasNew)=>{calDesktop.form=null;calFormEditId=null;calMobileDates(startDate);toast(wasNew?'Termin gespeichert.':'Termin aktualisiert.');await window.openCalendarFullView();scheduleMiniRender()}
  });
}
window.__calDesktopMove=async function(id){
  const event=(await calEventsRaw()).find(e=>e.id===id);if(!event)return;const target=document.getElementById('calFullNewForm');target.innerHTML=`<div class="cal-move"><p>${event.recurrenceRule?'Der Beginn der gesamten Serie wird verschoben. ':''}Dauer und Abstand der Erinnerung bleiben erhalten.</p><label>Neuer Beginn<input id="calMoveDate" type="date" required value="${escAttr(toLocalInputDate(event.startAt))}"></label>${event.allDay?'':`<label>Neue Uhrzeit<input id="calMoveTime" type="time" required value="${escAttr(toLocalInputTime(event.startAt))}"></label>`}<p role="alert" id="calDesktopError" hidden></p><div class="cal-drawer-actions"><button type="button" class="btn" id="calMoveApply">Verschieben</button><button type="button" class="btn secondary" onclick="window.__calendarShowEditForm('${escAttr(id)}')">Abbrechen</button></div></div>`;calDesktopDrawer('Termin verschieben',event.title);calDesktop.form=target;calDesktop.snapshot=calDesktopSnapshot();document.getElementById('calMoveApply').onclick=async()=>{for(const input of target.querySelectorAll('input'))if(!input.reportValidity())return;const day=document.getElementById('calMoveDate').value;calDesktopBusy(true);try{await calUpdate(id,calMobileMovePatch(event,day,document.getElementById('calMoveTime')?.value||'00:00'));calDesktop.form=null;calMobileDates(day);await window.openCalendarFullView();scheduleMiniRender()}catch(error){calDesktopError(error.message||'Verschieben fehlgeschlagen.')}finally{calDesktopBusy(false)}};
};
// Kalender-Aufgaben öffnen den ursprünglichen Datensatz; Formular und Statusfortschaltung bleiben geteilt.
async function calDesktopTodoDetail(id){
  clearTimeout(calDesktopResizeTimer);++calDesktop.load;
  const target=document.getElementById('calFullNewForm'),request=++calDesktop.detailLoad;
  try{const t=(await todoItems({strict:true})).find(t=>t.id===id);if(!target?.isConnected||request!==calDesktop.detailLoad)return;if(!t){toast('Eintrag nicht gefunden.');return}
    const files=await attachmentsSectionHTML('todo',id,true);if(!target.isConnected||request!==calDesktop.detailLoad)return;
    calDesktop.todoId=id;calDesktop.form=null;
    const kind=todoPseudoKind(t).label;
    target.innerHTML=`<div class="card"><h4>${esc(t.title)}</h4>${[['Status',t.done?'Erledigt':'Offen'],['Fall',itemCaseLabel(t)],['Fällig am',t.dueAt?fmtDateDE(t.dueAt):'Ohne Termin'],['Priorität',({high:'Hoch',normal:'Normal',low:'Niedrig'})[t.priority]||'Normal'],['Wiederholung',recurrenceLabel(t.recurrenceRule)],['Ursprung',[t.sourceModule,t.sourceRef||t.sourceId].filter(Boolean).join(' · ')],['Notiz',t.description]].filter(([,v])=>v).map(([label,value])=>`<div class="review-field"><label>${label}</label><div style="white-space:pre-wrap">${esc(value)}</div></div>`).join('')}<div class="review-field"><label>Anlagen</label>${files}</div><div class="cal-drawer-actions cal-detail-actions"><button type="button" class="btn" onclick="window.__todoShowEditForm('${escAttr(id)}')">Bearbeiten</button><button type="button" class="btn secondary" onclick="window.__todoFullToggle('${escAttr(id)}',${!t.done})">${t.done?'Wieder öffnen':'Erledigen'}</button><button type="button" class="btn light" onclick="window.__todoExportSingleIcs('${escAttr(id)}')">Als ICS exportieren</button><button type="button" class="btn danger" onclick="window.__todoFullDelete('${escAttr(id)}')">Löschen</button><button type="button" class="btn secondary" onclick="window.__calDesktopClose()">Zum Kalender</button></div></div>`;
    calDesktopDrawer(kind,t.recurrenceRule?'Beim Erledigen wird die nächste Fälligkeit berechnet.':'Aus der Aufgabenverwaltung');
  }catch(error){toast(error.message||'Eintrag konnte nicht geladen werden.')}
}
async function calDesktopTodoEdit(id){
  if(calDesktop.form?.isConnected)return calDesktopLeave(()=>calDesktopTodoEdit(id));
  const target=document.getElementById('calFullNewForm'),t=(await todoItems({strict:true})).find(t=>t.id===id);if(!target?.isConnected||!t)return;
  calDesktop.todoId=id;todoFormEditId=id;todoFormPendingFiles=[];target.innerHTML='<div id="todoFullNewForm"></div>';await renderTodoForm(t);
  if(!target.isConnected)return;calDesktopDrawer(todoPseudoKind(t).label+' bearbeiten','Änderungen am ursprünglichen Eintrag');
  target.querySelector('.todo-editor-actions').classList.add('cal-drawer-actions');target.querySelector('.todo-editor').classList.add('cal-todo-editor');
  const error=document.createElement('p');error.id='calDesktopError';error.className='cal-form-error';error.hidden=true;error.setAttribute('role','alert');target.querySelector('.todo-editor').prepend(error);
  target.querySelector('.todo-editor>.review-field').dataset.calDesktopAttachments='true';
  for(const id of ['todoNewConnection','todoNewCalendar']){const field=document.getElementById(id);if(field){field.disabled=true;field.title='Bestehender Speicherort'}}
  calDesktop.form=target;calDesktop.snapshot=calDesktopSnapshot();document.getElementById('todoNewTitle').focus({preventScroll:true});
}
async function calDesktopTodoSave(payload){
  if(calDesktop.busy||!calDesktop.form)return;for(const el of calDesktop.form.querySelectorAll('input,select,textarea'))if(!el.disabled&&!el.checkValidity()){el.reportValidity();return}
  return planFormSave('todo',payload,null,{
    current:()=>calDesktop.form,busy:()=>calDesktop.busy,id:()=>todoFormEditId,setId:id=>{todoFormEditId=id},pending:()=>todoFormPendingFiles,setBusy:calDesktopBusy,error:calDesktopError,refresh:calDesktopRefreshAttachments,
    complete:async saved=>{calDesktop.form=null;todoFormEditId=null;await calDesktopTodoDetail(saved.id);scheduleMiniRender()}
  });
}

function calDesktopMiniHTML(events,month=calDesktop.sideMonth||calFullMonth){
  const first=new Date(month.getFullYear(),month.getMonth(),1),start=addDays(first,-((first.getDay()+6)%7));
  return `<section class="cal-side-month"><div><strong>${esc(month.toLocaleDateString('de-DE',{month:'long',year:'numeric'}))}</strong><button type="button" class="cal-icon-btn" aria-label="Mini-Kalender: vorheriger Monat" onclick="window.__calSideMonth(-1)">‹</button><button type="button" class="cal-icon-btn" aria-label="Mini-Kalender: nächster Monat" onclick="window.__calSideMonth(1)">›</button></div><div class="cal-side-days">${['Mo','Di','Mi','Do','Fr','Sa','So'].map(d=>`<span>${d}</span>`).join('')}${Array.from({length:42},(_,i)=>{const date=addDays(start,i),key=localDateKey(date),count=events.filter(e=>toLocalInputDate(e.startAt)===key).length;return `<button type="button" class="${date.getMonth()!==month.getMonth()?'outside ':''}${key===localDateKey(new Date())?'today':''}" aria-pressed="${key===(calFullSelectedDay||localDateKey(calFullDay))}" aria-label="${escAttr(date.toLocaleDateString('de-DE',{day:'numeric',month:'long',year:'numeric'}))}${count?', '+count+(count===1?' Eintrag':' Einträge'):''}" onclick="window.__calSelectDate('${key}')">${date.getDate()}<i>${count?'•':''}</i></button>`}).join('')}</div></section>`;
}
window.__calSideMonth=function(delta){const d=calDesktop.sideMonth||calFullMonth;calDesktop.sideMonth=new Date(d.getFullYear(),d.getMonth()+delta,1);document.querySelector('.cal-side-month').outerHTML=calDesktopMiniHTML(calDesktop.events)};
window.__calSelectDate=function(day){calMobileDates(day);calDesktop.sideMonth=null;return window.openCalendarFullView()};
window.__calDesktopDay=function(day){calMobileDates(day);calFullViewMode='day';return window.openCalendarFullView()};
window.__calDesktopLayout=function(){if(window.innerWidth<=650){calDesktop.forceGrid=!calDesktop.forceGrid;calDesktop.list=false}else calDesktop.list=!calDesktop.list;return window.openCalendarFullView()};
window.__calDesktopTypes=function(input){calMobile.types=input.checked?[...new Set([...calMobile.types,input.value])]:calMobile.types.filter(t=>t!==input.value);return window.openCalendarFullView()};
window.__calClearFilter=function(kind,value){if(kind==='search')calFullSearchQuery='';if(kind==='keyword')calFullKeywordFilter='';if(kind==='case')calFullFilter='__all__';if(kind==='types')calMobile.types=['events','tasks','fristen','followups'];if(kind==='calendar')calMobile.calendar='all';if(kind==='hidden'){const set=calHiddenSet();set.delete(value);calSaveHidden(set)}return window.openCalendarFullView()};
function calDesktopSidebarHTML(events){
  const calendars=calSourceRows('event');
  return `<aside class="cal-sidebar" aria-label="Kalender und Filter"><h3>Mein Kalender</h3><div class="cal-side-search"><label class="cal-side-field" for="calFullKeywordFilter">Schlagwort</label><input id="calFullKeywordFilter" type="search" value="${escAttr(calFullKeywordFilter)}" placeholder="Schlagwort filtern" oninput="window.__calendarKeywordFilterChange(this.value)"></div><label class="cal-side-field" for="calFullCaseFilter">Fall auswählen</label><select id="calFullCaseFilter" class="cal-filter-select" onchange="window.__calendarFilterChange(this.value)"><option value="__all__">Alle Fälle</option>${knownCaseRecordsCache.map(c=>`<option value="${escAttr(c.id)}" ${calFullFilter===c.id?'selected':''}>${esc(knownCaseDisplay(c))}</option>`).join('')}</select>${calDesktopMiniHTML(events)}<section><h4>Meine Kalender</h4>${calendars.map(c=>`<label class="cal-side-check"><input type="checkbox" data-kind="event" data-ref="${escAttr(c.ref)}" ${calIsHidden('event',c.ref)||calSourceRowDisabled(c)?'':'checked'} ${calSourceRowDisabled(c)?'disabled':''} onchange="window.__calVisToggle(this)"><i style="background:${escAttr(calColorFor('event',c.ref))}"></i><span>${calSourceCopyHTML(c)}</span></label>`).join('')}${calUnifiedVisPanelHTML()}</section><section><h4>Eintragsarten</h4>${[['events','Termine',''],['tasks','Aufgaben','✓'],['fristen','Fristen','⚑'],['followups','Wiedervorlagen','↶']].map(([kind,label,icon])=>`<label class="cal-side-check"><input type="checkbox" value="${kind}" ${calMobile.types.includes(kind)?'checked':''} onchange="window.__calDesktopTypes(this)">${calEntryIconHTML(kind)}<span>${label}</span></label>`).join('')}${calVisPanelHTML('task')}</section><p class="cal-side-note">${window.__demoModus?'Demo-Modus · Änderungen nur in dieser Sitzung':isOnline()?'Mit Online-Speicher verbunden':'Lokaler Kalender'}</p></aside>`;
}
function calDesktopChipsHTML(){
  const chips=[];const add=(text,kind,value='')=>chips.push(`<button type="button" class="cal-filter-chip" onclick="window.__calClearFilter('${kind}',this.dataset.value)" data-value="${escAttr(value)}" aria-label="${escAttr(text)}: Filter entfernen">${esc(text)} <span aria-hidden="true">×</span></button>`);
  if(calFullFilter!=='__all__')add(knownCaseRecordsCache.find(c=>c.id===calFullFilter)?.label||calFullFilter,'case');if(calFullKeywordFilter)add('Schlagwort: '+calFullKeywordFilter,'keyword');if(calFullSearchQuery)add('Suche: '+calFullSearchQuery,'search');if(calMobile.types.length!==4)add('Eintragsarten eingeschränkt','types');if(calMobile.calendar!=='all')add('Kalender eingeschränkt','calendar');
  for(const key of calHiddenSet()){const [kind,...rest]=key.split('::'),ref=rest.join('::');const name=kind==='pseudo'?({tasks:'Aufgaben',fristen:'Fristen',followups:'Wiedervorlagen'}[ref]||ref):(()=>{const row=[...calSourceRows('event'),...calSourceRows('task')].find(r=>r.kind===kind&&r.ref===ref);return row?calSourceLabel(row):ref||'In dieser Software'})();add(name+' ausgeblendet','hidden',key)}return chips.length?'<div class="cal-filter-chips">'+chips.join('')+'</div>':'';
}
function calDesktopPolish(){
  const root=document.querySelector('.cal-workspace');if(!root)return;
  root.querySelectorAll('.cal-vis-row').forEach(row=>{const checkbox=row.querySelector('input[type=checkbox]');if(checkbox&&!checkbox.hasAttribute('aria-label'))checkbox.setAttribute('aria-label',row.querySelector('.cal-vis-label')?.textContent||'Kalender anzeigen')});
  const summary=root.querySelector('.cal-sidebar [data-kind=event]>summary');if(summary)summary.textContent='Kalender & Farben';
  for(const el of root.querySelectorAll('.calgrid-chip,.calgrid-bar,.calgrid-more,.calgrid-kw,.calgrid-daycell,.caltime-event,.caltime-allday-chip,.calagenda-card')){el.tabIndex=0;el.setAttribute('role','button');el.onkeydown=event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();el.click()}}}
}

/* ===== Vollständiger Kalender (im gemeinsamen #modal) - Monats-/Wochen-/Tagesansicht ===== */
window.openCalendarFullView=async function(preselectDay){
  if(calDesktop.form?.isConnected||calMobile.guard?.active()||calDragInfo||calMoveBusy)return;
  calDesktop.todoId=null;
  if(calMobileActive())return calMobileOpen(preselectDay);
  const request=++calDesktop.load,previousRoot=document.querySelector('.cal-workspace');
  const sidebarState=__calVisPanelOpen&&previousRoot?{top:previousRoot.querySelector('.cal-sidebar')?.scrollTop||0,open:previousRoot.classList.contains('side-open')}:null;
  await loadCalConnections(); // Speicherort-Auswahl fuers Formular (Online-Verbindungen), lokal No-Op
  calFullMonth=calFullMonth||new Date();
  calFullWeekStart=calFullWeekStart||mondayOf(new Date());
  calFullDay=calFullDay||new Date();
  // Bei jedem vollstaendigen Neu-Rendern verwaist eine evtl. aufgeklappte Akkordeon-Karte (deren
  // Detail-Inhalt wurde nicht mit neu aufgebaut) - lieber wieder eingeklappt starten als eine leer
  // wirkende "aufgeklappte" Karte zu zeigen.
  calFullExpandedEventId=null;
  if(preselectDay)calMobileDates(preselectDay);
  const activeId=document.activeElement&&document.activeElement.id;
  const caseLabels=await knownCaseLabels();
  calMobile.initialized=true;
  document.getElementById('modalTitle').textContent='Kalender';
  let loadError='';
  try{const [raw,todos]=await Promise.all([calEventsRaw({strict:true}),calTodoPseudoEvents('__all__')]);if(request!==calDesktop.load)return;calDesktop.events=[...expandCalendarEvents(raw),...todos];autoDokuElapsedCalendarsV168(calDesktop.events.filter(e=>e.__calItemKind!=='todo'))}catch(error){loadError=error.message||'Kalender konnte nicht geladen werden.'}
  if(request!==calDesktop.load||calDesktop.form?.isConnected||(previousRoot&&!previousRoot.isConnected))return;
  const events=calMobileFiltered(calDesktop.events);
  const viewLabels={month:'Monat',week:'Woche',day:'Tag',agenda:'Liste'};
  let title='',navPrev='',navNext='',bodyHTML='';
  // Die gewaehlte Ansicht ueberlebt das Schliessen des Dialogs. Scheitert ihr Aufbau, blieb der
  // Kalender deshalb DAUERHAFT unbenutzbar - jedes weitere Oeffnen lief in denselben Zweig und
  // brach ab, bevor das Modal ueberhaupt sichtbar wurde. Der Aufbau faellt hier hoerbar auf die
  // Monatsansicht zurueck, statt die Ausnahme nach oben durchzureichen.
  const baueAnsicht=(modus)=>{
  if(modus==='week'){
    navPrev="window.__calendarWeekNav(-1)";navNext="window.__calendarWeekNav(1)";
    // Wochenenden lassen sich ausblenden (Ansichts-Einstellung). Der Titel nennt weiterhin die
    // VOLLE Woche samt KW - die Woche schrumpft nicht, nur ihre Darstellung. Deshalb wird er aus
    // wholeWeek gebildet und nicht aus der gefilterten Liste: sonst greift er bei ausgeblendetem
    // Wochenende auf einen siebten Tag zu, den es nicht mehr gibt.
    const wholeWeek=Array.from({length:7},(_,i)=>addDays(calFullWeekStart,i));
    const days=wholeWeek.filter(d=>calViewPrefs().weekends||(d.getDay()!==0&&d.getDay()!==6));
    title=`${wholeWeek[0].toLocaleDateString('de-DE',{day:'2-digit',month:'2-digit'})} – ${wholeWeek[6].toLocaleDateString('de-DE',{day:'2-digit',month:'2-digit',year:'numeric'})} · KW ${isoWeekNumber(wholeWeek[0])}${days.length<7?' · Mo–Fr':''}`;
    bodyHTML=`${calendarTimeGridHTML(days,events)}<div id="calFullNewForm"></div>`;
  }else if(modus==='day'){
    navPrev="window.__calendarDayNav(-1)";navNext="window.__calendarDayNav(1)";
    title=calFullDay.toLocaleDateString('de-DE',{weekday:'long',day:'2-digit',month:'2-digit',year:'numeric'});
    bodyHTML=`${calendarTimeGridHTML([calFullDay],events)}<div id="calFullNewForm"></div>`;
  }else if(modus==='agenda'){
    navPrev=(calFullAgendaScope==='all'||calFullAgendaScope==='custom')?'':"window.__calendarAgendaNav(-1)";
    navNext=(calFullAgendaScope==='all'||calFullAgendaScope==='custom')?'':"window.__calendarAgendaNav(1)";
    const range=calAgendaScopeRange();
    title=`Liste · ${range.label}`;
    bodyHTML=`<div id="calFullNewForm"></div>${calendarAgendaListHTML(events)}`;
  }else{
    navPrev="window.__calendarMonthNav(-1)";navNext="window.__calendarMonthNav(1)";
    title=calFullMonth.toLocaleDateString('de-DE',{month:'long',year:'numeric'});
    const grid=calendarMonthGridProHTML(calFullMonth,events,calFullSelectedDay||localDateKey(new Date()));
    const dayKey=calFullSelectedDay||localDateKey(new Date());
    const dayEvents=events.filter(e=>toLocalInputDate(e.startAt)===dayKey).sort((a,b)=>String(a.startAt).localeCompare(String(b.startAt)));
    const dayLabel=(()=>{try{return new Date(dayKey+'T00:00:00').toLocaleDateString('de-DE',{weekday:'long',day:'2-digit',month:'2-digit',year:'numeric'})}catch(_e){return dayKey}})();
    bodyHTML=`${calDesktopMiniHTML(events,calFullMonth).replace('cal-side-month','cal-compact-month')}${grid}<div id="calFullNewForm"></div><h4 class="cal-sub-heading">${esc(dayLabel)}</h4><div id="calFullDayList" class="calagenda-list">${dayEvents.length?dayEvents.map(e=>calFullEventRowHTML(e)).join(''):'<div class="calmini-agenda-empty">Keine Termine, Aufgaben, Fristen oder Wiedervorlagen an diesem Tag.</div>'}</div>`;
  }
  };
  try{
    baueAnsicht(calFullViewMode);
  }catch(err){
    console.error('Kalenderansicht konnte nicht aufgebaut werden:',err);
    calFullViewMode='month';
    title='';navPrev='';navNext='';bodyHTML='';
    baueAnsicht('month');
    try{toast('Diese Kalenderansicht konnte nicht aufgebaut werden — zurück zur Monatsansicht.')}catch(_e){}
  }
  // Die Ansichtslogik bleibt dieselbe; gemeinsame Navigation und Seitenleiste rahmen sie ein.
  const viewSwitchHTML=`<div class="cal-view-switch" aria-label="Kalenderansicht">${['day','week','month','agenda'].map(m=>`<button type="button" class="${calFullViewMode===m?'active':''}" aria-pressed="${calFullViewMode===m}" onclick="window.__calendarSetView('${m}')">${viewLabels[m]}</button>`).join('')}</div>`;
  const days=calFullViewMode==='week'?Array.from({length:7},(_,i)=>addDays(calFullWeekStart,i)).filter(d=>calViewPrefs().weekends||![0,6].includes(d.getDay())):calFullViewMode==='day'?[calFullDay]:[];
  let visible=calFullViewMode==='agenda'?calAgendaFilteredEvents(events).filter(e=>calViewPrefs().agendaPast||toLocalInputDate(e.startAt)>=localDateKey(new Date())):days.length?events.filter(e=>days.some(d=>localDateKey(d)===toLocalInputDate(e.startAt))):events.filter(e=>toLocalInputDate(e.startAt).slice(0,7)===localDateKey(calFullMonth).slice(0,7));
  const weekend=calFullViewMode==='week'&&!calViewPrefs().weekends?events.filter(e=>[5,6].some(i=>toLocalInputDate(e.startAt)===localDateKey(addDays(calFullWeekStart,i)))).length:0;
  const useAgenda=calDesktop.list||(window.innerWidth<=650&&!calDesktop.forceGrid);
  if(useAgenda&&calFullViewMode==='week'&&!calDesktop.list)bodyHTML=calWeekOverviewHTML(days,visible);
  else if(useAgenda&&['week','day'].includes(calFullViewMode)){bodyHTML='<div class="calagenda-list cal-day-agenda">'+(visible.length?calGroupedAgendaHTML(visible):'<p class="calmini-agenda-empty">Keine Einträge im gewählten Zeitraum.</p>')+'</div>'}
  bodyHTML=bodyHTML.replaceAll('<div id="calFullNewForm"></div>','');
  document.getElementById('modalBody').innerHTML=`<section class="cal-workspace" aria-label="Kalender">
    <header class="cal-work-head"><div><h2>Kalender</h2><p>Termine, Aufgaben und Fristen im Blick</p></div><div class="cal-head-actions"><button type="button" class="cal-icon-btn cal-sidebar-toggle" aria-label="Kalenderfilter anzeigen" onclick="this.closest('.cal-workspace').classList.toggle('side-open')">☰</button><button type="button" class="cal-create" onclick="window.__calendarShowNewForm()">+ Neuer Termin</button><button type="button" class="cal-icon-btn" aria-label="Kalender schließen" onclick="window.closeModal()">×</button></div></header>
    <div class="cal-layout">${calDesktopSidebarHTML(calDesktop.events)}<main class="cal-main"><div class="cal-main-head">
      <div class="cal-toolbar cal-toolbar-main"><div class="cal-toolbar-left"><button type="button" class="cal-today-btn" onclick="window.__calendarGoToday()">Heute</button><button type="button" class="cal-nav-btn" ${navPrev?`onclick="${navPrev}"`:'disabled'} aria-label="Vorheriger Zeitraum">‹</button><button type="button" class="cal-nav-btn" ${navNext?`onclick="${navNext}"`:'disabled'} aria-label="Nächster Zeitraum">›</button><span class="cal-title">${esc(title)}</span></div>${viewSwitchHTML}</div>
      <div class="cal-search-tools"><label class="cal-search-wrap">${calSearchIconHTML()}<input type="search" id="calFullSearchInput" class="cal-search-input" aria-label="Kalender durchsuchen" placeholder="Titel, Ort, Notiz oder Fall suchen" value="${escAttr(calFullSearchQuery)}" oninput="window.__calendarSearchChange(this.value)"></label>${calViewMenuHTML(calFullViewMode)}<details class="cal-tools"><summary class="cal-action-btn">Werkzeuge</summary><div class="cal-tools-menu"><button type="button" onclick="window.openCalendarFullView()">Neu laden</button>${['day','week'].includes(calFullViewMode)?`<button type="button" onclick="window.__calDesktopLayout()">${useAgenda?'Planungsraster anzeigen':'Agenda anzeigen'}</button>`:''}<label>ICS importieren<input type="file" accept=".ics" hidden onchange="window.__calendarImportIcs(this)"></label><button type="button" onclick="window.__calendarExportIcs()">ICS exportieren</button>${isOnline()?'<button type="button" onclick="window.__calendarDoSync()">Kalender synchronisieren</button>':''}</div></details></div>
      ${calDesktopChipsHTML()}${loadError?`<div role="alert" class="cal-form-error">${esc(loadError)} Bereits geladene Einträge bleiben sichtbar. <button type="button" onclick="window.openCalendarFullView()">Erneut laden</button></div>`:''}
    </div><div class="modal-scroll">${bodyHTML}</div><footer class="cal-status"><span>${visible.length} ${visible.length===1?'Eintrag':'Einträge'}${weekend?` · <button type="button" onclick="window.__calViewPrefSet('weekends',true)">${weekend} am Wochenende ausgeblendet</button>`:''}</span><span>${['day','week'].includes(calFullViewMode)&&!useAgenda?'Ziehen: Tag und Uhrzeit · 15-Minuten-Raster':'Ziehen: Datum verschieben'} · Klick für Details</span></footer></main></div><aside id="calFullNewForm" hidden></aside></section>`;
  calDesktopPolish();
  if(calDragNotice)calDragMessage(calDragNotice.text,calDragNotice.error);
  document.getElementById('modal').classList.remove('hidden');
  if(document.querySelector('.cal-workspace .cal-week-overview'))window.__calWeekJump(localDateKey(calFullDay));
  if(activeId==='calFullSearchInput'||activeId==='calFullKeywordFilter'){
    const inp=document.getElementById(activeId);
    if(inp)setTimeout(()=>{try{inp.focus({preventScroll:true});inp.setSelectionRange(inp.value.length,inp.value.length)}catch(_e){}},30);
  }
  if(sidebarState){const root=document.querySelector('.cal-workspace');root.classList.toggle('side-open',sidebarState.open);root.querySelector('.cal-sidebar').scrollTop=sidebarState.top}
  if(window.__calVisReposition)window.__calVisReposition();
  const scroller=document.getElementById('calTimeScroll');
  if(scroller){
    // 7 Uhr sichtbar machen - aber nur, soweit das Zeitfenster ueberhaupt frueher beginnt.
    scroller.scrollTop=Math.max(0,7-calTimeWindow([],[]).from)*calHourHeight();
    // Root Cause (Nutzerfeedback "Linien verschoben zwischen Tag und Uhrzeit"): nur .caltime-scroll
    // bekommt einen echten vertikalen Scrollbalken (24-Stunden-Raster ist hoeher als die sichtbare
    // max-height) - dieser frisst dort Breite weg, wodurch die Tagesspalten im Raster schmaler
    // wurden als die Tagesspalten in Kopf-/Ganztaegig-Zeile daneben. Rein CSS-basiert nicht loesbar,
    // da die Balkenbreite je nach Betriebssystem/Browser variiert (auf macOS mit ueberlagerten
    // Scrollbalken oft 0px). Balkenbreite messen und als rechtes Padding auch in Kopf-/Ganztaegig-
    // Zeile reservieren, damit alle drei Reihen exakt dieselbe nutzbare Breite fuer die Tagesspalten
    // haben.
    const timeScrollbar=scroller.offsetWidth-scroller.clientWidth;
    const headerRowEl=document.getElementById('calTimeHeaderRow');
    const alldayRowEl=document.getElementById('calTimeAlldayRow');
    const allDayScrollbar=alldayRowEl?alldayRowEl.offsetWidth-alldayRowEl.clientWidth:0;
    const scrollbar=Math.max(timeScrollbar,allDayScrollbar);
    if(headerRowEl)headerRowEl.style.paddingRight=scrollbar+'px';
    if(alldayRowEl)alldayRowEl.style.paddingRight=(scrollbar-allDayScrollbar)+'px';
    scroller.style.paddingRight=(scrollbar-timeScrollbar)+'px';
  }
  if(calDesktop.restoreScroll){const saved=calDesktop.restoreScroll;calDesktop.restoreScroll=null;document.querySelector('.cal-main>.modal-scroll').scrollTop=saved.main;if(scroller)scroller.scrollTop=saved.time;if(saved.allDay!=null&&document.getElementById('calTimeAlldayRow'))document.getElementById('calTimeAlldayRow').scrollTop=saved.allDay}
};

// Nutzerfeedback: die Terminliste unter der Monatsansicht wirkte "nicht uebersichtlich genug" -
// echte Karten statt loser Zeilen, Uhrzeit klar links abgesetzt, Ort/Online-Link als kompakte
// Meta-Zeile darunter. Die ganze Karte ist klickbar (oeffnet die Ansicht, siehe
// __calendarShowEditForm). Nutzerfeedback (zweite Runde): "Loeschen" gehoert ausschliesslich in
// die Detailansicht (renderCalendarView), nicht auf jede Karte hier - daher hier keine eigene
// Aktion mehr, kein event.stopPropagation() mehr noetig.
function calFullEventRowHTML(e){
  const showCase=shouldShowCaseContext(calFullFilter);
  // Zusatzzeilen (Ort, Online-Link, erste Beschreibungszeile) sind abschaltbar - sie sind hilfreich,
  // machen die Liste bei vielen Eintraegen aber unruhig. Der Fallbezug bleibt immer stehen, er ist
  // kein Beiwerk, sondern sagt, WORUM es geht.
  const zusatz=typeof calFullViewMode==='undefined'||calFullViewMode==='agenda'?calViewPrefs().agendaMeta:true;
  if(e&&e.__calItemKind==='todo'){
    const id=realItemId(e);
    const hex=eventHex(e);
    const label=e.category==='Frist'?'Frist':e.__pseudoList==='followups'?'Wiedervorlage':'Aufgabe';
    return `<div class="calagenda-card" data-event-id="${escAttr(id)}" ${hex?`style="border-left:4px solid ${hex}"`:''} onclick="window.__calendarShowEditForm('${escAttr(id)}','${escAttr(toLocalInputDate(e.startAt))}')">
      <div class="calagenda-time"${hex?` style="color:${hex}"`:''}>${calEntryIconHTML(e)}<span>${esc(label).replace('Wiedervorlage','Wieder&shy;vorlage')}</span></div>
      <div class="calagenda-body">
        ${showCase&&itemCaseLabel(e)?`<div class="calagenda-case">${caseContextChipHTML(e)}</div>`:''}
        <div class="calagenda-title">${repeatIconHTML(e)}${esc(calEntryTitle(e))}</div>
        ${zusatz&&e.description?`<div class="calagenda-meta">${esc(String(e.description).split('\n')[0]).slice(0,160)}</div>`:''}
      </div>
      <div class="calagenda-chevron">↗</div>
    </div>`;
  }
  const draggable=!e.isRecurringInstance&&!e.isMultiDaySegment;
  const metaParts=[mapsLinkHTML(e.location).trim(),onlineLinkHTML(e.onlineUrl).trim()].filter(Boolean);
  const hex=eventHex(e);
  const id=realItemId(e);
  const expanded=calFullExpandedEventId===id;
  return `<div class="calagenda-card${expanded?' expanded':''}" data-event-id="${escAttr(id)}" draggable="${draggable}" ${hex?`style="border-left:4px solid ${hex}"`:''} ${draggable?`ondragstart="event.stopPropagation();window.__calDragStart(event,'${escAttr(e.id)}','${escAttr(e.startAt)}','${escAttr(e.endAt)}')"`:''} onclick="window.__calendarToggleAgendaDetail('${escAttr(id)}','${escAttr(toLocalInputDate(e.startAt))}')">
    <div class="calagenda-time"${hex?` style="color:${hex}"`:''}>${calEntryIconHTML(e)}<span>${e.allDay?'Ganztägig':esc(fmtTimeDE(e.startAt))}</span></div>
    <div class="calagenda-body">
      ${showCase&&itemCaseLabel(e)?`<div class="calagenda-case">${caseContextChipHTML(e)}</div>`:''}
      <div class="calagenda-title">${repeatIconHTML(e)}${esc(calEntryTitle(e))}</div>
      ${zusatz&&metaParts.length?`<div class="calagenda-meta">${metaParts.join('')}</div>`:''}
    </div>
    <div class="calagenda-chevron">${expanded?'▾':'▸'}</div>
  </div><div class="calagenda-detail" id="calagendaDetail-${escAttr(id)}"></div>`;
}

// Zeitraster fuer Wochen-/Tagesansicht (RFC-lose Eigenbau-Umsetzung, keine externe Kalender-
// Bibliothek noetig) - "days" ist ein Array von Date-Objekten (7 fuer die Woche, 1 fuer den Tag).
// Ganztaegige Termine erscheinen in einer eigenen Zeile oberhalb des Stundenrasters, zeitgebundene
// Termine als absolut positionierte Karten (top/height aus Uhrzeit/Dauer berechnet).
function calendarTimeGridHTML(days,events){
  const today=new Date();
  const byDay={};
  days.forEach(d=>{byDay[localDateKey(d)]={allDay:[],timed:[]}});
  events.forEach(e=>{
    const k=toLocalInputDate(e.startAt);
    if(!byDay[k])return;
    (e.allDay?byDay[k].allDay:byDay[k].timed).push(e);
  });
  const dayKeys=days.map(localDateKey);
  const headerRow=days.map(d=>{
    const isToday=localDateKey(d)===localDateKey(today);
    return `<button type="button" onclick="window.__calDesktopDay('${localDateKey(d)}')" class="caltime-daycol-header${isToday?' caltime-today':''}"><span>${esc(d.toLocaleDateString('de-DE',{weekday:'short'}))}</span><strong>${d.getDate()}</strong></button>`;
  }).join('');
  // Ganztags-Zeile: dieselbe Rechnung wie im Monatsraster. Sie war hier mit demselben Fehler
  // behaftet - jede Tagesspalte stapelte ihre eigenen Segmente, weshalb ein Balken eine Zeile
  // hochrutschte, sobald der Nachbartermin endete. Jetzt ist die Zeile ein Grid, ein Mehrtages-
  // termin EIN Element ueber mehrere Spalten, und die Zeile wird einmal fuer den ganzen sichtbaren
  // Ausschnitt vergeben.
  const prefs=calViewPrefs();
  const showCase=shouldShowCaseContext(calFullFilter);
  const alldayCells=days.map(d=>({date:d,key:localDateKey(d)}));
  const alldayEvents=[];
  alldayCells.forEach(c=>{(byDay[c.key].allDay||[]).forEach(e=>alldayEvents.push(e))});
  const alldayWeek={cells:alldayCells,segs:calGridWeekSegments(alldayCells,alldayEvents)};
  calGridAssignLanes([alldayWeek],prefs);
  const alldayDepth=Math.max(1,alldayWeek.segs.length?Math.max(...alldayWeek.segs.map(s=>s.lane))+1:0);
  const alldayCols=alldayCells.map((c,col)=>
    `<div class="caltime-allday-col" style="grid-column:${col+2}" data-day="${c.key}" ondragover="window.__calDragOverCell(event)" ondragleave="window.__calDragLeaveCell(event)" ondrop="window.__calDropOnMonthDay(event,'${c.key}')"></div>`).join('');
  const alldayItems=alldayWeek.segs.map(s=>{
    const e=s.e,hex=eventHex(e),title=itemTitleWithCase(e,e.title,showCase);
    const place=`grid-column:${s.col0+2}/${s.col1+3};grid-row:${s.lane+1};`;
    if(s.bar){
      // Der sichtbare Ausschnitt erhaelt eigene Kappen, ohne einen falschen Terminanfang zu suggerieren.
      const cls='caltime-allday-chip md-bar'+(s.first?' md-first':'')+(s.last?' md-last':'');
      const label=(s.first||prefs.repeatTitle)?`${calEntryIconHTML(e)}${repeatIconHTML(e)}${esc(title)}`:'';
      return `<div class="${cls}" style="${place}cursor:pointer${hex?`;--cal-bar-color:${hex};background:${hex}22;color:${hex}`:''}" onclick="window.__calendarShowEditForm('${escAttr(realItemId(e))}','${escAttr(toLocalInputDate(e.startAt))}')" title="${escAttr(title)}">${label}</div>`;
    }
    const draggable=!e.isRecurringInstance&&!e.isMultiDaySegment;
    return `<div class="caltime-allday-chip" style="${place}cursor:pointer${hex?`;--cal-bar-color:${hex};background:${hex}22;color:${hex}`:''}" draggable="${draggable}" ${draggable?`ondragstart="window.__calDragStart(event,'${escAttr(e.id)}','${escAttr(e.startAt)}','${escAttr(e.endAt)}')"`:''} onclick="window.__calendarShowEditForm('${escAttr(realItemId(e))}','${escAttr(toLocalInputDate(e.startAt))}')" title="${escAttr(title)}">${calEntryIconHTML(e)}${repeatIconHTML(e)}${esc(title)}</div>`;
  }).join('');
  // Zeitfenster und Stundenhoehe kommen aus den Ansichts-Einstellungen. Das Fenster ist eine
  // Untergrenze - calTimeWindow() zieht es auf, wenn ein Termin frueher beginnt oder spaeter endet.
  const win=calTimeWindow(days,events);
  const H=calHourHeight();
  const gutter=Array.from({length:win.span},(_,i)=>`<div class="caltime-hour-label" style="height:${H}px">${String(win.from+i).padStart(2,'0')}:00</div>`).join('');
  const dayCols=days.map(d=>{
    const k=localDateKey(d);
    const ordered=[...(byDay[k].timed||[])].sort((a,b)=>new Date(a.startAt)-new Date(b.startAt)||new Date(b.endAt)-new Date(a.endAt));
    const layout=[];let group=[],ends=[],groupEnd=0;
    const flush=()=>{group.forEach(slot=>layout.push({...slot,columns:ends.length}));group=[];ends=[];groupEnd=0};
    for(const e of ordered){const start=+new Date(e.startAt),end=Math.max(+new Date(e.endAt||e.startAt),start+20/H*3600000);if(group.length&&start>=groupEnd)flush();let lane=ends.findIndex(t=>t<=start);if(lane<0)lane=ends.length;ends[lane]=end;groupEnd=Math.max(groupEnd,end);group.push({e,lane})}flush();
    const blocks=layout.map(({e,lane,columns})=>{
      const s=new Date(e.startAt),en=new Date(e.endAt||e.startAt);
      const top=(s.getHours()+s.getMinutes()/60-win.from)*H;
      const durH=Math.max(0.34,(en-s)/3600000);
      const height=Math.max(18,durH*H-2);
      const draggable=!e.isRecurringInstance&&!e.isMultiDaySegment;
      const hex=eventHex(e);
      const title=itemTitleWithCase(e,e.title,shouldShowCaseContext(calFullFilter));
      const size=height<38?'short':height<68?'medium':'long';
      const context=e.caseLabel||e.category||'';
      return `<div class="caltime-event ${size}" data-event-id="${escAttr(realItemId(e))}" draggable="${draggable}" ${draggable?`ondragstart="window.__calDragStart(event,'${escAttr(e.id)}','${escAttr(e.startAt)}','${escAttr(e.endAt)}')"`:''} onclick="window.__calendarShowEditForm('${escAttr(realItemId(e))}','${escAttr(toLocalInputDate(e.startAt))}')" style="top:${top}px;height:${height}px;left:calc(${lane/columns*100}% + 3px);width:calc(${100/columns}% - 6px);cursor:pointer;--cal-event-color:${hex||'#245d7b'};background:${hex||'#245d7b'}" title="${escAttr(fmtTimeDE(e.startAt)+'–'+fmtTimeDE(e.endAt)+' · '+title)}"><span class="caltime-event-time">${esc(fmtTimeDE(e.startAt))}${height<38?'':'–'+esc(fmtTimeDE(e.endAt))}</span><span class="caltime-event-title">${calEntryIconHTML(e)}${repeatIconHTML(e)}${esc(e.title)}</span>${context?`<span class="caltime-event-case">${esc(context)}</span>`:''}</div>`;
    }).join('');
    const now=localDateKey(today)===k&&today.getHours()>=win.from&&today.getHours()<win.to?`<div class="caltime-now" aria-hidden="true" style="top:${(today.getHours()+today.getMinutes()/60-win.from)*H}px"></div>`:'';
    return `<div class="caltime-daycol" data-day="${k}" ondragover="window.__calDragOverColumn(event)" ondragleave="window.__calDragLeaveColumn(event)" ondrop="window.__calDropOnColumn(event,'${k}')">${blocks}${now}</div>`;
  }).join('');
  // Spaltenraster fuer Kopf, Ganztags-Zeile und Stundenraster gemeinsam - so bleiben sie buendig,
  // auch wenn die Wochenansicht auf fuenf Tage verkuerzt ist.
  const cols=`grid-template-columns:44px repeat(${days.length},minmax(0,1fr))`;
  return `<div class="caltime-wrap" style="--caltime-hour:${H}px;--caltime-from:${win.from}">
    <div class="caltime-header-row" id="calTimeHeaderRow" style="${cols}"><div class="caltime-gutter-spacer"></div>${headerRow}</div>
    <div class="caltime-allday-row" id="calTimeAlldayRow" tabindex="0" aria-label="Ganztägige Einträge" style="${cols};grid-template-rows:repeat(${alldayDepth},36px) 1fr"><div class="caltime-gutter-spacer" style="grid-column:1;grid-row:1/-1;font-size:9px;line-height:1.2;color:var(--muted);display:flex;align-items:center;justify-content:center;text-align:center;padding:2px">Ganztägig</div>${alldayCols}${alldayItems}</div>
    <div class="caltime-scroll" id="calTimeScroll"><div class="caltime-body" style="${cols};height:${win.span*H}px"><div class="caltime-gutter">${gutter}</div>${dayCols}</div></div>
  </div>`;
}

window.__calendarFilterChange=function(v){calFullFilter=v;return window.openCalendarFullView()};
window.__calendarToggleSearch=function(){
  const inp=document.getElementById('calFullSearchInput');
  if(inp)try{inp.focus({preventScroll:true})}catch(_e){inp.focus()}
  return false;
};
window.__calendarSearchChange=function(v){
  calFullSearchQuery=v||'';
  if(calFullSearchTimer)clearTimeout(calFullSearchTimer);
  calFullSearchTimer=setTimeout(()=>window.openCalendarFullView(),160);
};
window.__calendarKeywordFilterChange=function(v){
  calFullKeywordFilter=v||'';
  if(calFullSearchTimer)clearTimeout(calFullSearchTimer);
  calFullSearchTimer=setTimeout(()=>window.openCalendarFullView(),160);
};
window.__calendarMonthNav=function(delta){calMobileDates(localDateKey(new Date(calFullMonth.getFullYear(),calFullMonth.getMonth()+delta,1)));calDesktop.sideMonth=null;return window.openCalendarFullView()};
window.__calendarSetView=function(mode){if(!['month','week','day','agenda'].includes(mode))return;calFullViewMode=mode;return window.openCalendarFullView()};
window.__calendarWeekNav=function(delta){calMobileDates(localDateKey(addDays(calFullDay,delta*7)));calDesktop.sideMonth=null;return window.openCalendarFullView()};
window.__calendarDayNav=function(delta){calMobileDates(localDateKey(addDays(calFullDay,delta)));calDesktop.sideMonth=null;return window.openCalendarFullView()};
window.__calendarAgendaScopeChange=function(v){
  const next=v||'month';
  if(next==='custom'&&calFullAgendaScope!=='custom'){
    const prev=calAgendaScopeRange();
    const fallback=new Date();
    const start=prev.start||new Date(fallback.getFullYear(),fallback.getMonth(),1);
    const endExclusive=prev.end||new Date(fallback.getFullYear(),fallback.getMonth()+1,1);
    calFullAgendaCustomStart=calFullAgendaCustomStart||localDateKey(start);
    calFullAgendaCustomEnd=calFullAgendaCustomEnd||localDateKey(addDays(endExclusive,-1));
    calFullRangePickerMonth=calParseDateKey(calFullAgendaCustomStart)||start;
    calFullRangePickerOpen=false;
  }
  calFullAgendaScope=next;
  return window.openCalendarFullView();
};
window.__calendarAgendaNav=function(delta){
  if(calFullAgendaScope==='day')calFullDay=addDays(calFullDay||new Date(),delta);
  else if(calFullAgendaScope==='year')calFullMonth=new Date((calFullMonth||new Date()).getFullYear()+delta,0,1);
  else if(calFullAgendaScope==='month')calFullMonth=new Date((calFullMonth||new Date()).getFullYear(),(calFullMonth||new Date()).getMonth()+delta,1);
  return window.openCalendarFullView();
};
window.__calendarAgendaDateChange=function(which,value){
  calFullAgendaScope='custom';
  if(which==='end')calFullAgendaCustomEnd=value||'';else calFullAgendaCustomStart=value||'';
  calNormalizeCustomRange();
  const pivot=calParseDateKey(which==='end'?calFullAgendaCustomEnd:calFullAgendaCustomStart)||calParseDateKey(calFullAgendaCustomStart)||calParseDateKey(calFullAgendaCustomEnd);
  if(pivot)calFullRangePickerMonth=pivot;
  calFullRangePickerOpen=false;
  return window.openCalendarFullView();
};
window.__calendarRangePickerToggle=function(){
  calFullRangePickerOpen=!calFullRangePickerOpen;
  return window.openCalendarFullView();
};
window.__calendarRangePickMode=function(which){
  calFullRangePickTarget=which==='end'?'end':'start';
  calFullRangePickerOpen=true;
  return window.openCalendarFullView();
};
window.__calendarRangePickerNav=function(delta){
  const base=calFullRangePickerMonth||calParseDateKey(calFullAgendaCustomStart)||new Date();
  calFullRangePickerMonth=new Date(base.getFullYear(),base.getMonth()+delta,1);
  calFullRangePickerOpen=true;
  return window.openCalendarFullView();
};
window.__calendarRangePickDay=function(dateKey){
  calFullAgendaScope='custom';
  if(calFullRangePickTarget==='end'){
    calFullAgendaCustomEnd=dateKey;
    calFullRangePickTarget='start';
  }else{
    calFullAgendaCustomStart=dateKey;
    if(!calFullAgendaCustomEnd||dateKey>calFullAgendaCustomEnd)calFullAgendaCustomEnd=dateKey;
    calFullRangePickTarget='end';
  }
  calNormalizeCustomRange();
  const d=calParseDateKey(dateKey);
  if(d)calFullRangePickerMonth=d;
  calFullRangePickerOpen=true;
  return window.openCalendarFullView();
};
window.__calendarRangeClear=function(){
  calFullAgendaScope='custom';
  calFullAgendaCustomStart='';
  calFullAgendaCustomEnd='';
  calFullRangePickerMonth=new Date();
  calFullRangePickTarget='start';
  calFullRangePickerOpen=true;
  return window.openCalendarFullView();
};

// Ein gemeinsamer Ablegeweg fuer Datum und Zeit: Vorschau und Speicherung verwenden dieselbe
// Berechnung. Aufgaben/Fristen/Wiedervorlagen werden in ihrer eigenen Aufgabenablage verschoben.
let calMoveBusy=false,calDragNotice=null,calDragSuppressClickUntil=0;
function calDragMessage(text,error=false){
  calDragNotice={text,error};
  const head=document.querySelector('.cal-main-head');if(!head)return;
  let message=head.querySelector('.cal-drag-message');
  if(!message){message=document.createElement('div');message.className='cal-drag-message';head.appendChild(message)}
  message.classList.toggle('is-error',error);message.setAttribute('role',error?'alert':'status');message.textContent=text;
}
function calDragCleanup(){
  calDragInfo=null;document.documentElement.classList.remove('cal-dragging');
  document.querySelectorAll('.cal-drag-source').forEach(el=>el.classList.remove('cal-drag-source'));
  document.querySelectorAll('.cal-dragover,.caltime-dragover').forEach(el=>el.classList.remove('cal-dragover','caltime-dragover'));
  document.querySelectorAll('.caltime-drop-ghost').forEach(el=>el.remove());
}
function calDragTarget(col,clientY,info){
  const H=calTimeGridHourPx(col),from=calTimeGridFromHour(col);
  const offset=(Number(clientY)-col.getBoundingClientRect().top)/H*60-(info.grabMinutes||0);
  const minutes=Math.max(from*60,Math.min(23*60+45,Math.round((from*60+offset)/15)*15));
  const time=String(Math.floor(minutes/60)).padStart(2,'0')+':'+String(minutes%60).padStart(2,'0');
  return {time,top:(minutes/60-from)*H,height:Math.max(24,(info.durationMs||3600000)/3600000*H-2)};
}
window.__calDragStart=function(ev,id,startAt,endAt){
  if(calMoveBusy){ev.preventDefault();return}
  calDragCleanup();
  const source=ev.currentTarget?.closest?.('[draggable]')||ev.target?.closest?.('[draggable]');
  const timed=source?.classList.contains('caltime-event');
  const durationMs=Math.max(0,new Date(endAt||startAt)-new Date(startAt))||15*60000;
  // Die Greifposition relativ zum Beginn merken; ein Griff in die Mitte verschiebt die Uhrzeit
  // beim waagerechten Ziehen nicht. Die Angabe in Minuten funktioniert auch bei anderer Zoomstufe.
  const grabMinutes=timed?Math.max(0,(ev.clientY-source.getBoundingClientRect().top)/calTimeGridHourPx(source)*60):0;
  const todo=String(id).startsWith('todo:'),allDay=calDesktop.events.find(e=>String(e.id)===String(id))?.allDay;
  calDragInfo={id:String(id),durationMs:allDay&&!todo?3600000:durationMs,grabMinutes,todo};
  if(ev.dataTransfer){ev.dataTransfer.effectAllowed='move';ev.dataTransfer.setData('text/plain',String(id))}
  ++calDesktop.load; // Einen bereits laufenden Neuaufbau abbrechen, damit das Drag-Ziel erhalten bleibt.
  source?.classList.add('cal-drag-source');
  document.documentElement.classList.add('cal-dragging');
  source?.addEventListener('dragend',()=>{calDragSuppressClickUntil=Date.now()+350;calDragCleanup()},{once:true});
};
window.__calDragOverCell=function(ev){
  if(!calDragInfo||calMoveBusy)return;
  ev.preventDefault();if(ev.dataTransfer)ev.dataTransfer.dropEffect='move';ev.currentTarget.classList.add('cal-dragover');
};
window.__calDragLeaveCell=function(ev){ev.currentTarget.classList.remove('cal-dragover')};
window.__calDragOverColumn=function(ev){
  if(!calDragInfo||calMoveBusy)return;
  ev.preventDefault();if(ev.dataTransfer)ev.dataTransfer.dropEffect='move';
  const col=ev.currentTarget,target=calDragTarget(col,ev.clientY,calDragInfo);
  col.classList.add('caltime-dragover');
  let ghost=col.querySelector('.caltime-drop-ghost');
  if(!ghost){ghost=document.createElement('div');ghost.className='caltime-drop-ghost';ghost.setAttribute('aria-hidden','true');ghost.appendChild(document.createElement('span'));col.appendChild(ghost)}
  ghost.style.top=target.top+'px';ghost.style.height=(calDragInfo.todo?36:target.height)+'px';
  const day=new Date(col.dataset.day+'T00:00').toLocaleDateString('de-DE',{day:'2-digit',month:'2-digit'});
  ghost.firstChild.textContent=calDragInfo.todo?day+' · ohne Uhrzeit':day+' · '+target.time;
};
window.__calDragLeaveColumn=function(ev){
  // Beim Wechsel zwischen Text/Icon und deren Elternspalte bleibt die Vorschau sichtbar.
  if(ev.relatedTarget&&ev.currentTarget.contains(ev.relatedTarget))return;
  ev.currentTarget.classList.remove('caltime-dragover');ev.currentTarget.querySelector('.caltime-drop-ghost')?.remove();
};
function calTodoMovePatch(todo,day){
  const original=todo.dueAt||todo.startAt;
  const previous=new Date(original),start=new Date(day+'T'+toLocalInputTime(original));
  if(Number.isNaN(previous.getTime())||Number.isNaN(start.getTime()))throw new Error('Das Fälligkeitsdatum ist ungültig.');
  const patch={[todo.dueAt?'dueAt':'startAt']:dateToLocalIso(start)};
  if(todo.remindAt){const reminder=new Date(todo.remindAt);if(!Number.isNaN(reminder.getTime()))patch.remindAt=dateToLocalIso(new Date(reminder.getTime()+start.getTime()-previous.getTime()))}
  return patch;
}
async function calMoveDroppedItem(info,day,time){
  if(calMoveBusy)return;
  calMoveBusy=true;calDragSuppressClickUntil=Date.now()+350;
  const root=document.querySelector('.cal-workspace');
  const scroll={main:document.querySelector('.cal-main>.modal-scroll')?.scrollTop||0,time:document.getElementById('calTimeScroll')?.scrollTop||0,allDay:document.getElementById('calTimeAlldayRow')?.scrollTop||0};
  calDragMessage('Verschiebung wird gespeichert …');
  let label='',patch;
  try{
    let updated;
    if(info.todo){
      const original=(await todoItems({strict:true})).find(t=>String(t.id)===info.id.slice(5));
      if(!original)throw new Error('Der Eintrag wurde nicht gefunden. Bitte den Kalender neu laden.');
      label=todoPseudoKind(original).label;patch=calTodoMovePatch(original,day);
      updated=await todoUpdate(original.id,patch);
    }else{
      const original=(await calEventsRaw({strict:true})).find(e=>String(e.id)===info.id);
      if(!original)throw new Error('Der Termin wurde nicht gefunden. Bitte den Kalender neu laden.');
      // Ganztag -> Stundenraster: eine Stunde statt eines erneut ganztägig gezeichneten 24h-Termins.
      const event=time&&original.allDay?{...original,allDay:false,endAt:dateToLocalIso(new Date(new Date(original.startAt).getTime()+3600000))}:original;
      patch=calMobileMovePatch(event,day,time||toLocalInputTime(original.startAt));label='Termin';
      updated=await calUpdate(original.id,patch);
    }
    if(!updated)throw new Error('Die Änderung wurde nicht gespeichert. Bitte den Kalender neu laden.');
    calMoveBusy=false;
    calFullSelectedDay=day;calFullDay=new Date(day+'T00:00');
    if(root?.isConnected){calDesktop.restoreScroll=scroll;await window.openCalendarFullView()}
    const date=new Date(day+'T00:00').toLocaleDateString('de-DE',{day:'2-digit',month:'2-digit',year:'numeric'});
    calDragMessage(label+' verschoben auf '+date+(!info.todo&&!patch.allDay?' um '+toLocalInputTime(patch.startAt)+' Uhr':'')+'.');
    scheduleMiniRender();
  }catch(error){calDragMessage('Verschieben fehlgeschlagen: '+(error.message||'Bitte erneut versuchen.'),true)}
  finally{calMoveBusy=false;calDragCleanup()}
}
window.__calDropOnColumn=async function(ev,day){
  if(!calDragInfo||calMoveBusy)return;
  ev.preventDefault();ev.stopPropagation?.();
  const info=calDragInfo,target=calDragTarget(ev.currentTarget,ev.clientY,info);
  calDragCleanup();
  await calMoveDroppedItem(info,day,info.todo?null:target.time);
};
// Auf einem Tag im Monats-/Minikalender bleibt die Uhrzeit erhalten.
window.__calDropOnMonthDay=async function(ev,day){
  if(!calDragInfo||calMoveBusy)return;
  ev.preventDefault();ev.stopPropagation?.();
  const info=calDragInfo;calDragCleanup();await calMoveDroppedItem(info,day,null);
};
document.addEventListener('click',ev=>{
  if(Date.now()<calDragSuppressClickUntil&&ev.target?.closest('.calgrid-chip,.calgrid-day,.calmini-cell,.caltime-event,.caltime-allday-chip,.calagenda-card')){ev.preventDefault();ev.stopPropagation()}
},true);

// Ein gemeinsames Formular fuer "Neuer Termin" UND "Bearbeiten" (calFormEditId=null bzw. gesetzt) -
// vermeidet zwei fast identische Formular-Implementierungen. Anlagen bei "Neuer Termin" werden NICHT
// sofort hochgeladen (der Termin hat noch keine ID) - stattdessen bleiben ausgewaehlte Dateien als
// echte File-Objekte in calFormPendingFiles, bis __calendarSaveForm() erfolgreich einen Termin
// angelegt hat; erst dann werden sie nachtraeglich ueber dieselben Anlagen-Endpunkte hochgeladen wie
// im Bearbeiten-Modus (Nutzerwunsch: Anlagen sollen direkt beim Anlegen moeglich sein, nicht erst
// nach einem Zwischenspeichern-Schritt).
let calFormEditId=null;
let calFormPendingFiles=[];
window.__calendarShowNewForm=async function(){
  if(calDesktopActive()){clearTimeout(calDesktopResizeTimer);++calDesktop.load}
  if(calDesktopActive()&&calDesktop.form?.isConnected)return calDesktopLeave(()=>window.__calendarShowNewForm());
  if(calMobileActive()){if(calMobile.guard?.active())return calMobile.guard.leave(()=>window.__calendarShowNewForm());calMobilePrepareForm();}
  if(calMobileActive())calFullSelectedDay=localDateKey(calFullViewMode==='week'?calFullWeekStart:calFullViewMode==='month'?(new Date((calFullSelectedDay||localDateKey(calFullDay))+'T00:00:00')):calFullDay);
  if(calDesktopActive()){calDesktop.todoId=null;++calDesktop.detailLoad}
  if(calDesktopActive())calFullSelectedDay=localDateKey(calFullDay||new Date());
  calFormEditId=null;
  calFormPendingFiles=[];
  await renderCalendarForm({title:'',description:'',location:'',onlineUrl:'',allDay:false,startAt:'',endAt:'',recurrenceRule:''});
  /* Nutzerwunsch: das neue Termin-Formular öffnet sich unterhalb der Monatsansicht und wird sofort
     in den Fokus gescrollt (Titelfeld fokussiert), damit man direkt die Termindetails eingeben kann. */
  try{
    const box=document.getElementById('calFullNewForm');
    if(box&&box.scrollIntoView)box.scrollIntoView({behavior:'smooth',block:'start'});
    const ti=document.getElementById('calNewTitle');
    if(ti)setTimeout(()=>{try{ti.focus({preventScroll:true})}catch(_e){try{ti.focus()}catch(_e2){}}},90);
  }catch(_e){}
};
// Nutzerwunsch: ein Kalendereintrag soll sich nicht automatisch im Bearbeiten-Modus oeffnen,
// sondern zuerst in einem reinen Ansichtsmodus (Details, keine Eingabefelder) - Bearbeiten wird
// erst ueber den expliziten "Bearbeiten"-Button in dieser Ansicht erreicht (__calendarEnterEdit).
window.__calendarShowEditForm=async function(id,occurrenceDay){
  if(calDesktopActive()){clearTimeout(calDesktopResizeTimer);++calDesktop.load}
  const occurrence=occurrenceDay?(calMobileActive()?calMobile.events:calDesktop.events).find(e=>realItemId(e)===id&&toLocalInputDate(e.startAt)===occurrenceDay):null;
  if(calDesktopActive())calDesktop.occurrence=occurrence;else if(occurrence)calMobile.occurrence=occurrence;
  if(calDesktopActive()&&calDesktop.form?.isConnected)return calDesktopLeave(()=>window.__calendarShowEditForm(id,occurrenceDay));
  if(calMobileActive()&&calMobile.guard?.active())return calMobile.guard.leave(()=>window.__calendarShowEditForm(id));
  if(String(id||'').startsWith('todo:')){
    const todoId=String(id).slice(5);
    if(calDesktopActive())return calDesktopTodoDetail(todoId);
    if(calMobileActive()&&calMobile.events.some(e=>realItemId(e)===id&&['tasks','followups'].includes(e.__pseudoList)))return calMobileTodoDetail(todoId);
    if(typeof window.openTodoFullView==='function'){await window.openTodoFullView();setTimeout(()=>{try{window.__todoShowEditForm&&window.__todoShowEditForm(todoId)}catch(_e){}},30);}
    return;
  }
  const desktopRequest=++calDesktop.detailLoad,desktopOrigin=calDesktopActive()?document.querySelector('.cal-workspace'):null;calDesktop.todoId=null;
  const mobileOrigin=calMobileActive()?document.getElementById('modalBody').firstElementChild:null;
  const events=await calEventsRaw();
  if(desktopOrigin&&(!desktopOrigin.isConnected||desktopRequest!==calDesktop.detailLoad))return;
  if(mobileOrigin&&(!document.getElementById('modalBody').contains(mobileOrigin)||document.querySelector('[data-mobile-chat-layer]')))return;
  const ev=events.find(e=>e.id===id);
  if(!ev){toast('Termin nicht gefunden.');return}
  calFormEditId=null;
  await renderCalendarView(ev);
};
window.__calendarEnterEdit=async function(id){
  if(calDesktopActive()&&calDesktop.form?.isConnected)return calDesktopLeave(()=>window.__calendarEnterEdit(id));
  if(calMobileActive()&&calMobile.guard?.active())return calMobile.guard.leave(()=>window.__calendarEnterEdit(id));
  if(String(id||'').startsWith('todo:')){
    const todoId=String(id).slice(5);
    if(typeof window.openTodoFullView==='function'){await window.openTodoFullView();setTimeout(()=>{try{window.__todoShowEditForm&&window.__todoShowEditForm(todoId)}catch(_e){}},30);}
    return;
  }
  const desktopRequest=++calDesktop.detailLoad,desktopOrigin=calDesktopActive()?document.querySelector('.cal-workspace'):null;calDesktop.todoId=null;
  const mobileOrigin=calMobileActive()?document.getElementById('modalBody').firstElementChild:null;
  const events=await calEventsRaw();
  if(desktopOrigin&&(!desktopOrigin.isConnected||desktopRequest!==calDesktop.detailLoad))return;
  if(mobileOrigin&&(!document.getElementById('modalBody').contains(mobileOrigin)||document.querySelector('[data-mobile-chat-layer]')))return;
  const ev=events.find(e=>e.id===id);
  if(!ev){toast('Termin nicht gefunden.');return}
  calFormEditId=id;
  if(calMobileActive())calMobilePrepareForm();
  await renderCalendarForm(ev);
};
// Nutzerwunsch: ein Klick auf eine Termin-Zeile im Sidebar-Mini-Widget soll direkt in die
// Termindetails fuehren. Erst die volle Kalenderansicht oeffnen (Detail rendert in #calFullNewForm),
// dann die Detailansicht des Termins zeigen.
window.__calendarOpenFromMini=async function(id){
  await window.openCalendarFullView(localDateKey(new Date()));
  await window.__calendarShowEditForm(id);
};
function calendarViewDateTimeLabel(ev){
  const startLabel=new Date(ev.startAt).toLocaleDateString('de-DE',{weekday:'long',day:'2-digit',month:'2-digit',year:'numeric'});
  if(ev.allDay){const end=new Date(ev.endAt||ev.startAt);if(end>new Date(ev.startAt)&&!end.getHours()&&!end.getMinutes())end.setDate(end.getDate()-1);return `${startLabel}${localDateKey(end)!==toLocalInputDate(ev.startAt)?' – '+end.toLocaleDateString('de-DE',{day:'2-digit',month:'2-digit',year:'numeric'}):''} · Ganztägig`;}
  const sameDay=toLocalInputDate(ev.startAt)===toLocalInputDate(ev.endAt||ev.startAt);
  if(sameDay)return `${startLabel} · ${fmtTimeDE(ev.startAt)}–${fmtTimeDE(ev.endAt||ev.startAt)} Uhr`;
  const endLabel=new Date(ev.endAt||ev.startAt).toLocaleDateString('de-DE',{weekday:'long',day:'2-digit',month:'2-digit',year:'numeric'});
  return `${startLabel} ${fmtTimeDE(ev.startAt)} Uhr – ${endLabel} ${fmtTimeDE(ev.endAt)} Uhr`;
}
// Gemeinsamer Detail-Inhalt (Datum/Zeit, Ort/Online-Link, Fall, Notiz, Anlagen) - wird sowohl von
// renderCalendarView (Monatsraster-Chip/Zeitraster-Klick, oeffnet weiterhin im separaten
// #calFullNewForm-Bereich) als auch von __calendarToggleAgendaDetail (Tagesagenda-Akkordeon, siehe
// dortiger Kommentar) genutzt - EIN Ort fuer das Detail-Markup statt zweier driftender Kopien.
function calendarViewBodyHTML(ev,attachmentsHTML){
  const rule=parseRecurrenceRule(ev.recurrenceRule);
  // Nutzerfeedback (zweite Runde): Ort/Online-Termin als zwei separate beschriftete Grid-Felder
  // wirkte weiterhin "nicht gut gelayoutet" - ersetzt durch eine einzige, unbeschriftete Meta-Zeile
  // mit Icon+Link (gleiches Muster/gleiche Klasse wie die Tagesagenda-Karte, .calagenda-meta),
  // statt zwei Kaesten mit "Ort"/"Online-Link"-Ueberschrift fuer je einen einzelnen Wert.
  const metaLine=[mapsLinkHTML(ev.location).trim(),onlineLinkHTML(ev.onlineUrl).trim()].filter(Boolean).join('');
  return `<div class="cal-detail-when">${calEntryIconHTML('events')}<span class="cal-detail-when-text">${esc(calendarViewDateTimeLabel(ev))}${rule?` · ${esc(recurrenceLabel(ev.recurrenceRule))}`:''}</span></div>
    ${metaLine?`<div class="calagenda-meta cal-detail-links">${metaLine}</div>`:''}
    ${ev.caseLabel?`<div class="review-field"><label>Fall</label><div>${esc(ev.caseLabel)}</div></div>`:''}
    <div class="review-field"><label>Kalender</label><div>${esc(calMobileCalendarName(ev))}</div></div><div class="review-field"><label>Erinnerung</label><div>${ev.reminderAt?esc(new Date(ev.reminderAt).toLocaleString('de-DE')):'Keine Erinnerung'}</div></div>${ev.sourceModule||ev.sourceRef||ev.sourceId?`<div class="review-field"><label>Ursprung</label><div>${esc([ev.sourceModule,ev.sourceRef||ev.sourceId].filter(Boolean).join(' · '))}</div></div>`:''}
    ${ev.description?`<div class="review-field"><label>Notiz</label><div style="white-space:pre-wrap">${esc(ev.description)}</div></div>`:''}
    <div class="review-field"><label>Anlagen</label>${attachmentsHTML}</div>`;
}
async function renderCalendarView(ev){
  if(calMobileActive())return calMobileDetail(ev);
  const target=document.getElementById('calFullNewForm'),request=calDesktop.detailLoad;
  const attachmentsHTML=await attachmentsSectionHTML('calendar',ev.id,true);
  if(!target?.isConnected||request!==calDesktop.detailLoad)return;
  const hex=eventHex(ev);
  const occurrence=calDesktop.occurrence;
  const occurrenceStart=occurrence?.isMultiDaySegment?String(occurrence.segGroup||'').slice(-10):occurrence?toLocalInputDate(occurrence.startAt):'';
  const shown=occurrence?.isRecurringInstance&&/^\d{4}-\d{2}-\d{2}$/.test(occurrenceStart)?{...ev,...calMobileMovePatch(ev,occurrenceStart,toLocalInputTime(ev.startAt))}:ev;
  document.getElementById('calFullNewForm').innerHTML=`
    <div class="card" style="margin:10px 0;border-left:4px solid ${hex}">
      <h4 style="margin:0 0 4px;display:flex;align-items:center;gap:6px">${repeatIconHTML({recurrenceRule:ev.recurrenceRule})}${esc(ev.title)}</h4>
      ${calendarViewBodyHTML(shown,attachmentsHTML)}
      <div class="button-row cal-drawer-actions cal-detail-actions" style="justify-content:flex-end;margin-top:10px"><button type="button" class="btn" onclick="window.__calendarEnterEdit('${escAttr(ev.id)}')">Bearbeiten</button><button type="button" class="btn light" onclick="window.__calDesktopMove('${escAttr(ev.id)}')">Verschieben</button><button type="button" class="btn light" onclick="window.__calendarExportSingleIcs('${escAttr(ev.id)}')">Als ICS exportieren</button><button type="button" class="btn danger" onclick="window.__calendarDeleteEvent('${escAttr(ev.id)}',${ev.recurrenceRule?'true':'false'})">Löschen</button><button type="button" class="btn secondary" onclick="window.__calDesktopClose()">Schließen</button></div>
    </div>`;
  calDesktopDrawer('Termindetails',ev.recurrenceRule?'Wiederkehrender Termin · Aktionen gelten für die gesamte Serie':calMobileCalendarName(ev));
}
// Nutzerfeedback: die Detailansicht einer Tagesagenda-Karte oeffnete bisher immer in
// #calFullNewForm - einem separaten Bereich OBERHALB der Liste, zwischen Monatsraster und Liste -
// dadurch "sprang" der Blick beim Klick auf eine Karte weit nach oben statt die Details direkt an
// der angeklickten Karte zu zeigen. Jetzt ein echtes Akkordeon: Klick auf eine Karte klappt die
// Details DIREKT DARUNTER auf (eigenes .calagenda-detail-Element, siehe calFullEventRowHTML), ein
// zweiter Klick (oder eine andere Karte) klappt wieder zu. "Bearbeiten" bleibt bewusst im separaten
// Formular-Bereich (deutlich mehr Felder als in eine Akkordeon-Zeile passen wuerden).
window.__calendarToggleAgendaDetail=async function(id,occurrenceDay){
  if(calMobileActive()||calDesktopActive())return window.__calendarShowEditForm(id,occurrenceDay);
  const wasExpanded=calFullExpandedEventId===id;
  if(calFullExpandedEventId){
    const prevDetail=document.getElementById(`calagendaDetail-${calFullExpandedEventId}`);
    if(prevDetail)prevDetail.innerHTML='';
    const prevCard=document.querySelector(`.calagenda-card[data-event-id="${CSS.escape(calFullExpandedEventId)}"]`);
    if(prevCard)prevCard.classList.remove('expanded');
  }
  calFullExpandedEventId=null;
  if(wasExpanded)return;
  const desktopRequest=++calDesktop.detailLoad,desktopOrigin=calDesktopActive()?document.querySelector('.cal-workspace'):null;calDesktop.todoId=null;
  const mobileOrigin=calMobileActive()?document.getElementById('modalBody').firstElementChild:null;
  const events=await calEventsRaw();
  if(desktopOrigin&&(!desktopOrigin.isConnected||desktopRequest!==calDesktop.detailLoad))return;
  if(mobileOrigin&&(!document.getElementById('modalBody').contains(mobileOrigin)||document.querySelector('[data-mobile-chat-layer]')))return;
  const ev=events.find(e=>e.id===id);
  if(!ev){toast('Termin nicht gefunden.');return}
  calFullExpandedEventId=id;
  const card=document.querySelector(`.calagenda-card[data-event-id="${CSS.escape(id)}"]`);
  if(card)card.classList.add('expanded');
  const detailEl=document.getElementById(`calagendaDetail-${id}`);
  if(detailEl)detailEl.innerHTML='<div class="calmini-agenda-empty">Lädt…</div>';
  const attachmentsHTML=await attachmentsSectionHTML('calendar',id,true);
  if(calFullExpandedEventId!==id)return; // in der Zwischenzeit wieder zugeklappt/anderes ausgewaehlt
  const hex=calendarEventColorHex(ev.color);
  if(detailEl)detailEl.innerHTML=`<div class="calagenda-detail-body" style="border-left:3px solid ${hex}">
    ${calendarViewBodyHTML(ev,attachmentsHTML)}
    <div class="button-row" style="justify-content:flex-end;margin-top:10px">
      <button type="button" class="btn" onclick="event.stopPropagation();window.__calendarEnterEdit('${escAttr(id)}')">Bearbeiten</button>
      <button type="button" class="btn light" onclick="event.stopPropagation();window.__calendarExportSingleIcs('${escAttr(id)}')">Als ICS exportieren</button>
      <button type="button" class="btn danger" onclick="event.stopPropagation();window.__calendarDeleteEvent('${escAttr(id)}',${ev.recurrenceRule?'true':'false'})">Löschen</button>
      <button type="button" class="btn secondary" onclick="event.stopPropagation();window.__calendarToggleAgendaDetail('${escAttr(id)}')">Schließen</button>
    </div>
  </div>`;
};
// Explizite Fall-Zuordnung (Nutzerwunsch, ersetzt die reine Titel-Teilstring-Heuristik als
// primaeren Zuordnungsweg - siehe itemMatchesCase()-Kommentar). Gemeinsam fuer Termin- und
// Aufgaben-Formular genutzt.
function caseSelectHTML(idPrefix,caseLabels,selected,fullWidth,selectedId){
  const span=fullWidth?' style="grid-column:1/-1"':'';
  const records=knownCaseRecordsCache.length?knownCaseRecordsCache:(caseLabels||[]).map((label,index)=>({id:'',label,birthDate:'',_fallback:index}));
  const counts={};records.forEach(c=>{counts[c.label]=(counts[c.label]||0)+1});
  const options=records.map(c=>{const chosen=selectedId?String(selectedId)===String(c.id):counts[c.label]===1&&selected===c.label;return '<option value="'+escAttr(c.label)+'" data-case-id="'+escAttr(c.id)+'" '+(chosen?'selected':'')+'>'+esc(knownCaseDisplay(c))+'</option>';}).join('');
  return '<div class="review-field"'+span+'><label>Fall (optional)</label><select id="'+idPrefix+'CaseLabel"><option value="">Kein Fall zugeordnet</option>'+options+'</select></div>';
}
// Speicherort-Auswahl (Nutzerwunsch): bei Termin-/Aufgabenerstellung waehlen, ob der Eintrag nur lokal
// bleibt oder in eine der verbundenen Online-Kalenderverbindungen gespiegelt wird. Die Liste aktiver
// Verbindungen kommt aus dem schlanken, fuer Fall-Bearbeiter zugaenglichen Endpunkt
// /api/calendar/connections (Lazy-Cache, damit das synchrone Formular-Rendering sie direkt nutzen kann).
// Nur im Online-Modus mit mindestens einer aktiven Verbindung relevant (lokal gibt es keinen Server/Push).
let calConnectionsCache=[];
const CAL_PROVIDER_LABELS={nextcloud:'Nextcloud',icloud:'Apple iCloud',google:'Google Kalender',microsoft:'Microsoft 365 / Outlook',vikunja:'Vikunja (CalDAV)','vikunja-api':'Vikunja',openproject:'OpenProject'};
const calSourceDefaults=()=>({version:1,localCalendar:true,localTasks:true,defaultCalendar:null,defaultTasks:null});
let calSourcePreferences=calSourceDefaults(),calConnectionsOwner='';
function calLocalEnabled(kind){return !isOnline()||calSourcePreferences[kind==='event'?'localCalendar':'localTasks']!==false}
function calSourceRef(connectionId,ref){return connectionId&&connectionId!=='local'?'@'+encodeURIComponent(connectionId)+'|'+encodeURIComponent(ref||''):String(ref||'')}
function calSourceParts(ref){try{if(String(ref).startsWith('@')){const i=ref.indexOf('|');if(i>0)return{connectionId:decodeURIComponent(ref.slice(1,i)),calendarRef:decodeURIComponent(ref.slice(i+1))}}}catch(_e){}return{connectionId:'',calendarRef:ref||''}}
function calProviderLabel(conn){return CAL_PROVIDER_LABELS[conn?.provider]||conn?.provider||'Online-Verbindung'}
function calConnectionLabel(conn){const provider=calProviderLabel(conn),name=String(conn?.displayName||'').trim();return provider+(name&&name!==conn.provider&&name!==provider?' · '+name:'')}
function calItemSourceRef(kind,item){
  if(item.connectionId&&item.connectionId!=='local')return calSourceRef(item.connectionId,item.calendarRef);
  const ref=item.calendarRef||'';if(!ref)return '';
  const matches=calCatalog(kind).filter(c=>c.calendarRef===ref);
  return matches.length===1?matches[0].ref:ref;
}
function calItemIsLocal(item){return (!item.connectionId||item.connectionId==='local')&&!item.calendarRef}
function calSourceLabel(row){return row.name+(row.origin?' · '+row.origin:'')}
function calSourceCopyHTML(row){return '<span class="cal-source-copy"><strong>'+esc(row.name)+'</strong><small>'+esc(row.origin||'In dieser Software')+'</small></span>'}
function calLocalRows(kind){
  if(kind==='event')return[{kind:'event',ref:'',name:'Lokaler Kalender',origin:'In dieser Software',local:true}];
  return [{kind:'task',ref:'',name:'Lokale Aufgaben',origin:'In dieser Software',local:true},{kind:'local',ref:'fristen',name:'Lokale Fristen',origin:'In dieser Software · Fristenverwaltung',local:true},{kind:'local',ref:'followups',name:'Lokale Wiedervorlagen',origin:'In dieser Software',local:true}];
}
function calSourceRows(kind){
  const rows=calCatalog(kind).map(c=>({...c,kind})),items=kind==='event'?promptEventsCache:promptTodosCache;
  (items||[]).forEach(item=>{const ref=calItemSourceRef(kind,item);if(!ref||rows.some(r=>r.ref===ref))return;const conn=calConnectionsCache.find(c=>c.id===item.connectionId);rows.push({kind,ref,calendarRef:item.calendarRef||'',connectionId:item.connectionId||'',name:kind==='event'?'Weiterer Kalender':'Weitere Aufgabenliste',origin:(conn?calConnectionLabel(conn):CAL_PROVIDER_LABELS[item.source]||'Verbindung nicht verfügbar')+(item.calendarRef?' · '+item.calendarRef:''),local:false})});
  return rows.concat(calLocalRows(kind));
}
function calSourceRowDisabled(row){return row.local&&!calLocalEnabled(row.kind==='event'?'event':'task')}
function calTodoSourceKey(t){
  if(!calItemIsLocal(t))return 'task::'+calItemSourceRef('task',t);
  const type=todoItemType(t);return type==='followup'?'local::followups':type==='deadline'?'local::fristen':'task::';
}
function calTodoColor(t){const key=calTodoSourceKey(t),i=key.indexOf('::');return calColorFor(key.slice(0,i),key.slice(i+2))}
function calSourceOptions(kind,selected){return '<option value="">Bitte auswählen</option>'+calCatalog(kind).map(row=>'<option value="'+escAttr(row.ref)+'"'+(row.connectionId===selected?.connectionId&&row.calendarRef===selected?.calendarRef?' selected':'')+'>'+esc(calSourceLabel(row))+'</option>').join('')}
function calSourceSettingsHTML(){
  if(!isOnline())return '';
  return `<details class="cal-source-settings"><summary>Lokale Speicherziele</summary><div class="cal-source-settings-body"><p>Persönliche Einstellung für Anzeige und neue Einträge. Vorhandene Daten bleiben gespeichert; Erinnerungen und die Fristen in der Fallakte bleiben erhalten.</p><p>Neue Einträge nutzen das gewählte Online-Ziel. Neue Wiedervorlagen direkt am Dokument oder Kontakt benötigen weiterhin lokale Aufgaben.</p>${[['event','Lokaler Kalender','localCalendar','defaultCalendar'],['task','Lokale Aufgaben, Fristen & Wiedervorlagen','localTasks','defaultTasks']].map(([kind,label,key,target])=>`<section><label class="cal-source-switch"><input type="checkbox" data-cal-local="${key}" ${calSourcePreferences[key]?'checked':''} ${!calCatalog(kind).length&&calSourcePreferences[key]?'disabled':''}><span>${esc(label)} verwenden</span></label><label class="cal-source-target">Online-Standardziel<select data-cal-target="${target}">${calSourceOptions(kind,calSourcePreferences[target])}</select></label>${!calCatalog(kind).length?'<p>Zum Ausschalten zuerst eine passende Online-Liste verbinden und aktivieren.</p>':''}</section>`).join('')}<p class="cal-source-save-status" role="status"></p><button type="button" class="btn" onclick="window.__calSaveSourceSettings(this)">Speicherziele speichern</button></div></details>`;
}
window.__calSaveSourceSettings=async function(button){
  const host=button.closest('.cal-source-settings'),status=host.querySelector('.cal-source-save-status');
  const prefs={version:1,localCalendar:host.querySelector('[data-cal-local=localCalendar]').checked,localTasks:host.querySelector('[data-cal-local=localTasks]').checked};
  for(const key of ['defaultCalendar','defaultTasks']){const value=host.querySelector('[data-cal-target='+key+']').value;prefs[key]=value?calSourceParts(value):null;}
  button.disabled=true;status.textContent='Wird gespeichert …';
  try{const res=await fetch('/api/calendar/source-preferences',{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({prefs})}),data=await res.json();if(!res.ok)throw new Error(data.error||'Speicherziele konnten nicht gespeichert werden.');calSourcePreferences={...calSourceDefaults(),...data.prefs};status.textContent='Gespeichert.';scheduleMiniRender();
    if(todoWorkActive()){todoWorkRows();todoWorkSidebar();host.querySelectorAll('[data-cal-local]').forEach(el=>el.checked=!!calSourcePreferences[el.dataset.calLocal]);}
    else if(document.getElementById('calFullCaseFilter')){__calVisPanelOpen='event';await window.openCalendarFullView();}
    if(document.querySelector('#mobileOnlineSheet .cal-mobile-settings[data-cal-settings=calendars]')){calMobileSettings('calendars');const saved=document.querySelector('#mobileOnlineSheet .cal-source-settings');if(saved){saved.open=true;saved.querySelector('.cal-source-save-status').textContent='Gespeichert.'}}
  }catch(error){status.textContent=error.message||'Speichern fehlgeschlagen.'}finally{if(button.isConnected)button.disabled=false}
};

async function loadCalConnections(){
  /* Demo: die Verbindungsliste beantwortet __calDemoFetch. NUR dieses Anzeige-Tor und das
     in storageSelectHTML öffnen - alle DATENwege (calCreate/calUpdate/calSync/todo*) bleiben
     bewusst an isOnline() und damit im Wegwerf-Speicher. */
  const owner=(window.__appMode||'local')+':'+(window.__currentUser?.id||'');
  if(owner!==calConnectionsOwner){calConnectionsOwner=owner;calConnectionsCache=[];calSourcePreferences=calSourceDefaults()}
  if(!window.__wieOnline()){calConnectionsCache=[];calSourcePreferences=calSourceDefaults();return calConnectionsCache}
  try{const res=await fetch('/api/calendar/connections',{credentials:'same-origin'});if(res.ok){const data=await res.json();calConnectionsCache=data.connections||[];calSourcePreferences={...calSourceDefaults(),...data.sourcePreferences};calMigrateSourcePrefs();}}catch(_e){}
  return calConnectionsCache;
}
window.__calLoadConnections=loadCalConnections;
window.__calLocalSourceEnabled=calLocalEnabled;
window.__calTodoSourceVisible=calTodoVisible;
window.__calTodoSourceLabel=todoMobileListName;
window.__calDefaultSource=kind=>calSourcePreferences[kind==='event'?'defaultCalendar':'defaultTasks'];
window.__calConnectionLabel=calConnectionLabel;
window.__calSourceSettingsHTML=calSourceSettingsHTML;
window.__calConnList=function(){return (typeof calConnectionsCache!=='undefined')?(calConnectionsCache||[]):[];};

/* ===== Sichtbarkeit mehrerer Kalender/Aufgabenlisten in den Ansichten (Nutzerwunsch) =====
   Jede aktivierte Liste (aus /api/calendar/connections -> conn.calendars) kann per Häkchen in der
   Kalender-/Aufgaben-Ansicht ein-/ausgeblendet werden, mit Farbpunkt links. Der Ausblend-Zustand ist
   eine PERSÖNLICHE Voreinstellung (localStorage), getrennt von der büroweiten visibility. Schlüssel je
   Eintrag: Art, Verbindung und Listenkennung; lokale Quellen haben eigene Schlüssel. */
const CAL_VIS_KEY='betreuung.calendarHidden.v1';
const CAL_COLOR_KEY='betreuung.calendarColors.v1';
const CAL_DEFAULT_COLOR='#1f4e78';
function calHiddenSet(){ try{return new Set(JSON.parse(localStorage.getItem(CAL_VIS_KEY)||'[]'))}catch(_e){return new Set()} }
function calSaveHidden(s){ try{localStorage.setItem(CAL_VIS_KEY,JSON.stringify(Array.from(s)))}catch(_e){} }
function calIsHidden(kind,ref){ return calHiddenSet().has(kind+'::'+(ref||'')); }
function calEventVisible(e){return (calLocalEnabled('event')||!calItemIsLocal(e))&&!calIsHidden('event',calItemSourceRef('event',e))}
function calTodoVisible(t){return (calLocalEnabled('task')||!calItemIsLocal(t))&&!calHiddenSet().has(calTodoSourceKey(t))}
function calPseudoVisible(e){ return !calIsHidden('pseudo', e&&e.__pseudoList||'tasks'); }
function calValidHex(v){return /^#[0-9a-f]{6}$/i.test(String(v||''))?String(v):''}
function calColorPrefs(){
  try{const p=JSON.parse(localStorage.getItem(CAL_COLOR_KEY)||'{}')||{};p.event=p.event||{};p.task=p.task||{};p.pseudo=p.pseudo||{};p.local=p.local||{};p.default=calValidHex(p.default)||CAL_DEFAULT_COLOR;return p}catch(_e){return {default:CAL_DEFAULT_COLOR,event:{},task:{},pseudo:{},local:{}}}
}
function calSaveColorPrefs(p){try{localStorage.setItem(CAL_COLOR_KEY,JSON.stringify(p))}catch(_e){}}
function calDefaultColor(){return calColorPrefs().default||CAL_DEFAULT_COLOR}
function calColorFor(kind,ref){
  const p=calColorPrefs(),bucket=p[kind]||{},key=ref||'';
  return calValidHex(bucket[key])||(kind==='local'?calValidHex(p.pseudo[key]):'')||p.default||CAL_DEFAULT_COLOR;
}
function calRefreshAfterVis(kind){
  if(document.getElementById('calFullCaseFilter'))window.openCalendarFullView();
  else if(document.querySelector('.todo-full-list'))window.openTodoFullView();
  else if(kind==='event'||kind==='pseudo')window.openCalendarFullView();
  else window.openTodoFullView();
}
// Konto und Listenkennung bilden gemeinsam eine Quelle; etwa „primary“ ist je Konto verschieden.
function calCatalog(kind){
  const seen=new Map();
  (calConnectionsCache||[]).forEach(conn=>{
    (conn.calendars||[]).filter(c=>c.kind===kind).forEach(c=>{
      const ref=calSourceRef(conn.id,c.remoteId);
      if(!seen.has(ref))seen.set(ref,{ref,calendarRef:c.remoteId,connectionId:conn.id,name:c.name||(kind==='event'?'Kalender':'Aufgabenliste'),origin:calConnectionLabel(conn),connName:conn.displayName,provider:conn.provider,local:false});
    });
  });
  return Array.from(seen.values());
}
function calMigrateSourcePrefs(){
  const hidden=calHiddenSet(),colors=calColorPrefs();let changed=false;
  for(const kind of ['event','task']){
    const groups=new Map();calCatalog(kind).forEach(row=>{if(!groups.has(row.calendarRef))groups.set(row.calendarRef,[]);groups.get(row.calendarRef).push(row.ref)});
    for(const [old,refs] of groups){
      if(!old)continue;
      if(hidden.has(kind+'::'+old)){refs.forEach(ref=>hidden.add(kind+'::'+ref));hidden.delete(kind+'::'+old);changed=true}
      if(Object.prototype.hasOwnProperty.call(colors[kind],old)){refs.forEach(ref=>{if(!Object.prototype.hasOwnProperty.call(colors[kind],ref))colors[kind][ref]=colors[kind][old]});delete colors[kind][old];changed=true}
    }
  }
  if(changed){calSaveHidden(hidden);calSaveColorPrefs(colors)}
}
// Kalenderfarbe zu einem calendar_ref (Fallback für Terminfarbe/Punkt).
function calRefColor(kind,ref){ return calColorFor(kind,ref||''); }
window.__calVisToggle=function(el){
  const kind=el.getAttribute('data-kind'), ref=el.getAttribute('data-ref')||'';
  const h=calHiddenSet(), key=kind+'::'+ref;
  if(el.checked)h.delete(key); else h.add(key);
  calSaveHidden(h);
  calRefreshAfterVis(kind);
};
window.__calSetDefaultColor=function(value){
  const hex=calValidHex(value)||CAL_DEFAULT_COLOR,p=calColorPrefs();
  p.default=hex;calSaveColorPrefs(p);window.openCalendarFullView();
};
window.__calResetDefaultColor=function(){
  const p=calColorPrefs();p.default=CAL_DEFAULT_COLOR;calSaveColorPrefs(p);window.openCalendarFullView();
};
window.__calSetListColor=function(kind,ref,value){
  const hex=calValidHex(value);if(!hex)return;
  const p=calColorPrefs();p[kind]=p[kind]||{};p[kind][ref||'']=hex;calSaveColorPrefs(p);
  if(document.querySelector('.todo-full-list'))window.openTodoFullView();else window.openCalendarFullView();
};
window.__calResetListColor=function(kind,ref){
  const p=calColorPrefs();p[kind]=p[kind]||{};delete p[kind][ref||''];calSaveColorPrefs(p);
  if(document.querySelector('.todo-full-list'))window.openTodoFullView();else window.openCalendarFullView();
};
window.__calVisAll=function(kind,show){
  const h=calHiddenSet();
  const rows=calSourceRows(kind);
  rows.forEach(row=>{const key=row.kind+'::'+row.ref;if(show)h.delete(key);else h.add(key);});
  calSaveHidden(h);
  calRefreshAfterVis(kind);
};
let __calVisPanelOpen=false; // false | 'event' | 'task' - welches Panel offen bleiben soll
// Die freie Fläche oberhalb/unterhalb des Auslösers entscheidet über die Öffnungsrichtung.
// Auch bei wenig Platz gibt es keine Mindesthöhe, die über den sichtbaren Rand hinausragt.
function calPopoverPlacement(anchor,bounds,height){
  const gap=4,below=Math.max(0,bounds.bottom-anchor.bottom-gap),above=Math.max(0,anchor.top-bounds.top-gap);
  const up=height>below&&above>below;
  const available=up?above:below;
  const maxHeight=Math.min(height,available||Math.max(0,bounds.bottom-bounds.top));
  const preferred=up?anchor.top-gap-maxHeight:anchor.bottom+gap;
  return {top:Math.max(bounds.top,Math.min(preferred,bounds.bottom-maxHeight)),maxHeight};
}
function __calVisPositionDrop(det){
  if(!det)return;
  const drop=det.querySelector('.cal-vis-drop'),summary=det.querySelector('summary');if(!drop||!summary)return;
  if(!det.open){drop.style.display='none';return;}
  const viewport=window.visualViewport,vw=viewport?.width||window.innerWidth||document.documentElement.clientWidth||1024;
  const vh=viewport?.height||window.innerHeight||document.documentElement.clientHeight||768;
  const x=viewport?.offsetLeft||0,y=viewport?.offsetTop||0,margin=8;
  const host=det.closest('.cal-workspace')?.getBoundingClientRect();
  const bounds={left:Math.max(x,host?.left??x)+margin,right:Math.min(x+vw,host?.right??x+vw)-margin,top:Math.max(y,host?.top??y)+margin,bottom:Math.min(y+vh,host?.bottom??y+vh)-margin};
  const r=summary.getBoundingClientRect(),side=det.closest('.cal-sidebar')?.getBoundingClientRect();
  // Ein Auslöser außerhalb des sichtbaren Bereichs soll kein losgelöstes Menü zurücklassen.
  if(!summary.getClientRects().length||r.bottom<=Math.max(bounds.top,side?.top??bounds.top)||r.top>=Math.min(bounds.bottom,side?.bottom??bounds.bottom)||bounds.right<=bounds.left||bounds.bottom<=bounds.top){
    det.open=false;__calVisPanelOpen=false;drop.style.display='none';document.documentElement.classList.remove('mobile-calendar-vis-open');return;
  }
  const mobile=document.documentElement.classList.contains('mobile-online-active')||vw<=700;
  const width=Math.min(mobile?vw-20:520,bounds.right-bounds.left),scrollTop=drop.scrollTop;
  drop.style.boxSizing='border-box';drop.style.width=width+'px';
  drop.style.left=Math.max(bounds.left,Math.min(r.left,bounds.right-width))+'px';
  drop.style.top=bounds.top+'px';drop.style.maxHeight='none';drop.style.display='block';
  const height=Math.min(drop.getBoundingClientRect().height,mobile?440:360);
  const placement=calPopoverPlacement(r,bounds,height);
  drop.style.top=placement.top+'px';drop.style.maxHeight=placement.maxHeight+'px';drop.scrollTop=scrollTop;
}
window.__calVisPanelToggle=function(det){
  __calVisPanelOpen=det.open?(det.getAttribute('data-kind')||true):false;
  document.documentElement.classList.toggle('mobile-calendar-vis-open',!!det.open&&document.documentElement.classList.contains('mobile-online-active'));
  __calVisPositionDrop(det);
};
window.__calVisReposition=function(){ document.querySelectorAll('.cal-vis-panel[open]').forEach(__calVisPositionDrop); };
if(!window.__calVisOutsideBound){ window.__calVisOutsideBound=true;
  document.addEventListener('mousedown',function(e){
    document.querySelectorAll('.cal-vis-panel[open]').forEach(function(det){ if(!det.contains(e.target)){det.open=false;__calVisPanelOpen=false;document.documentElement.classList.remove('mobile-calendar-vis-open');const d=det.querySelector('.cal-vis-drop');if(d)d.style.display='none';} });
  },true);
  let positionFrame=0;
  const reposition=()=>{if(positionFrame||!document.querySelector('.cal-vis-panel[open]'))return;positionFrame=requestAnimationFrame(()=>{positionFrame=0;window.__calVisReposition()})};
  window.addEventListener('resize',reposition);
  document.addEventListener('scroll',event=>{if(!event.target?.closest?.('.cal-vis-drop'))reposition()},true);
  window.visualViewport?.addEventListener('resize',reposition);
  window.visualViewport?.addEventListener('scroll',reposition);
}
// Klappbare Kalender/Listen-Leiste mit Farbpunkt + Häkchen. '' = keine Online-Kalender -> nichts.
function calColorDotPickerHTML(color,onchange,title){
  return `<label title="${escAttr(title||'Farbe wählen')}" style="position:relative;width:20px;height:20px;display:inline-flex;align-items:center;justify-content:center;flex:0 0 auto;cursor:pointer">
    <span class="cal-color-dot" style="width:14px;height:14px;border-radius:50%;background:${esc(color)};border:1px solid rgba(0,0,0,.22);box-shadow:0 0 0 3px #eef5fa"></span>
    <input type="color" value="${escAttr(color)}" onchange="${onchange}" style="position:absolute;inset:0;width:20px;height:20px;opacity:0;cursor:pointer;padding:0;border:0">
  </label>`;
}
function calColorControlHTML(kind,ref){
  const color=calColorFor(kind,ref||'');
  return '<span data-cal-kind="'+escAttr(kind)+'" data-cal-ref="'+escAttr(ref||'')+'">'+calColorDotPickerHTML(color,"event.stopPropagation();window.__calSetListColor(this.closest('[data-cal-ref]').dataset.calKind,this.closest('[data-cal-ref]').dataset.calRef,this.value)",'Farbe wählen')+'</span>';
}
function calColorResetButtonHTML(kind,ref){
  return `<button type="button" class="btn light" title="Auf Standardfarbe zurücksetzen" data-cal-kind="${escAttr(kind)}" data-cal-ref="${escAttr(ref||'')}" onclick="event.stopPropagation();window.__calResetListColor(this.dataset.calKind,this.dataset.calRef)" style="font-size:11px;padding:3px 7px;line-height:1">Standard</button>`;
}
function calVisRowsHTML(rows){
  return rows.map(r=>`<div class="cal-vis-row" style="display:grid;grid-template-columns:auto auto minmax(0,1fr) auto;align-items:center;gap:8px;padding:9px;font-size:13px;border-radius:6px">
    <input type="checkbox" data-kind="${r.kind}" data-ref="${escAttr(r.ref)}" aria-label="${escAttr(calSourceLabel(r))}" ${calIsHidden(r.kind,r.ref)||calSourceRowDisabled(r)?'':'checked'} ${calSourceRowDisabled(r)?'disabled title="Lokales Speicherziel ausgeschaltet"':''} onchange="window.__calVisToggle(this)" style="width:auto;margin:0">
    ${calColorControlHTML(r.kind,r.ref)}<span class="cal-vis-label">${calSourceCopyHTML(r)}${calSourceRowDisabled(r)?'<small class="cal-source-off">Speicherziel ausgeschaltet</small>':''}</span>${calColorResetButtonHTML(r.kind,r.ref)}
  </div>`).join('');
}
function calVisHeadHTML(kind){
  const action=kind==='all'?'__calUnifiedVisAll':"__calVisAll.bind(null,'"+kind+"')";
  return `<div class="cal-vis-head" style="display:flex;gap:8px;align-items:center;padding:4px 8px 8px;border-bottom:1px solid var(--line);margin-bottom:4px;flex-wrap:wrap">
  <button type="button" class="btn light" onclick="window.${action}(true)">Alle anzeigen</button><button type="button" class="btn light" onclick="window.${action}(false)">Keine anzeigen</button>
  <span style="margin-left:auto;font-size:11px">Standardfarbe</span>${calColorDotPickerHTML(calDefaultColor(),'window.__calSetDefaultColor(this.value)','Standardfarbe wählen')}
  <button type="button" class="btn light" onclick="window.__calResetDefaultColor()">Zurücksetzen</button></div>`;
}
function calVisPanelHTML(kind){
  const rows=calSourceRows(kind),visible=rows.filter(r=>!calIsHidden(r.kind,r.ref)&&!calSourceRowDisabled(r)).length;
  return `<details class="cal-vis-panel" data-kind="${kind}" ${__calVisPanelOpen===kind?'open':''} ontoggle="window.__calVisPanelToggle(this)"><summary>▾ ${kind==='task'?'Aufgabenlisten':'Kalender'} (${visible}/${rows.length})</summary><div class="cal-vis-drop" style="position:fixed;display:none;z-index:130;overflow:auto;padding:6px 4px">${calVisHeadHTML(kind)}${calVisRowsHTML(rows)}</div></details>`;
}
function calUnifiedVisPanelHTML(){
  const events=calSourceRows('event'),tasks=calSourceRows('task'),groups=[['Online-Kalender',events.filter(r=>!r.local)],['Online-Aufgabenlisten',tasks.filter(r=>!r.local)],['In dieser Software',[...events,...tasks].filter(r=>r.local)]];
  return `<details class="cal-vis-panel" data-kind="event" ${__calVisPanelOpen==='event'?'open':''} ontoggle="window.__calVisPanelToggle(this)"><summary>Kalender &amp; Farben</summary><div class="cal-vis-drop" style="position:fixed;display:none;z-index:130;overflow:auto;padding:6px 4px">${calVisHeadHTML('all')}${groups.filter(([,rows])=>rows.length).map(([name,rows])=>'<h4 class="cal-source-group">'+esc(name)+'</h4>'+calVisRowsHTML(rows)).join('')}<p class="cal-source-note">Häkchen steuern die Anzeige. Anbieter und Kontoname stehen unter der jeweiligen Liste.</p>${calSourceSettingsHTML()}</div></details>`;
}
window.__calUnifiedVisAll=function(show){
  const h=calHiddenSet();[...calSourceRows('event'),...calSourceRows('task')].forEach(r=>{const key=r.kind+'::'+r.ref;if(show)h.delete(key);else h.add(key)});
  if(show)['tasks','fristen','followups'].forEach(ref=>h.delete('pseudo::'+ref));
  calSaveHidden(h);window.openCalendarFullView();
};

// Optionen der konkreten Liste (Kalender/Aufgabenliste) einer Verbindung - für „gezielt speichern".
function storageCalendarOptions(connId,kind,selectedRef){
  const conn=calConnectionsCache.find(c=>c.id===connId);
  const cals=conn?(conn.calendars||[]).filter(c=>c.kind===kind):[];
  if(!cals.length)return '<option value="">(Standardliste)</option>';
  return cals.map(c=>`<option value="${escAttr(c.remoteId)}" ${c.remoteId===selectedRef?'selected':''}>${esc(c.name||'(ohne Name)')}</option>`).join('');
}
// Verbindungs-Auswahl (Speicherort) + abhängige Listen-Auswahl (welcher Kalender / welche Aufgabenliste).
function storageSelectHTML(idPrefix,selectedConnId,kind,selectedCalRef,existing=false){
  if(!window.__wieOnline())return '';
  kind=kind==='task'?'task':'event';
  const local=calLocalEnabled(kind),preferred=calSourcePreferences[kind==='event'?'defaultCalendar':'defaultTasks'];
  if(!calConnectionsCache.length&&local&&!existing)return '';
  let sel=selectedConnId||'local',ref=selectedCalRef||'';
  if(!existing&&!local&&(!selectedConnId||sel==='local')){sel=preferred?.connectionId||'';ref=preferred?.calendarRef||''}
  const conns=calConnectionsCache.filter(c=>(c.calendars||[]).some(list=>list.kind===kind));
  let opts=conns.map(c=>`<option value="${escAttr(c.id)}" ${c.id===sel?'selected':''}>${esc(calConnectionLabel(c))}</option>`).join('');
  if(existing&&sel!=='local'&&!conns.some(c=>c.id===sel))opts+=`<option value="${escAttr(sel)}" selected>Bestehende Verbindung (nicht verfügbar)</option>`;
  const localOption=(local||(existing&&sel==='local'))?`<option value="local" ${sel==='local'?'selected':''}>Lokal (nur in dieser Software)${!local?' – bestehender Eintrag':''}</option>`:'';
  if(!localOption&&!conns.some(c=>c.id===sel)&&!existing)opts='<option value="" selected>Online-Standardziel nicht verfügbar</option>'+opts;
  const listLabel=kind==='task'?'Aufgabenliste':'Kalender';
  return `<div class="review-field" style="grid-column:1/-1"><label>Speicherort</label><select id="${idPrefix}Connection" ${existing?'disabled':''} onchange="window.__storageConnChange('${idPrefix}','${kind}')">${localOption}${opts}</select>${!local?'<small>Lokales Speicherziel ausgeschaltet. Neue Einträge werden online gespeichert.</small>':''}</div>
    <div class="review-field" id="${idPrefix}CalendarField" style="grid-column:1/-1${sel==='local'?';display:none':''}"><label>${listLabel}</label><select id="${idPrefix}Calendar" ${existing?'disabled':''}>${storageCalendarOptions(sel,kind,ref)}</select></div>`;
}
// Verbindung gewechselt -> Listen-Dropdown neu befüllen bzw. bei „Lokal" ausblenden.
window.__storageConnChange=function(idPrefix,kind){
  const conn=(document.getElementById(idPrefix+'Connection')||{}).value;
  const field=document.getElementById(idPrefix+'CalendarField');
  const sel=document.getElementById(idPrefix+'Calendar');
  if(!field||!sel)return;
  if(!conn||conn==='local'){field.style.display='none';return;}
  field.style.display='';
  sel.innerHTML=storageCalendarOptions(conn,kind==='task'?'task':'event','');
};
// Anlagen-Liste fuer den NOCH NICHT gespeicherten Neu-Zustand (kein Server-Endpunkt noetig, reine
// In-Memory-Liste aus echten File-Objekten) - gemeinsam fuer Termin- und Aufgaben-Formular.
function pendingAttachmentsHTML(kind,onlyRows=false){
  const list=kind==='calendar'?calFormPendingFiles:todoFormPendingFiles;
  const rows=list.map((f,i)=>`<div class="attach-row"><span class="attach-icon">📎</span><span class="attach-name">${esc(f.name)}</span><span class="attach-size">${f.size?Math.ceil(f.size/1024)+' KB':''}</span><button type="button" class="attach-remove" title="Entfernen" aria-label="Entfernen" onclick="window.__pendingAttachmentRemove('${kind}',${i})">×</button></div>`).join('');
  if(onlyRows)return rows?`<div class="attach-box">${rows}</div>`:'';
  return `${rows?`<div class="attach-box">${rows}</div>`:'<div class="attach-empty">Keine Anlagen.</div>'}<label class="attach-upload-btn">+ Datei hinzufügen<input type="file" style="display:none" onchange="window.__pendingAttachmentAdd('${kind}',this)"></label><button type="button" class="attach-upload-btn pending-file-explorer-btn" title="Datei aus dem Datei-Explorer der Software übernehmen" onclick="window.__dokDateiNeben(this,'Als Anlage übernehmen')">Aus Datei-Explorer</button>`;
}
window.__pendingAttachmentAdd=function(kind,input){
  const file=input.files&&input.files[0];
  if(!file)return;
  (kind==='calendar'?calFormPendingFiles:todoFormPendingFiles).push(file);
  const box=document.getElementById(kind==='calendar'?'calPendingAttachments':'todoPendingAttachments');
  if(box){box.innerHTML=pendingAttachmentsHTML(kind);if(kind==='todo'&&todoWorkActive())todoWorkAttachmentsPolish(box)}
};
window.__pendingAttachmentRemove=function(kind,index){
  (kind==='calendar'?calFormPendingFiles:todoFormPendingFiles).splice(index,1);
  const box=document.getElementById(kind==='calendar'?'calPendingAttachments':'todoPendingAttachments');
  if(box){box.innerHTML=pendingAttachmentsHTML(kind);if(kind==='todo'&&todoWorkActive())todoWorkAttachmentsPolish(box)}
};
/* Benachrichtigungs-Standard eines Termins (Nutzerwunsch): 9 Uhr am Termintag, bei Ganztags-
   terminen am Vortag um 9 Uhr. data-auto=1 heisst "noch der Standard" -> bei Datums-/Ganztags-
   Wechsel automatisch neu berechnen, bis der Nutzer das Feld selbst anfasst. */
window.__calSyncReminder=function(){
  const f=document.getElementById('calNewReminder');if(!f||f.dataset.auto!=='1')return;
  const sd=(document.getElementById('calNewStartDate')||{}).value;if(!sd)return;
  const ad=!!(document.getElementById('calNewAllDay')||{}).checked;
  const b=new Date(sd+'T09:00:00');if(ad)b.setDate(b.getDate()-1);
  f.value=localDateKey(b)+'T09:00';
};
async function renderCalendarForm(ev){
  const desktopTarget=calDesktopActive()?document.getElementById('calFullNewForm'):null,desktopRequest=calDesktop.detailLoad;
  const mobileTarget=calMobileActive()?document.getElementById('calFullNewForm'):null,mobileRequest=calMobile.load;
  const day=ev.startAt?toLocalInputDate(ev.startAt):(calFullSelectedDay||localDateKey(new Date()));
  // Ganztags-Termine speichern das Ende exklusiv (Tag NACH dem letzten Tag); im Formular den INKLUSIVEN
  // Endtag zeigen (ein Tag zurueck), wenn das Ende exakt Mitternacht ist und nach dem Beginn liegt.
  let endDay=ev.endAt?toLocalInputDate(ev.endAt):day;
  if(ev.endAt&&ev.allDay){const en=new Date(ev.endAt),st=new Date(ev.startAt);if(!isNaN(en)&&en>st&&en.getHours()===0&&en.getMinutes()===0&&en.getSeconds()===0){en.setDate(en.getDate()-1);endDay=localDateKey(en);}}
  const rule=parseRecurrenceRule(ev.recurrenceRule);
  const caseLabels=await knownCaseLabels();
  const attachmentsHTML=calFormEditId?await attachmentsSectionHTML('calendar',calFormEditId):`<div id="calPendingAttachments">${pendingAttachmentsHTML('calendar')}</div>`;
  // Nutzerwunsch: das Bearbeiten eines GESPEICHERTEN Termins oeffnet das Formular INLINE unterhalb
  // des Termineintrags (im Akkordeon-Slot der Tagesagenda) statt im Formularbereich OBERHALB der
  // Liste. Neuanlage sowie Termine, die nicht in der aktuellen Tagesliste stehen (z. B. Bearbeiten
  // aus der Wochen-/Tagesansicht-Detailkarte), nutzen weiterhin #calFullNewForm - dort existiert
  // kein Akkordeon-Slot.
  if(desktopTarget&&(!desktopTarget.isConnected||desktopRequest!==calDesktop.detailLoad))return;
  if(mobileTarget&&(!mobileTarget.isConnected||mobileRequest!==calMobile.load||document.querySelector('[data-mobile-chat-layer]')))return;
  const inlineTarget=!calMobileActive()&&!calDesktopActive()&&calFormEditId?document.getElementById(`calagendaDetail-${calFormEditId}`):null;
  if(inlineTarget){
    const top=document.getElementById('calFullNewForm');
    if(top)top.innerHTML='';
    calFullExpandedEventId=calFormEditId; // Karten-Klick klappt das Formular wie ein Detail wieder zu
    const card=document.querySelector(`.calagenda-card[data-event-id="${CSS.escape(calFormEditId)}"]`);
    if(card)card.classList.add('expanded');
  }
  (inlineTarget||document.getElementById('calFullNewForm')).innerHTML=`
    <div class="card cal-mform-keep" style="margin:10px 0">
      <div class="review-grid cal-form-grid" style="grid-template-columns:repeat(2,1fr)">
        <div class="review-field" style="grid-column:1/-1"><label>Titel</label><input id="calNewTitle" value="${escAttr(ev.title||'')}" placeholder="z. B. Vor-Ort-Termin bei Max Mustermann"></div>
        ${caseSelectHTML('calNew',caseLabels,ev.caseLabel||'',true,ev.caseId||'')}
        ${(function(){var _dc=(typeof calFormEditId!=='undefined'&&calFormEditId==null&&typeof window.__defaultCalendar==='function')?window.__defaultCalendar():null;return storageSelectHTML('calNew',ev.connectionId||(_dc&&_dc.connectionId)||'local','event',ev.calendarRef||(_dc&&_dc.calendarRef)||'',!!calFormEditId);})()}
        <div class="review-field"><label>Datum (Beginn)</label><input id="calNewStartDate" type="date" value="${escAttr(day)}" onchange="window.__calSyncReminder()"></div>
        <div class="review-field"><label>Uhrzeit (Beginn)</label><input id="calNewStartTime" type="time" value="${escAttr(ev.startAt?toLocalInputTime(ev.startAt):'09:00')}"></div>
        <div class="review-field"><label>Datum (Ende)</label><input id="calNewEndDate" type="date" value="${escAttr(endDay)}"></div>
        <div class="review-field"><label>Uhrzeit (Ende)</label><input id="calNewEndTime" type="time" value="${escAttr(ev.endAt?toLocalInputTime(ev.endAt):'10:00')}"></div>
        <div class="review-field cal-allday-field" style="grid-column:1/-1"><label class="cal-allday-label"><input type="checkbox" id="calNewAllDay" ${ev.allDay?'checked':''} onchange="window.__calSyncReminder()">Ganztägig – ohne feste Uhrzeit</label></div>
        <div class="review-field" style="grid-column:1/-1"><label>Benachrichtigung (Erinnerung – leer = keine)</label><input id="calNewReminder" type="datetime-local" data-auto="${calFormEditId||ev.reminderAt?'0':'1'}" value="${escAttr(ev.reminderAt?(toLocalInputDate(ev.reminderAt)+'T'+toLocalInputTime(ev.reminderAt)):calFormEditId?'':(function(){const b=new Date(day+'T09:00:00');if(ev.allDay)b.setDate(b.getDate()-1);return localDateKey(b)+'T09:00';})())}" oninput="this.dataset.auto='0'"></div>
        <div class="review-field"><label>Ort</label><input id="calNewLocation" value="${escAttr(ev.location||'')}" placeholder="z. B. Rathausplatz 1, Musterstadt"></div>
        <div class="review-field"><label>Online-Link (optional)</label><input id="calNewOnlineUrl" type="url" value="${escAttr(ev.onlineUrl||'')}" placeholder="z. B. https://meet.google.com/…"></div>
        ${colorPickerHTML('calNew',ev.color||'',true)}
        <div class="review-field" style="grid-column:1/-1"><label>Notiz</label><textarea id="calNewDescription" rows="2" oninput="window.__autoGrowNotiz(this)">${esc(ev.description||'')}</textarea></div>
        ${recurrencePickerHTML('calNew',rule)}
      </div>
      <div class="review-field"><label>Anlagen</label>${attachmentsHTML}</div>
      <div class="button-row" style="justify-content:flex-end"><button type="button" class="btn" onclick="window.__calendarSaveForm()">${calFormEditId?'Änderungen speichern':'Termin speichern'}</button><button type="button" class="btn secondary" onclick="calFormEditId=null;var f=document.getElementById('calFullNewForm'),t=f&&f.dataset.gdpLinkedToken||'';if(t&&typeof window.__goalDecisionPlanningCancelLinkedAction==='function')window.__goalDecisionPlanningCancelLinkedAction('calendar',t);if(f)delete f.dataset.gdpLinkedToken;var d=this.closest('.calagenda-detail');if(d){d.innerHTML=''}else if(f){f.innerHTML=''}">Abbrechen</button></div>
    </div>`;
  if(calMobileActive())return calMobileAdoptForm(ev);
  if(calDesktopActive())return calDesktopForm(ev);
  autoGrowNotiz(document.getElementById('calNewDescription'));
  /* Vollbildmaske auf dem Telefon (Nutzerwunsch 03.08.2026, "als eigene Seite"): der Weg vom
     Formular bis zum Fensterkoerper wird markiert (.cal-mform-path), die Formularkarte selbst
     traegt .cal-mform-keep - das CSS blendet alles abseits des Pfads aus. Aufgeraeumt wird
     ZENTRAL vom Waechter der Mobil-Schale (MOBILE_FORM_STATE_CLASSES): verschwindet die Karte
     (Speichern/Abbrechen/Ansichtswechsel bauen neu auf), fliegt auch die Fensterklasse. Am
     Schreibtisch existiert nichts davon - mobile-online-active fehlt dort. */
  try{
    document.querySelectorAll('.cal-mform-path').forEach(el=>el.classList.remove('cal-mform-path'));
    if(document.documentElement.classList.contains('mobile-online-active')){
      const modal=document.getElementById('modal');
      const body=document.getElementById('modalBody');
      let n=(inlineTarget||document.getElementById('calFullNewForm'));
      if(modal&&body&&n){
        while(n&&n!==body){n.classList.add('cal-mform-path');n=n.parentElement;}
        modal.classList.add('calendar-mobile-form-open');
        body.scrollTop=0;
        return;
      }
    }
  }catch(_e){}
  if(inlineTarget)inlineTarget.scrollIntoView({block:'nearest',behavior:'smooth'});
}
window.__calendarSaveForm=async function(){
  if(calDesktopActive()&&!calDesktopValid())return;
  if(calMobileActive()&&!calMobileValidForm())return;
  const title=(document.getElementById('calNewTitle').value||'').trim();
  if(!title){toast('Bitte einen Titel angeben.');return}
  const allDay=document.getElementById('calNewAllDay').checked;
  const startDate=document.getElementById('calNewStartDate').value;
  const endDate=document.getElementById('calNewEndDate').value||startDate;
  if(!startDate){toast('Bitte ein Datum angeben.');return}
  const startAt=composeLocalIso(startDate,allDay?'00:00':document.getElementById('calNewStartTime').value);
  // Ganztags-Termine exklusiv speichern (Ende = Tag NACH dem gewaehlten Endtag um 00:00), damit ein
  // 1-Tages-Ganztagstermin start!=ende hat und Mehrtagestermine korrekt spannen (iCalendar/Outlook-Konvention).
  let endAt;
  if(allDay){const ed=new Date((endDate||startDate)+'T00:00:00');ed.setDate(ed.getDate()+1);endAt=composeLocalIso(localDateKey(ed),'00:00');}
  else endAt=composeLocalIso(endDate,document.getElementById('calNewEndTime').value);
  const remEl=document.getElementById('calNewReminder');
  let reminderAt='';
  if(remEl&&remEl.value){const mm=String(remEl.value).split('T');reminderAt=composeLocalIso(mm[0],mm[1]||'09:00');}
  const linkedToken=!calFormEditId?(document.getElementById('calFullNewForm')?.dataset.gdpLinkedToken||''):'';
  const linkedMeta=linkedToken&&typeof window.__goalDecisionPlanningGetLinkedAction==='function'
    ?window.__goalDecisionPlanningGetLinkedAction('calendar',linkedToken)
    :null;
  const payload={title,description:document.getElementById('calNewDescription').value||'',location:document.getElementById('calNewLocation').value||'',onlineUrl:document.getElementById('calNewOnlineUrl').value||'',color:document.getElementById('calNewColor').value||'',startAt,endAt,allDay,reminderAt,recurrenceRule:recurrenceRuleFromForm('calNew'),caseId:selectedCaseId('calNewCaseLabel'),caseLabel:document.getElementById('calNewCaseLabel').value||'',connectionId:document.getElementById('calNewConnection')?.value,calendarRef:document.getElementById('calNewCalendar')?.value||''};
  if(linkedMeta)Object.assign(payload,{sourceModule:linkedMeta.sourceModule,sourceId:linkedMeta.sourceId,sourceType:linkedMeta.sourceType,sourceRef:linkedMeta.sourceRef,linkedActionKind:linkedMeta.actionKind||linkedMeta.followupKind,followupKind:linkedMeta.followupKind});
  if(calMobileActive())return calMobileSave(payload,linkedMeta,startDate);
  if(calDesktopActive())return calDesktopSave(payload,linkedMeta,startDate);
  return planLegacySave('calendar',payload,linkedMeta,{startDate});
};
window.__calendarDeleteEvent=async function(id,isRecurring){
  if(!confirm(isRecurring?'Dies ist ein wiederkehrender Termin - die gesamte Serie wird gelöscht. Fortfahren?':'Diesen Termin wirklich löschen?'))return;
  try{await calRemove(id);await window.openCalendarFullView();scheduleMiniRender()}catch(error){toast(error.message||'Termin konnte nicht gelöscht werden.')}
};
window.__calendarDoSync=async function(){
  toast('Kalender wird synchronisiert …');
  try{await calSync();toast('Kalender synchronisiert.');await window.openCalendarFullView()}
  catch(err){toast(err.message||'Synchronisierung fehlgeschlagen.')}
};
window.__calendarImportIcs=async function(input){
  const file=input.files&&input.files[0];
  if(!file)return;
  try{
    const text=await file.text();
    const comps=parseIcsComponents(text).filter(c=>c.type==='VEVENT');
    let count=0;
    for(const comp of comps){
      const ev=componentToEvent(comp);
      if(!ev.title||!ev.startAt)continue;
      await calCreate(ev);
      count++;
    }
    toast(`${count} ${count===1?'Termin':'Termine'} importiert.`);
    input.value='';
    await window.openCalendarFullView();
    scheduleMiniRender();
  }catch(error){toast(error.message||'ICS-Datei konnte nicht importiert werden.')}
};
// Export beruecksichtigt den aktuell aktiven Fall-Filter (calFullFilter) - dieselbe Erwartung wie
// bei jedem anderen "was ich gerade sehe"-Export in der App, kein separater Auswahldialog noetig.
window.__calendarExportIcs=async function(){
  const events=(await calEventsRaw()).filter(e=>itemMatchesCase(e,calFullFilter));
  if(!events.length){toast('Keine Termine zum Exportieren vorhanden.');return}
  const ics=buildIcsCalendar(events.map(eventToIcsLines),'Betreuungsbüro Kalender');
  let fname='';try{if(typeof window.__fnTplName==='function')fname=window.__fnTplName('kalenderIcs',{});}catch(_e){}
  downloadText((fname||`${fileTimestamp()} Kalender`)+'.ics',ics,'text/calendar');
  toast(`${events.length} ${events.length===1?'Termin':'Termine'} als ICS exportiert.`);
};

/* ===== Aufgaben-Pilot: mobile Ansichten auf dem gemeinsamen Fundament ===== */
const todoMobile={screen:'list',items:[],selected:null,returnTo:null,search:'',status:'open',due:'all',priority:'all',list:'all',type:'all',searchOpen:false,scroll:0,form:null,snapshot:'',busy:false,load:0,error:''};
function todoMobileActive(){return document.documentElement.classList.contains('mobile-online-active')&&!!window.__mobileUI}
function todoMobileNode(tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n}
function todoMobileButton(label,onClick,extra={}){return window.__mobileUI.button({label,onClick,...extra})}
function todoMobileDay(value){if(!value)return '';const d=new Date(value);return Number.isNaN(d.getTime())?'':toLocalInputDate(d)}
function todoMobileListKey(t){return calTodoSourceKey(t)}
function todoMobileLists(){return calSourceRows('task').filter(r=>r.ref!=='fristen'||r.kind!=='local').map(r=>({...r,key:r.kind+'::'+r.ref,titleName:r.name,name:calSourceLabel(r)}))}
function todoMobileListName(t){return todoMobileLists().find(r=>r.key===todoMobileListKey(t))?.name||'Lokale Aufgaben'}
function todoMobileFilter(items,filters=todoMobile,now=new Date()){
  const today=toLocalInputDate(now),weekEnd=new Date(now);weekEnd.setDate(now.getDate()+((7-now.getDay())%7));const sunday=toLocalInputDate(weekEnd);
  const hidden=calHiddenSet(),query=String(filters.search||'').trim().toLocaleLowerCase('de');
  return items.filter(t=>{
    if(!calTodoVisible(t)||hidden.has('pseudo::'+todoPseudoKind(t).list)||hidden.has(todoMobileListKey(t))||!itemMatchesCase(t,filters.caseFilter??todoFullFilter))return false;
    if(filters.status==='open'&&t.done||filters.status==='done'&&!t.done)return false;
    if(filters.priority!=='all'&&(t.priority||'normal')!==filters.priority)return false;
    if(filters.type!=='all'&&todoItemType(t)!==filters.type)return false;
    if(filters.list!=='all'&&todoMobileListKey(t)!==filters.list)return false;
    const day=todoMobileDay(t.dueAt);
    if(filters.due==='overdue'&&(!day||day>=today||t.done))return false;
    if(filters.due==='today'&&day!==today)return false;
    if(filters.due==='week'&&(!day||day<today||day>sunday))return false;
    if(filters.due==='none'&&day)return false;
    return !query||[t.title,t.description,itemCaseLabel(t),todoMobileListName(t)].join(' ').toLocaleLowerCase('de').includes(query);
  });
}
function todoMobileSorted(){
  const items=todoMobileFilter(todoMobile.items),order=todoManualOrderGet(),known=new Set(order);
  if(todoSortMode==='manual'){todoMobile.items.forEach(t=>{if(!known.has(t.id)){order.push(t.id);known.add(t.id)}});todoManualOrderSet(order)}
  const pos=new Map(order.map((id,i)=>[id,i])),rank={high:0,normal:1,low:2};
  const due=(a,b)=>String(a.dueAt||'9999').localeCompare(String(b.dueAt||'9999'));
  items.sort((a,b)=>{
    if(!!a.done!==!!b.done)return a.done?1:-1;
    if(todoSortMode==='manual')return(pos.get(a.id)??1e9)-(pos.get(b.id)??1e9);
    if(todoSortMode==='title')return String(a.title||'').localeCompare(String(b.title||''),'de',{sensitivity:'base'});
    if(todoSortMode==='priority')return((rank[a.priority]??1)-(rank[b.priority]??1))||due(a,b);
    return due(a,b);
  });todoDisplayedIds=items.map(t=>t.id);return items;
}
/* Aufgaben-Arbeitsbereich: ein gemeinsamer Entwurf für Desktop, Tablet und Telefon. */
const todoWork={panel:null,id:null,trail:[],filterDraft:null,listDraft:null,returnId:null,pending:null,load:0,detailLoad:0,message:'',origin:null,scroll:0,loading:false};
const todoWorkDue={all:'Alle Fälligkeiten',overdue:'Überfällig',today:'Heute',week:'Diese Woche',none:'Ohne Termin'};
const todoWorkPriority={high:'Hoch',normal:'Normal',low:'Niedrig'};
function todoWorkRoot(){return document.getElementById('todoWorkspace')}
function todoWorkActive(){return !!document.querySelector('#modal:not(.hidden) #todoWorkspace')}
function todoWorkIcon(name){
  const shapes={search:'<circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 5 5"/>',plus:'<path d="M12 5v14M5 12h14"/>',x:'<path d="m6 6 12 12M6 18 18 6"/>',left:'<path d="m14 6-6 6 6 6"/>',right:'<path d="m10 6 6 6-6 6"/>',up:'<path d="m6 14 6-6 6 6"/>',down:'<path d="m6 10 6 6 6-6"/>',more:'<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',filter:'<path d="M4 7h8m4 0h4M4 17h3m4 0h9M12 4v6M7 14v6"/>',check:'<path d="m5 12 4 4L19 6"/>',flag:'<path d="M5 21V3m0 1c5-4 9 4 14 0v10c-5 4-9-4-14 0"/>',calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4m8-4v4M3 11h18"/>',clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',user:'<circle cx="12" cy="8" r="4"/><path d="M5 21v-2a7 7 0 0 1 14 0v2"/>',repeat:'<path d="m17 2 4 4-4 4M3 11V8a2 2 0 0 1 2-2h16M7 22l-4-4 4-4m14-1v3a2 2 0 0 1-2 2H3"/>',reset:'<path d="M3 10a9 9 0 1 1 2 8M3 4v6h6"/>',edit:'<path d="m16 3 5 5-13 13H3v-5Z"/>',download:'<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',upload:'<path d="M12 16V4m-5 5 5-5 5 5M4 16v5h16v-5"/>',trash:'<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/>',link:'<path d="m10 13 4-4m-5 7-2 2a4 4 0 0 1-6-6l5-5a4 4 0 0 1 6 0m0 10a4 4 0 0 0 6 0l5-5a4 4 0 0 0-6-6l-2 2"/>',list:'<path d="M9 6h12M9 12h12M9 18h12M3 6h1M3 12h1M3 18h1"/>',alert:'<circle cx="12" cy="12" r="9"/><path d="M12 7v6m0 4h.01"/>',paperclip:'<path d="m21 11-8 8a6 6 0 0 1-9-9l9-9a4 4 0 0 1 6 6l-9 9a2 2 0 0 1-3-3l8-8"/>',palette:'<path d="M12 3a9 9 0 1 0 0 18h1a2 2 0 0 0 0-4h-1a2 2 0 0 1 0-4h4a5 5 0 0 0 0-10Z"/><path d="M6 10h.01M9 6h.01M14 6h.01"/>'};
  if(name==='task'||name==='followup')return calEntryIconHTML(name==='task'?'tasks':'followups');
  return `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${shapes[name]||shapes.list}</svg>`;
}
function todoWorkButton(label,action,icon='',cls='',attrs=''){return `<button type="button" class="at-button ${cls}" data-tw="${action}" ${attrs}>${icon?todoWorkIcon(icon):''}<span>${esc(label)}</span></button>`}
function todoWorkIB(label,action,icon,attrs=''){return `<button type="button" class="at-icon-button" aria-label="${escAttr(label)}" data-tw="${action}" ${attrs}>${todoWorkIcon(icon)}</button>`}
function todoWorkSelect(label,key,options,value,scope='filter'){return `<label class="at-field">${esc(label)}<span class="at-select-wrap"><select data-tw-${scope}="${key}" aria-label="${escAttr(label)}">${options.map(([v,l])=>`<option value="${escAttr(v)}" ${v===value?'selected':''}>${esc(l)}</option>`).join('')}</select>${todoWorkIcon('down')}</span></label>`}
function todoWorkCount(n){return n+(n===1?' Eintrag':' Einträge')}
function todoWorkColor(t){return calTodoColor(t)}
function todoWorkMessage(message){todoWork.message=message;const root=todoWorkRoot();if(!root)return;root.querySelectorAll('.at-feedback').forEach(n=>n.remove());if(!message)return;const box=todoMobileNode('div','at-feedback');box.setAttribute('role','status');box.innerHTML=`<span>${esc(message)}</span>${todoWorkIB('Meldung schließen','dismiss','x')}`;const anchor=root.querySelector(todoWork.panel?'.at-panel-head':'.at-resultbar');anchor?.after(box)}
function todoWorkMount(){
  todoMobileInstallCloseGuard();
  let root=todoWorkRoot();if(root){document.getElementById('modal').classList.remove('hidden');return root;}
  root=todoMobileNode('div','todo-workspace todo-full-list mobile-module-view');root.id='todoWorkspace';root.dataset.mobileModule='tasks';
  root.innerHTML=`<header class="at-header"><div><h1>Aufgaben</h1><p>Aufgaben und Wiedervorlagen im Blick</p></div><div class="at-header-actions">${todoWorkButton('Werkzeuge','tools','more','at-tools-button','aria-label="Werkzeuge" title="Werkzeuge"')}${todoWorkButton('Neue Aufgabe','new','plus','at-primary','aria-label="Neue Aufgabe"')}${todoWorkIB('Aufgaben schließen','exit','x')}</div></header><div class="at-searchbar"><label class="at-search">${todoWorkIcon('search')}<input type="search" id="todoWorkSearch" aria-label="Aufgaben durchsuchen" placeholder="Titel, Notiz, Fall oder Liste suchen">${todoWorkIB('Suche löschen','clear-search','x','hidden')}</label>${todoWorkButton('Filter','filter','filter','','aria-label="Filter"')}</div><div class="at-layout"><aside class="at-sidebar" aria-label="Aufgaben eingrenzen"></aside><main class="at-main"><div class="at-toolbar"><div class="at-status" aria-label="Aufgabenstatus"></div><label class="at-sort">${todoWorkIcon('list')}<select id="todoWorkSort" aria-label="Aufgaben sortieren"><option value="due">Fälligkeit</option><option value="priority">Priorität</option><option value="title">Titel A–Z</option><option value="manual">Manuell</option></select></label></div><div class="at-active-filters"></div><div class="at-resultbar"><span class="at-result-count" role="status"></span><span class="at-date"></span></div><div class="at-load-error" role="alert" hidden></div><div class="at-rows"></div></main><aside class="at-panel" aria-label="Aufgabendetails" hidden></aside></div><footer class="at-footer"><span class="at-connection-status"></span><span class="at-footer-hint">Klick auf einen Eintrag für Details</span></footer>`;
  const modal=document.getElementById('modal'),body=document.getElementById('modalBody');body.classList.remove('mobile-top-view-body-v171');body.replaceChildren(root);modal.dataset.mobileView='tasks';modal.dataset.mobileViewProfile='bespoke';modal.classList.remove('hidden','todo-mobile-form-open');document.getElementById('modalTitle').textContent='Aufgaben';
  root.addEventListener('click',todoWorkClick);root.addEventListener('change',todoWorkChange);
  root.querySelector('#todoWorkSearch').addEventListener('input',event=>{todoMobile.search=event.target.value;todoWork.scroll=0;todoWorkRows();todoWorkSidebar();});
  root.addEventListener('keydown',event=>{if(event.key==='Enter'&&!event.isComposing&&todoMobile.form?.contains(event.target)&&event.target.matches('input:not([type]),input[type=text],input[type=number]')){event.preventDefault();window.__todoSaveForm()}});
  root.addEventListener('dragstart',event=>{const row=event.target.closest('[data-todo-id]');if(row&&todoSortMode==='manual'&&!todoMobile.form){todoDragId=row.dataset.todoId;event.dataTransfer.effectAllowed='move';event.dataTransfer.setData('text/plain',todoDragId)}else event.preventDefault()});
  root.addEventListener('dragover',event=>{const row=event.target.closest('[data-todo-id]');if(!row||!todoDragId||row.dataset.todoId===todoDragId)return;event.preventDefault();root.querySelectorAll('.at-drop,.at-drop-after').forEach(n=>n.classList.remove('at-drop','at-drop-after'));const r=row.getBoundingClientRect();row.classList.add(event.clientY<r.top+r.height/2?'at-drop':'at-drop-after')});
  root.addEventListener('drop',event=>{const row=event.target.closest('[data-todo-id]');if(!row||!todoDragId)return;event.preventDefault();const id=todoDragId,vis=todoDisplayedIds.filter(v=>v!==id),at=vis.indexOf(row.dataset.todoId);if(at>=0){vis.splice(at+(row.classList.contains('at-drop-after')?1:0),0,id);todoReorderVisible(vis);todoWorkRows()}todoDragId=null});
  root.addEventListener('dragend',()=>{todoDragId=null;root.querySelectorAll('.at-drop,.at-drop-after').forEach(n=>n.classList.remove('at-drop','at-drop-after'))});
  return root;
}
async function todoWorkOpen(){
  if(todoMobile.form&&(todoMobile.form.isConnected||document.querySelector('[data-mobile-chat-layer]')))return;
  const existing=todoWorkActive();if(!existing){todoWork.panel=null;todoWork.id=null;todoWork.trail=[];todoMobile.returnTo=null;todoMobile.form=null;todoWork.message=''}
  todoWorkMount();const generation=++todoWork.load;todoWork.loading=true;todoWorkRender();
  try{const [,,items,attachments]=await Promise.all([loadCalConnections(),knownCaseLabels(),todoItems({strict:true}),isOnline()?attMapLaden('todo'):null]);if(generation!==todoWork.load||!todoWorkActive()||todoMobile.form)return;todoMobile.items=items.filter(t=>['task','followup'].includes(todoItemType(t)));todoWork.attachments=attachments||{};todoMobile.error=''}
  catch(err){if(generation!==todoWork.load||!todoWorkActive())return;todoMobile.error=err.message||'Aufgaben konnten nicht geladen werden.'}
  finally{if(generation===todoWork.load)todoWork.loading=false}
  if(!todoWorkActive()||todoMobile.form)return;
  if(todoWork.panel==='detail'&&!todoMobile.items.some(t=>t.id===todoWork.id)){todoWork.panel=null;todoWork.id=null}
  todoWorkRender();
}
function todoWorkRows(){
  const root=todoWorkRoot();if(!root)return;const items=todoMobileSorted(),today=toLocalInputDate(new Date()),main=root.querySelector('.at-main'),scroll=main.scrollTop;
  root.querySelector('#todoWorkSort').value=todoSortMode;root.querySelector('[data-tw=clear-search]').hidden=!todoMobile.search;
  root.querySelector('.at-status').innerHTML=[['open','Offen'],['done','Erledigt'],['all','Alle']].map(([v,l])=>`<button type="button" data-tw="status" data-value="${v}" aria-pressed="${todoMobile.status===v}">${l}<span class="at-count">${todoMobileFilter(todoMobile.items,{...todoMobile,status:v}).length}</span></button>`).join('');
  root.querySelector('.at-result-count').textContent=todoWork.loading?'Aufgaben werden geladen …':todoWorkCount(items.length);root.querySelector('.at-date').textContent=new Date().toLocaleDateString('de-DE',{weekday:'short',day:'numeric',month:'long',year:'numeric'});
  const chips=[['caseFilter',todoFullFilter!=='__all__'?(knownCaseRecordsCache.find(c=>c.id===todoFullFilter)?.label||'Ausgewählter Fall'):''],['due',todoMobile.due!=='all'?todoWorkDue[todoMobile.due]:''],['priority',todoMobile.priority!=='all'?todoWorkPriority[todoMobile.priority]:''],['type',todoMobile.type!=='all'?(todoMobile.type==='task'?'Aufgaben':'Wiedervorlagen'):''],['list',todoMobile.list!=='all'?(todoMobileLists().find(r=>r.key===todoMobile.list)?.name||'Aufgabenliste'):'']];
  root.querySelector('.at-active-filters').innerHTML=chips.filter(([,l])=>l).map(([k,l])=>`<button type="button" class="at-chip" data-tw="clear-filter" data-key="${k}" aria-label="Filter entfernen: ${escAttr(l)}">${esc(l)}${todoWorkIcon('x')}</button>`).join('')+(todoMobileLists().some(r=>calHiddenSet().has(r.key))?todoWorkButton('Listen eingeschränkt','lists','list','at-chip'):'');
  const error=root.querySelector('.at-load-error');error.hidden=!todoMobile.error;error.innerHTML=todoMobile.error?`${esc(todoMobile.error)} Bereits geladene Einträge bleiben sichtbar. ${todoWorkButton('Erneut laden','reload','reset')}`:'';
  let last='',html='';items.forEach((t,i)=>{const day=todoMobileDay(t.dueAt),overdue=!!day&&day<today&&!t.done,type=todoItemType(t),group=t.done?'Erledigt':!day?'Ohne Termin':overdue?'Überfällig':day===today?'Heute':'Später';
    if(todoSortMode==='due'&&group!==last){html+=`<h3 class="at-group ${overdue?'at-overdue':''}">${group}</h3>`;last=group}
    const attrs=`data-id="${escAttr(t.id)}"`;html+=`<article class="at-row ${t.done?'at-done':''} ${todoWork.id===t.id?'at-selected':''}" data-todo-id="${escAttr(t.id)}" ${todoSortMode==='manual'?'draggable="true"':''}><label class="at-checkbox"><input type="checkbox" data-tw-complete="${escAttr(t.id)}" aria-label="${escAttr(t.title)} ${t.done?'wieder öffnen':'erledigen'}" ${t.done?'checked':''}></label><button type="button" class="at-open-row" data-tw="detail" ${attrs} aria-label="Details: ${escAttr(t.title)}"><span class="at-row-title"><span class="at-type-icon ${type==='followup'?'at-followup':''}">${todoWorkIcon(type)}</span><span class="at-title-text">${esc(calEntryTitle({itemType:type,title:t.title}))}</span></span><span class="at-context"><span class="at-case">${esc(itemCaseLabel(t)||'Ohne Fall')}</span><span>·</span><span><span class="at-dot" style="background:${escAttr(todoWorkColor(t))}"></span>${esc(todoMobileListName(t))}</span></span>${t.description?`<span class="at-excerpt">${esc(t.description)}</span>`:''}<span class="at-meta"><span class="at-due ${overdue?'at-overdue':day===today?'at-today':''}">${todoWorkIcon(overdue?'alert':'calendar')}${day===today?'Heute':day?esc(fmtDateDE(t.dueAt)):'Ohne Termin'}</span><span class="at-priority-${['high','low'].includes(t.priority)?t.priority:'normal'}">${todoWorkIcon('flag')}${todoWorkPriority[t.priority]||'Normal'}</span>${t.recurrenceRule?`<span>${todoWorkIcon('repeat')}Serie</span>`:''}${(t.attachments||todoWork.attachments?.[t.id]||[]).length?`<span>${todoWorkIcon('paperclip')}${(t.attachments||todoWork.attachments[t.id]).length}</span>`:''}${type==='followup'?'<span>Wiedervorlage</span>':''}</span></button><div class="at-row-end">${todoSortMode==='manual'?`<div class="at-moves">${todoWorkIB('Nach oben: '+t.title,'move-up','up',attrs+(i===0?' disabled':''))}${todoWorkIB('Nach unten: '+t.title,'move-down','down',attrs+(i===items.length-1?' disabled':''))}</div>`:''}${todoWorkIB('Aktionen: '+t.title,'detail','right',attrs)}</div></article>`;
  });root.querySelector('.at-rows').innerHTML=html||`<div class="at-empty">${todoWorkIcon('task')}<p>${todoWork.loading?'Aufgaben werden geladen …':'Keine passenden Aufgaben.'}</p>${todoWork.loading?'':todoWorkButton('Filter anpassen','filter','filter')}</div>`;main.scrollTop=scroll;
}
function todoWorkSidebar(){
  const root=todoWorkRoot();if(!root)return;
  root.querySelector('.at-sidebar').innerHTML=`${todoWorkSelect('Fall auswählen','caseFilter',[['__all__','Alle Fälle'],...knownCaseRecordsCache.map(c=>[c.id,knownCaseDisplay(c)])],todoFullFilter)}<nav class="at-side-nav" aria-label="Fälligkeit">${Object.entries(todoWorkDue).map(([v,l])=>`<button type="button" data-tw="due" data-value="${v}" aria-pressed="${todoMobile.due===v}">${todoWorkIcon(v==='overdue'?'alert':v==='none'?'list':'calendar')}<span>${l}</span><span class="at-count">${todoMobileFilter(todoMobile.items,{...todoMobile,due:v}).length}</span></button>`).join('')}</nav><section><h3>Meine Aufgabenlisten</h3>${todoMobileLists().map(r=>`<label class="at-side-check"><input type="checkbox" data-tw-visible="${escAttr(r.key)}" ${calHiddenSet().has(r.key)||calSourceRowDisabled(r)?'':'checked'} ${calSourceRowDisabled(r)?'disabled':''}><span class="at-dot" style="background:${escAttr(calRefColor(r.kind,r.ref))}"></span><span>${esc(r.name)}</span></label>`).join('')}${todoWorkButton('Listen & Farben','lists','palette')}</section><section><h3>Eintragsarten</h3><nav class="at-side-nav">${[['all','Alle Einträge','list'],['task','Aufgaben','task'],['followup','Wiedervorlagen','followup']].map(([v,l,i])=>`<button type="button" data-tw="type" data-value="${v}" aria-pressed="${todoMobile.type===v}">${todoWorkIcon(i)}${l}</button>`).join('')}</nav></section>`;
}
function todoWorkRender(){
  if(todoMobile.form?.isConnected)return;
  const root=todoWorkMount();root.dataset.mobileScreen=todoWork.panel||'list';root.querySelector('#todoWorkSearch').value=todoMobile.search;root.querySelector('.at-layout').classList.toggle('at-has-panel',!!todoWork.panel);root.querySelector('.at-panel').hidden=!todoWork.panel;
  root.querySelector('.at-connection-status').textContent=isOnline()?'Aufgaben im Online-Modus':'Aufgaben in dieser Software';root.querySelector('.at-footer-hint').textContent=todoSortMode==='manual'?'Ziehen oder Pfeile: Reihenfolge ändern':'Klick auf einen Eintrag für Details';
  todoWorkSidebar();todoWorkRows();todoWorkPanel();todoWorkMessage(todoWork.message);
}
function todoWorkHead(title,subtitle='',nav=''){return `<header class="at-panel-head">${todoWork.trail.length?todoWorkIB('Zurück','back','left'):''}<div><h2>${esc(title)}</h2><small>${esc(subtitle)}</small></div>${nav}${!todoWork.trail.length?todoWorkIB(todoMobile.returnTo?'Zurück zum Kalender':'Detailbereich schließen','back','x'):''}</header>`}
function todoWorkPanel(){
  const panel=todoWorkRoot()?.querySelector('.at-panel');if(!panel||!todoWork.panel||todoMobile.form?.isConnected)return;
  if(todoWork.panel==='detail'){todoWorkDetailContent(panel);return}
  if(todoWork.panel==='filter'){
    const f=todoWork.filterDraft;panel.innerHTML=todoWorkHead('Filter','Aufgaben gezielt eingrenzen')+`<div class="at-panel-body"><section><h3>Fälligkeit</h3><div class="at-filter-options">${Object.entries(todoWorkDue).map(([v,l])=>todoWorkButton(l,'draft-due','','',`data-value="${v}" aria-pressed="${f.due===v}"`)).join('')}</div></section><section><h3>Eingrenzen</h3><div class="at-field-grid"><div class="at-wide">${todoWorkSelect('Fall','caseFilter',[['__all__','Alle Fälle'],...knownCaseRecordsCache.map(c=>[c.id,knownCaseDisplay(c)])],f.caseFilter,'draft')}</div>${todoWorkSelect('Priorität','priority',[['all','Alle Prioritäten'],...Object.entries(todoWorkPriority)],f.priority,'draft')}${todoWorkSelect('Eintragsart','type',[['all','Alle Einträge'],['task','Aufgaben'],['followup','Wiedervorlagen']],f.type,'draft')}<div class="at-wide">${todoWorkSelect('Aufgabenliste','list',[['all','Alle eingeblendeten Listen'],...todoMobileLists().map(r=>[r.key,r.name])],f.list,'draft')}</div></div></section>${f.search?`<p class="at-hint">Suche: ${esc(f.search)}</p>`:''}${todoWorkButton('Listen & Farben','lists','palette','at-quiet')}</div><div class="at-panel-foot at-panel-actions">${todoWorkButton('Anwenden · '+todoWorkCount(todoMobileFilter(todoMobile.items,f).length),'apply-filter','check','at-primary')}${todoWorkButton('Zurücksetzen','reset-filter','reset')}</div>`;
  }else if(todoWork.panel==='lists'){
    const d=todoWork.listDraft;panel.innerHTML=todoWorkHead('Listen & Farben','Sichtbarkeit und persönliche Farben')+`<div class="at-panel-body"><div class="at-filter-options">${todoWorkButton('Alle anzeigen','all-lists','check')}${todoWorkButton('Keine anzeigen','no-lists')}</div><div class="at-color-row"><label for="todoWorkDefaultColor">Standardfarbe</label><input type="color" id="todoWorkDefaultColor" value="${escAttr(d.colors.default||CAL_DEFAULT_COLOR)}" aria-label="Standardfarbe">${todoWorkIB('Standardfarbe zurücksetzen','reset-default','reset')}</div>${todoMobileLists().map(r=>`<div class="at-color-row"><label><input type="checkbox" data-tw-list="${escAttr(r.key)}" ${d.hidden.has(r.key)||calSourceRowDisabled(r)?'':'checked'} ${calSourceRowDisabled(r)?'disabled':''} aria-label="${escAttr(r.name)}">${calSourceCopyHTML({...r,name:r.titleName})}${calSourceRowDisabled(r)?'<small class="cal-source-off">Ausgeschaltet</small>':''}</label><input type="color" aria-label="Farbe: ${escAttr(r.name)}" data-tw-color="${escAttr(r.key)}" value="${escAttr(d.colors[r.kind]?.[r.ref]||d.colors.default||CAL_DEFAULT_COLOR)}">${todoWorkIB('Farbe zurücksetzen: '+r.name,'reset-color','reset',`data-key="${escAttr(r.key)}"`)}</div>`).join('')}<p class="at-hint">Ausgeblendete Einträge bleiben gespeichert. Die Farben gelten auch im Kalender.</p></div><div class="at-panel-foot at-panel-actions">${todoWorkButton('Übernehmen','apply-lists','check','at-primary')}${todoWorkButton('Abbrechen','back')}</div>`;
  }else if(todoWork.panel==='sources'){panel.innerHTML=todoWorkHead('Lokale Speicherziele','Anzeige und neue Einträge')+'<div class="at-panel-body">'+calSourceSettingsHTML()+'</div>';panel.querySelector('details')?.setAttribute('open','');
  }else if(todoWork.panel==='tools'){
    panel.innerHTML=todoWorkHead('Werkzeuge','Import, Export und Synchronisierung')+`<div class="at-panel-body"><div class="at-action-list">${todoWorkButton('Listen & Farben','lists','palette')}${isOnline()?todoWorkButton('Lokale Speicherziele','sources','list'):''}<label class="at-button at-upload">${todoWorkIcon('upload')}<span>ICS importieren</span><input type="file" class="at-file-input" data-tw-import accept=".ics,text/calendar" aria-label="ICS-Datei importieren"></label>${todoWorkButton('Alle Aufgaben des Fallfilters als ICS exportieren','export','download')}</div><p class="at-hint">Der Export enthält auch erledigte und ausgeblendete Aufgaben des gewählten Falls. Wiedervorlagen lassen sich einzeln in den Details exportieren.</p>${isOnline()?`<section><h3>Synchronisierung</h3>${todoWorkButton('Aufgaben synchronisieren','sync','reset')}</section>`:''}</div>`;
  }
}
async function todoWorkDetailContent(panel){
  const t=todoMobile.items.find(x=>x.id===todoWork.id);if(!t){todoWork.panel=null;todoWorkRender();return}
  const id=t.id,generation=++todoWork.detailLoad,index=todoDisplayedIds.indexOf(id),type=todoItemType(t),rule=recurrenceLabel(t.recurrenceRule)||'Keine Wiederholung';
  panel.innerHTML=todoWorkHead(type==='followup'?'Wiedervorlage':'Aufgabe',todoMobile.returnTo?'Aus dem Kalender':todoMobileListName(t)+(index>=0?' · '+(index+1)+' von '+todoDisplayedIds.length:''),todoMobile.returnTo?'':`${todoWorkIB('Vorheriger Eintrag','prev','left',index<=0?'disabled':'')}${todoWorkIB('Nächster Eintrag','next','right',index<0||index>=todoDisplayedIds.length-1?'disabled':'')}`)+`<div class="at-panel-body"><span class="at-chip">${todoWorkIcon(type)}${t.done?'Erledigt':(type==='followup'?'Wiedervorlage':'Aufgabe')+' · Offen'}</span><h2>${esc(calEntryTitle({itemType:type,title:t.title}))}</h2><dl class="at-detail-meta">${[['user','Fall',itemCaseLabel(t)||'Ohne Fall'],['flag','Priorität',todoWorkPriority[t.priority]||'Normal'],['calendar','Fällig am',t.dueAt?fmtDateDE(t.dueAt):'Ohne Termin'],['clock','Bearbeitungsstart',t.startAt?fmtDateDE(t.startAt):'Nicht festgelegt'],['list','Aufgabenliste',todoMobileListName(t)],['repeat','Wiederholung',rule]].map(([i,k,v])=>`<div><dt>${todoWorkIcon(i)}${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl><section><h3>Notiz</h3><p class="at-note">${esc(t.description||'Keine Notiz hinterlegt.')}</p>${todoWorkSource(t)}</section><section><h3>Anlagen</h3><div class="at-detail-attachments" aria-live="polite">Anlagen werden geladen …</div></section>${t.recurrenceRule&&!t.done?'<p class="at-message">Beim Erledigen rückt diese Serienaufgabe auf die nächste Fälligkeit vor, solange die Serie weiterläuft.</p>':''}<div class="at-panel-actions">${todoWorkButton('Als ICS exportieren','export-single','download','at-quiet')}${todoWorkButton('Löschen','delete','trash','at-quiet at-danger')}</div></div><div class="at-panel-foot at-panel-actions">${todoWorkButton(t.done?'Wieder öffnen':'Erledigen','complete',t.done?'reset':'check','at-primary')}${todoWorkButton('Bearbeiten','edit','edit')}</div>`;
  const host=panel.querySelector('.at-detail-attachments');try{const html=await attachmentsSectionHTML('todo',id,true);if(generation===todoWork.detailLoad&&host.isConnected){host.innerHTML=html;todoWorkAttachmentsPolish(host)}}catch(err){if(host.isConnected)host.textContent=err.message||'Anlagen konnten nicht geladen werden.'}
}
function todoWorkSource(t){if(!t.sourceModule&&!t.sourceRef&&!t.sourceId)return '';const source={goalDecisionPlanning:'Wünsche und Bedarfe',documents:'Dokument',document:'Dokument',mail:'E-Mail',email:'E-Mail',task:'Aufgabe'}[t.sourceModule]||'Fallakte';return `<div class="at-source">${todoWorkIcon('link')}<span>Quelle: ${source}</span></div>`}
function todoWorkShow(panel,id){
  return todoMobileLeave(()=>{if((panel==='edit'&&todoWork.panel==='detail')||(panel==='lists'&&['filter','tools'].includes(todoWork.panel)))todoWork.trail.push({panel:todoWork.panel,id:todoWork.id});else todoWork.trail=[];
    todoWork.origin=document.activeElement;todoWork.panel=panel;todoWork.id=id??todoWork.id;todoMobile.selected=todoWork.id;todoWork.message='';
    if(panel==='filter')todoWork.filterDraft={...todoMobile,caseFilter:todoFullFilter};if(panel==='lists')todoWork.listDraft={hidden:calHiddenSet(),colors:JSON.parse(JSON.stringify(calColorPrefs()))};
    todoWorkRender();todoWorkRoot()?.querySelector('.at-panel-head button')?.focus();
  });
}
function todoWorkBack(){return todoMobileLeave(()=>{
  const previous=todoWork.trail.pop();todoFormEditId=null;todoFormPendingFiles=[];
  if(previous){todoWork.panel=previous.panel;todoWork.id=previous.id}else if(todoMobile.returnTo){const back=todoMobile.returnTo;todoMobile.returnTo=null;todoWork.panel=null;back();return}else{todoWork.panel=null;todoWork.id=null}
  todoWork.message='';todoWorkRender();const root=todoWorkRoot();if(!todoWork.panel){const row=[...root.querySelectorAll('[data-tw=detail]')].find(n=>n.dataset.id===todoWork.returnId);(row||root.querySelector('#todoWorkSearch')).focus()}else root.querySelector('.at-panel-head button')?.focus();
})}
function todoWorkDiscard(){const host=todoMobile.form,token=host?.dataset.gdpLinkedToken;if(token&&window.__goalDecisionPlanningCancelLinkedAction)window.__goalDecisionPlanningCancelLinkedAction('task',token);todoMobile.form=null;todoFormPendingFiles=[];todoFormEditId=null;todoWork.pending=null}
function todoWorkLeave(proceed){
  if(todoMobile.busy||todoMobile.attachmentBusy||todoWork.editLoading){todoWorkMessage('Bitte warten, bis der Vorgang abgeschlossen ist.');return}
  if(!todoMobileDirty()){todoMobile.form=null;return proceed()}
  todoWork.pending=proceed;const panel=todoWorkRoot()?.querySelector('.at-panel');if(!panel)return;
  panel.querySelector('.at-inline-confirm')?.remove();const box=todoMobileNode('div','at-inline-confirm');box.setAttribute('role','alert');box.innerHTML=`<strong>Änderungen verwerfen?</strong><p>Die noch nicht gespeicherten Eingaben gehen verloren.</p><div class="at-panel-actions">${todoWorkButton('Weiter bearbeiten','keep','edit')}${todoWorkButton('Änderungen verwerfen','discard','trash','at-danger')}</div>`;panel.querySelector('.at-panel-head').after(box);box.querySelector('button').focus();
}
async function todoWorkEdit(id,prefill){
  return todoMobileLeave(async()=>{
    if(!todoWorkActive())await todoWorkOpen();
    const request=todoWork.editRequest=(todoWork.editRequest||0)+1,origin=todoWorkRoot();
    const t=id?(await todoItems({strict:true})).find(t=>t.id===id):{title:'',description:'',dueAt:'',startAt:'',priority:'normal',recurrenceRule:'',...(prefill||{})};
    if(request!==todoWork.editRequest||origin!==todoWorkRoot()||!todoWorkActive())return;
    if(!t){todoWorkMessage('Aufgabe nicht mehr vorhanden.');return}
    if(todoWork.panel==='detail')todoWork.trail=[{panel:'detail',id:todoWork.id}];else todoWork.trail=[];
    todoWork.returnId=todoWork.id;todoWork.panel='edit';todoWork.id=id||null;todoMobile.selected=id||null;todoFormEditId=id||null;todoFormPendingFiles=[];todoWork.message='';++todoWork.load;todoWork.loading=false;
    const root=todoWorkMount();root.querySelector('.at-layout').classList.add('at-has-panel');const panel=root.querySelector('.at-panel');panel.hidden=false;panel.innerHTML=todoWorkHead(id?'Aufgabe bearbeiten':'Neue Aufgabe','Wird geladen …')+'<div class="at-panel-body"><div id="todoFullNewForm"></div></div>';
    todoWork.editLoading=true;try{await renderTodoForm(t)}catch(err){todoWorkMessage(err.message||'Formular konnte nicht geladen werden.')}finally{todoWork.editLoading=false}
  });
}
function todoWorkAdoptForm(t,formLabel){
  const root=todoWorkRoot(),host=document.getElementById('todoFullNewForm'),editor=host.querySelector('.todo-editor'),grid=editor.querySelector('.cal-form-grid'),fields=[...grid.children],used=new Set();
  editor.className='at-form';editor.removeAttribute('style');editor.querySelector('.todo-editor-actions')?.remove();grid.replaceChildren();grid.className='at-editor-fields';grid.removeAttribute('style');
  for(const [title,ids] of [['Aufgabe',['todoNewTitle','todoNewCaseLabel','todoNewPriority']],['Termin & Wiederholung',['todoNewStart','todoNewDue','todoNewRecurFreq','todoNewRecurDetails']],['Zuordnung',['todoNewConnection','todoNewCalendar']],['Notiz',['todoNewDescription']]]){
    const section=todoMobileNode('section');section.append(todoMobileNode('h3','',title));const rows=todoMobileNode('div','at-field-grid');section.append(rows);
    for(const id of ids){const f=fields.find(n=>n.id===id||n.querySelector('#'+id));if(f&&!used.has(f)){used.add(f);f.removeAttribute('style');f.classList.add('at-field');if(['todoNewTitle','todoNewRecurFreq','todoNewRecurDetails','todoNewConnection','todoNewCalendar','todoNewDescription'].includes(id))f.classList.add('at-wide');rows.append(f)}}if(rows.children.length)grid.append(section);
  }
  fields.filter(f=>!used.has(f)).forEach(f=>grid.append(f));
  const attachments=editor.querySelector(':scope>.review-field');if(attachments){attachments.className='at-form-attachments';attachments.querySelector('label').outerHTML='<h3>Anlagen</h3>';const area=todoMobileNode('div');area.id='todoMobileAttachments';while(attachments.children.length>1)area.append(attachments.children[1]);attachments.append(area)}
  const recur=document.getElementById('todoNewRecurDetails'),freq=document.getElementById('todoNewRecurFreq');const updateRecurrence=()=>{recur.style.display=freq.value?'':'none';for(const id of ['todoNewRecurInterval','todoNewRecurUntil'])document.getElementById(id).disabled=!freq.value};freq.addEventListener('change',updateRecurrence);updateRecurrence();
  if(recur){const interval=document.getElementById('todoNewRecurInterval'),until=document.getElementById('todoNewRecurUntil');interval.style.width='';until.style.flex='';const inner=todoMobileNode('div','at-field-grid');for(const [label,input] of [['Intervall',interval],['Enddatum (optional)',until]]){const wrap=todoMobileNode('label','at-field',label);wrap.append(input);inner.append(wrap)}const unit=todoMobileNode('span');unit.id='todoNewRecurUnit';unit.hidden=true;recur.replaceChildren(inner,unit)}
  const panel=root.querySelector('.at-panel');panel.querySelector('.at-panel-head').outerHTML=todoWorkHead(todoFormEditId?formLabel+' bearbeiten':'Neue '+formLabel,'Noch nicht gespeichert');
  const error=todoMobileNode('div','at-error');error.id='todoMobileFormError';error.hidden=true;error.setAttribute('role','alert');host.prepend(error);
  const foot=todoMobileNode('div','at-panel-foot at-panel-actions');foot.innerHTML=todoWorkButton(todoFormEditId?'Änderungen speichern':'Aufgabe speichern','save','check','at-primary')+todoWorkButton('Abbrechen','back');panel.append(foot);
  host.insertAdjacentHTML('beforeend',todoWorkSource(t));
  editor.querySelectorAll('.review-field').forEach(field=>{const label=field.querySelector(':scope>label'),input=field.querySelector('input,select,textarea');if(label&&input?.id)label.htmlFor=input.id});
  editor.querySelectorAll('select').forEach(input=>{const wrap=todoMobileNode('span','at-select-wrap');input.before(wrap);wrap.append(input);wrap.insertAdjacentHTML('beforeend',todoWorkIcon('down'))});
  if(todoFormEditId&&isOnline())todoWorkLockStorage(t);
  const title=document.getElementById('todoNewTitle');title.required=true;root.dataset.mobileScreen='form';todoMobile.screen='form';todoMobile.form=host;todoMobile.snapshot=todoMobileSnapshot();todoWorkAttachmentsPolish(host);title.focus();
}
function todoWorkLockStorage(t){
  for(const [suffix,value] of [['Connection',t.connectionId||'local'],['Calendar',t.calendarRef||'']]){const el=document.getElementById('todoNew'+suffix);if(!el)continue;if(![...el.options].some(o=>o.value===value)){const o=todoMobileNode('option','',value||'In dieser Software');o.value=value;el.append(o)}el.value=value;el.disabled=true}
  const field=document.getElementById('todoNewConnection')?.closest('.review-field');if(field&&!field.querySelector('.at-hint'))field.append(todoMobileNode('p','at-hint','Die bestehende Zuordnung bleibt erhalten. Für eine andere Liste eine neue Aufgabe anlegen.'));
}
function todoWorkAttachmentsPolish(root){
  root.querySelectorAll('button.attach-upload-btn').forEach(button=>{if(!button.getAttribute('onclick')?.includes('__dokDateiNeben'))return;button.onclick=()=>{const input=button.previousElementSibling?.querySelector('input[type=file]')||button.parentElement.querySelector('input[type=file]');const caseId=selectedCaseId('todoNewCaseLabel'),label=document.getElementById('todoNewCaseLabel')?.value||'';return window.__dokDateiEinfuegen(input,'Als Anlage übernehmen',caseId?{area:'case',caseId,label}:{area:'office',caseId:''})}});
  root.querySelectorAll('.attach-icon').forEach(n=>n.innerHTML=todoWorkIcon('paperclip'));
  root.querySelectorAll('.attach-upload-btn').forEach(n=>{n.classList.add('at-button');const input=n.querySelector('input[type=file]');if(input){n.classList.add('at-upload');input.removeAttribute('style');input.className='at-file-input';input.setAttribute('aria-label','Datei hinzufügen')}});
}
async function todoWorkAttachment(action,id,value){
  return planAttachmentAction('todo',id,action,value,{busy:todoMobile.busy||todoMobile.attachmentBusy,current:()=>todoMobile.form,pending:()=>todoFormPendingFiles,setBusy:on=>{todoMobile.attachmentBusy=on},refresh:todoMobileRefreshAttachments,error:todoWorkFormError});
}
function todoWorkFormError(message){const el=document.getElementById('todoMobileFormError');if(el){el.textContent=message;el.hidden=!message;if(message)el.scrollIntoView({block:'nearest'})}else todoWorkMessage(message)}
async function todoWorkStatus(id,checked){
  return todoMobileLeave(async()=>{if(todoMobile.busy)return;todoMobile.busy=true;const root=todoWorkRoot();root?.setAttribute('aria-busy','true');try{const saved=await todoSetDone(id,checked);if(checked&&!saved.done)todoWork.message='Nächste Fälligkeit: '+fmtDateDE(saved.dueAt);await todoWorkOpen();scheduleMiniRender()}catch(err){todoWorkMessage(err.message||'Status konnte nicht geändert werden.');todoWorkRows()}finally{todoMobile.busy=false;root?.removeAttribute('aria-busy')}});
}
async function todoWorkDelete(id){
  if(todoMobile.busy)return;const t=todoMobile.items.find(t=>t.id===id);if(!t)return;
  if(!confirm((todoItemType(t)==='followup'?'Diese Wiedervorlage':'Diese Aufgabe')+' wirklich löschen?'))return;
  todoMobile.busy=true;try{await todoRemove(id);todoWork.id=null;todoWork.panel=null;todoWork.trail=[];if(todoMobile.returnTo){const back=todoMobile.returnTo;todoMobile.returnTo=null;await back()}else await todoWorkOpen();scheduleMiniRender()}catch(err){todoWorkMessage(err.message||'Aufgabe konnte nicht gelöscht werden.')}finally{todoMobile.busy=false}
}
async function todoWorkClick(event){
  const el=event.target.closest('[data-tw]');if(!el||el.disabled)return;const action=el.dataset.tw,id=el.dataset.id||todoWork.id;
  try{
    if(action==='keep'){todoWork.pending=null;todoWorkRoot().querySelector('.at-inline-confirm')?.remove();document.getElementById('todoNewTitle')?.focus();return}
    if(action==='discard'){const next=todoWork.pending;todoWorkDiscard();return next?.()}
    if(action==='back')return todoWorkBack();if(action==='exit')return window.closeModal();if(action==='dismiss'){todoWorkMessage('');return}
    if(action==='new')return await todoWorkEdit(null);if(action==='edit')return await todoWorkEdit(id);if(action==='save')return await window.__todoSaveForm();
    if(action==='detail'){todoWork.returnId=id;return todoWorkShow('detail',id)}
    if(action==='prev'||action==='next'){const index=todoDisplayedIds.indexOf(todoWork.id),next=todoDisplayedIds[index+(action==='prev'?-1:1)];if(next)todoWorkShow('detail',next);return}
    if(['filter','lists','tools','sources'].includes(action))return todoWorkShow(action);
    if(action==='complete'){const t=todoMobile.items.find(t=>t.id===id);if(t)return await todoWorkStatus(id,!t.done)}
    if(action==='delete')return await todoWorkDelete(id);
    if(action==='export-single')return await window.__todoExportSingleIcs(id);if(action==='export')return await window.__todoExportIcs();
    if(action==='reload')return await todoWorkOpen();
    if(action==='sync'){const origin=todoWorkRoot();el.disabled=true;todoWorkMessage('Aufgaben werden synchronisiert …');try{await todoSync();if(origin!==todoWorkRoot()||!todoWorkActive())return;await todoWorkOpen();todoWorkMessage('Aufgaben synchronisiert.')}catch(err){todoWorkMessage(err.message||'Synchronisierung fehlgeschlagen.')}finally{el.disabled=false}return}
    if(action==='draft-due'){todoWork.filterDraft.due=el.dataset.value;todoWorkPanel();return}
    if(action==='reset-filter'){Object.assign(todoWork.filterDraft,{caseFilter:'__all__',due:'all',priority:'all',type:'all',list:'all',search:''});todoWorkPanel();return}
    if(action==='apply-filter'){const d=todoWork.filterDraft;['due','priority','type','list','search'].forEach(k=>todoMobile[k]=d[k]);todoFullFilter=d.caseFilter;todoWork.panel=null;todoWorkRender();return}
    if(action==='all-lists'||action==='no-lists'){todoMobileLists().forEach(r=>todoWork.listDraft.hidden[action==='all-lists'?'delete':'add'](r.key));if(action==='all-lists')['tasks','followups'].forEach(ref=>todoWork.listDraft.hidden.delete('pseudo::'+ref));todoWorkPanel();return}
    if(action==='reset-default'){todoWork.listDraft.colors.default=CAL_DEFAULT_COLOR;todoWorkPanel();return}
    if(action==='reset-color'){const r=todoMobileLists().find(r=>r.key===el.dataset.key);if(r)delete (todoWork.listDraft.colors[r.kind]||{})[r.ref];todoWorkPanel();return}
    if(action==='apply-lists'){calSaveHidden(todoWork.listDraft.hidden);calSaveColorPrefs(todoWork.listDraft.colors);scheduleMiniRender();todoWorkBack();return}
    return todoMobileLeave(()=>{
      if(action==='status'){todoMobile.status=el.dataset.value;todoFullShowDone=todoMobile.status!=='open'}
      if(action==='due')todoMobile.due=el.dataset.value;if(action==='type')todoMobile.type=el.dataset.value;
      if(action==='clear-search')todoMobile.search='';if(action==='clear-filter'){if(el.dataset.key==='caseFilter')todoFullFilter='__all__';else todoMobile[el.dataset.key]='all'}
      if(action==='move-up'||action==='move-down'){const vis=todoDisplayedIds.slice(),at=vis.indexOf(id),to=at+(action==='move-up'?-1:1);if(at>=0&&to>=0&&to<vis.length){vis.splice(to,0,vis.splice(at,1)[0]);todoReorderVisible(vis)}}
      if(todoWork.panel==='edit'){todoWork.panel=null;todoWork.id=null}todoWorkRender();
    });
  }catch(err){todoWorkMessage(err.message||'Aktion konnte nicht abgeschlossen werden.')}
}
function todoWorkChange(event){
  const el=event.target;if(el.matches('[data-tw-complete]')){const t=todoMobile.items.find(t=>t.id===el.dataset.twComplete),checked=el.checked;el.checked=!!t?.done;todoWorkStatus(el.dataset.twComplete,checked);return}
  if(el.id==='todoWorkSort'){todoSortMode=el.value;todoWorkRows();return}
  if(el.hasAttribute('data-tw-filter')){todoFullFilter=el.value;todoWorkRender();return}
  if(el.hasAttribute('data-tw-visible')){const hidden=calHiddenSet();hidden[el.checked?'delete':'add'](el.dataset.twVisible);calSaveHidden(hidden);todoWorkRows();todoWorkSidebar();scheduleMiniRender();return}
  if(el.hasAttribute('data-tw-draft')){todoWork.filterDraft[el.dataset.twDraft]=el.value;todoWorkRoot().querySelector('[data-tw=apply-filter] span').textContent='Anwenden · '+todoWorkCount(todoMobileFilter(todoMobile.items,todoWork.filterDraft).length);return}
  if(el.hasAttribute('data-tw-list')){todoWork.listDraft.hidden[el.checked?'delete':'add'](el.dataset.twList);return}
  if(el.id==='todoWorkDefaultColor'){todoWork.listDraft.colors.default=el.value;todoWorkPanel();return}
  if(el.hasAttribute('data-tw-color')){const r=todoMobileLists().find(r=>r.key===el.dataset.twColor);if(r){todoWork.listDraft.colors[r.kind]||={};todoWork.listDraft.colors[r.kind][r.ref]=el.value}return}
  if(el.hasAttribute('data-tw-import'))window.__todoImportIcs(el);
}

function todoMobileInstallCloseGuard(){
  if(window.closeModal?.__todoMobileGuard)return;
  const previous=window.closeModal;
  const guarded=function(){
    if(todoWorkActive())return todoWorkLeave(()=>{todoWorkDiscard();todoWork.panel=null;todoWork.id=null;++todoWork.load;previous.apply(this,arguments)});
    return previous.apply(this,arguments);
  };guarded.__todoMobileGuard=true;window.closeModal=guarded;
}
async function todoMobileOpen(){return todoWorkOpen()}
function todoMobileRenderList(){todoWork.panel=null;todoWork.id=null;todoMobile.screen='list';todoWorkRender()}
function todoMobileOpenFilter(){return todoWorkShow('filter')}
function todoMobileListSettings(){return todoWorkShow('lists')}
function todoMobileMore(){return todoWorkShow('tools')}
function todoMobileBack(){return todoWorkBack()}
async function todoMobileDetail(id){todoMobile.form=null;todoMobile.selected=id;todoMobile.screen='detail';todoWork.panel='detail';todoWork.id=id;todoWork.trail=[];todoWorkRender()}
async function todoMobileStatus(t,checked,button){return todoWorkStatus(t.id,checked)}
async function todoMobileDelete(id){return todoWorkDelete(id)}
function todoMobileSnapshot(){const form=todoMobile.form;return form?JSON.stringify([...form.querySelectorAll('input:not([type=file]),select,textarea')].map(el=>[el.id,el.type==='checkbox'?el.checked:el.value])):''}
function todoMobileDirty(){return !!todoMobile.form&&(todoMobileSnapshot()!==todoMobile.snapshot||todoFormPendingFiles.length>0)}
function todoMobileLeave(proceed){return todoWorkLeave(proceed)}
function todoMobileCancel(){return todoWorkBack()}
function todoMobileAdoptForm(t,formLabel){return todoWorkAdoptForm(t,formLabel)}
async function todoMobileRefreshAttachments(id){
  return planFormAttachments('todo',id,{current:()=>todoMobile.form,id:()=>todoFormEditId,pending:()=>todoFormPendingFiles,selector:'#todoMobileAttachments',render:(html,pending)=>html+(pending.length?'<div id="todoPendingAttachments">'+pendingAttachmentsHTML('todo',true)+'</div>':''),polish:host=>{if(todoWorkActive())todoWorkAttachmentsPolish(host)}});
}
window.addEventListener('mobileBeforeNavigate',event=>{
  if(!todoMobileActive()&&!todoWorkActive())return;
  if(!todoMobile.form?.isConnected){todoMobile.returnTo=null;return}
  const token=todoMobile.form.dataset.gdpLinkedToken;event.preventDefault();todoMobileLeave(()=>{todoMobile.form=null;todoFormPendingFiles=[];if(token&&window.__goalDecisionPlanningCancelLinkedAction)window.__goalDecisionPlanningCancelLinkedAction('task',token);event.detail.proceed()});
});
window.addEventListener('beforeunload',event=>{if(todoMobileDirty()||todoMobile.attachmentBusy){event.preventDefault();event.returnValue=''}});
window.addEventListener('keydown',event=>{
  if(event.key!=='Escape'||!todoWorkActive()||document.querySelector('#mobileOnlineSheet.is-open')||window.__userChat?.getState().open)return;
  event.preventDefault();event.stopImmediatePropagation();
  if(document.getElementById('dokDatWahl')){document.getElementById('dokDatNein')?.click();return}
  if(todoWork.pending){todoWork.pending=null;todoWorkRoot().querySelector('.at-inline-confirm')?.remove();document.getElementById('todoNewTitle')?.focus()}
  else if(todoWork.panel)todoWorkBack();else window.closeModal();
},true);
/* ===== Ende Aufgaben-Pilot ===== */

async function todoMobileSave(payload,linkedMeta,itemLabel){
  if(todoMobile.busy)return;
  if(todoMobile.attachmentBusy){toast('Bitte den laufenden Anlagen-Upload abwarten.');return}
  const host=todoMobile.form,error=document.getElementById('todoMobileFormError');
  const due=document.getElementById('todoNewDue'),start=document.getElementById('todoNewStart');
  const invalid=[...host.querySelectorAll('input,select,textarea')].find(el=>!el.disabled&&el.getClientRects().length&&!el.checkValidity());
  if(invalid){invalid.reportValidity();invalid.focus();return}
  if(start.value&&due.value&&start.value>due.value){error.hidden=false;error.textContent='Die Fälligkeit darf nicht vor dem Bearbeitungsstart liegen.';due.focus();return}
  const freq=document.getElementById('todoNewRecurFreq'),until=document.getElementById('todoNewRecurUntil');
  if(freq.value&&until.value&&due.value&&until.value<due.value){todoWorkFormError('Das Ende der Wiederholung darf nicht vor der ersten Fälligkeit liegen.');until.focus();return}
  let buttons=[],savedValue;
  return planFormSave('todo',payload,linkedMeta,{
    label:itemLabel,current:()=>todoMobile.form,busy:()=>todoMobile.busy||todoMobile.attachmentBusy,id:()=>todoFormEditId,setId:id=>{todoFormEditId=id},pending:()=>todoFormPendingFiles,error:todoWorkFormError,refresh:todoMobileRefreshAttachments,
    setBusy:on=>{todoMobile.busy=on;if(on){error.hidden=true;buttons=[...todoWorkRoot().querySelectorAll('button,input,select,textarea')].map(el=>[el,el.disabled]);buttons.forEach(([el])=>el.disabled=true)}else{buttons.forEach(([el,disabled])=>el.disabled=disabled);if(savedValue)todoWorkLockStorage(savedValue)}},
    saved:saved=>{savedValue=saved;todoMobile.items=todoMobile.items.filter(t=>t.id!==saved.id).concat(saved)},
    partial:saved=>{todoMobile.selected=saved.id;todoWork.id=saved.id;todoWork.panel='edit';scheduleMiniRender()},
    complete:async saved=>{delete host.dataset.gdpLinkedToken;todoMobile.form=null;todoMobile.selected=saved.id;todoMobile.screen='detail';todoFormEditId=null;todoWork.id=saved.id;todoWork.panel='detail';todoWork.trail=[];toast(itemLabel+' gespeichert.');await todoMobileOpen();scheduleMiniRender()}
  });
}

/* ===== Vollständige Aufgabenliste (im gemeinsamen #modal) ===== */
window.openTodoFullView=async function(){return todoWorkOpen()};
window.__todoFilterChange=function(v){todoFullFilter=v;return window.openTodoFullView()};
window.__todoShowDoneToggle=function(v){todoFullShowDone=v;todoMobile.status=v?'all':'open';return window.openTodoFullView()};
window.__todoSortChange=function(v){todoSortMode=['due','priority','title','manual'].includes(v)?v:'due';return window.openTodoFullView()};
// Verschiebt eine Aufgabe innerhalb der aktuell sichtbaren Reihenfolge um eine Position und
// schreibt die neue Ordnung zurueck (unsichtbare Aufgaben bleiben unberuehrt).
function todoMoveWithin(id,delta){
  const vis=todoDisplayedIds.slice();
  const i=vis.indexOf(id);if(i<0)return;
  const j=i+delta;if(j<0||j>=vis.length)return;
  vis.splice(j,0,vis.splice(i,1)[0]);
  todoReorderVisible(vis);
  window.openTodoFullView();
}
window.__todoMoveUp=function(id){todoMoveWithin(id,-1)};
window.__todoMoveDown=function(id){todoMoveWithin(id,1)};
let todoDragId=null;
window.__todoDragStart=function(e,id){todoDragId=id;try{e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',id)}catch(_e){}};
window.__todoDragOver=function(e,id){if(!todoDragId||todoDragId===id)return;e.preventDefault();try{e.dataTransfer.dropEffect='move'}catch(_e){}const row=e.currentTarget;row.classList.remove('todo-drop-before','todo-drop-after');const r=row.getBoundingClientRect();row.classList.add(e.clientY<r.top+r.height/2?'todo-drop-before':'todo-drop-after')};
window.__todoDragLeave=function(e){e.currentTarget.classList.remove('todo-drop-before','todo-drop-after')};
window.__todoDragEnd=function(){todoDragId=null;document.querySelectorAll('.todo-drop-before,.todo-drop-after').forEach(el=>el.classList.remove('todo-drop-before','todo-drop-after'))};
window.__todoDrop=function(e,targetId){
  e.preventDefault();
  const row=e.currentTarget;const before=row.classList.contains('todo-drop-before');
  row.classList.remove('todo-drop-before','todo-drop-after');
  const dragged=todoDragId;todoDragId=null;
  if(!dragged||dragged===targetId)return;
  const vis=todoDisplayedIds.filter(x=>x!==dragged);
  let ti=vis.indexOf(targetId);if(ti<0)ti=vis.length;
  vis.splice(before?ti:ti+1,0,dragged);
  todoReorderVisible(vis);
  window.openTodoFullView();
};
// Wiederkehrende Aufgabe: Abhaken rueckt auf die naechste Faelligkeit vor (done bleibt false) statt
// die Aufgabe abzuschliessen - siehe nextTodoOccurrence()-Kommentar weiter oben. Ohne berechenbare
// naechste Instanz (kein Faelligkeitsdatum, Serie zu Ende) verhaelt es sich wie bisher.
window.__todoFullToggle=async function(id,checked){
  if(calDesktopActive()&&calDesktop.busy)return;
  const fromCalendar=calDesktopActive();if(fromCalendar)calDesktop.busy=true;
  try{
    const saved=await todoSetDone(id,checked);
    if(checked&&!saved.done)toast(`Wiederkehrende Aufgabe – nächste Fälligkeit: ${fmtDateDE(saved.dueAt)}`);
    if(fromCalendar)await calDesktopTodoDetail(id);else await window.openTodoFullView();scheduleMiniRender();
  }catch(_e){toast('Aufgabe konnte nicht aktualisiert werden.')}finally{if(fromCalendar)calDesktop.busy=false}
};
window.__todoFullDelete=async function(id){
  if(!confirm('Diese Aufgabe wirklich löschen?'))return;
  try{await todoRemove(id);if(calDesktopActive()){calDesktop.todoId=null;await window.openCalendarFullView()}else await window.openTodoFullView();scheduleMiniRender()}catch(error){toast(error.message||'Eintrag konnte nicht gelöscht werden.')}
};
// Gemeinsames Formular fuer "Neue Aufgabe" UND "Bearbeiten" (todoFormEditId=null bzw. gesetzt) -
// gleiches Muster wie beim Kalender-Termin-Formular oben (siehe dortiger Kommentar zu
// todoFormPendingFiles/calFormPendingFiles - Anlagen bei "Neue Aufgabe" werden erst nach dem
// erfolgreichen Anlegen hochgeladen).
let todoFormEditId=null;
let todoFormPendingFiles=[];
window.__todoShowNewForm=function(prefill){
  if(todoWorkActive()||todoMobileActive())return todoWorkEdit(null,prefill);
  todoFormEditId=null;
  todoFormPendingFiles=[];
  return renderTodoForm({title:'',description:'',dueAt:'',startAt:'',priority:'normal',recurrenceRule:'',...(prefill||{})});
};
window.__todoShowEditForm=async function(id){
  if(todoWorkActive())return todoWorkEdit(id);
  if(calDesktopActive())return calDesktopTodoEdit(id);
  const t=(await todoItems()).find(x=>x.id===id);
  if(!t){toast('Aufgabe nicht gefunden.');return}
  todoFormEditId=id;
  await renderTodoForm(t);
};
async function renderTodoForm(t){
  const workOrigin=todoWorkActive()?todoWorkRoot():null,workRequest=todoWork.editRequest;
  const rule=parseRecurrenceRule(t.recurrenceRule);
  const formItemType=todoItemType(t);
  const formLabel=formItemType==='followup'?'Wiedervorlage':(formItemType==='deadline'?'Frist':'Aufgabe');
  const caseLabels=await knownCaseLabels();
  const attachmentsHTML=todoFormEditId?await attachmentsSectionHTML('todo',todoFormEditId):`<div id="todoPendingAttachments">${pendingAttachmentsHTML('todo')}</div>`;
  if(workOrigin&&(!todoWorkActive()||workOrigin!==todoWorkRoot()||workRequest!==todoWork.editRequest))return;
  if(todoMobileActive()&&!document.getElementById('todoFullNewForm'))todoMobileRenderList();
  const formHost=document.getElementById('todoFullNewForm');
  if(formHost)formHost.dataset.itemType=formItemType;
  document.getElementById('modal')?.classList.toggle('todo-mobile-form-open',!!todoFormEditId);
  if(todoFormEditId)document.getElementById('modalTitle').textContent=formLabel+' bearbeiten';
  document.getElementById('todoFullNewForm').innerHTML=`
    <div class="card todo-editor" style="margin:10px 0">
      <div class="review-grid cal-form-grid" style="grid-template-columns:repeat(2,1fr)">
        <div class="review-field" style="grid-column:1/-1"><label>Titel</label><input id="todoNewTitle" value="${escAttr(t.title||'')}" placeholder="z. B. Antrag bei Max Mustermann einreichen"></div>
        <div class="review-field"><label>Bearbeitungsstart</label><input id="todoNewStart" type="date" value="${escAttr(t.startAt?toLocalInputDate(t.startAt):'')}"></div>
        <div class="review-field"><label>Fällig am</label><input id="todoNewDue" type="date" value="${escAttr(t.dueAt?toLocalInputDate(t.dueAt):'')}"></div>
        <div class="review-field"><label>Priorität</label><select id="todoNewPriority"><option value="normal" ${(!t.priority||t.priority==='normal')?'selected':''}>Normal</option><option value="high" ${t.priority==='high'?'selected':''}>Hoch</option><option value="low" ${t.priority==='low'?'selected':''}>Niedrig</option></select></div>
        ${caseSelectHTML('todoNew',caseLabels,t.caseLabel||'',false,t.caseId||'')}
        ${(function(){var _dt=(typeof todoFormEditId!=='undefined'&&!todoFormEditId&&typeof window.__defaultTaskList==='function')?window.__defaultTaskList():null;return storageSelectHTML('todoNew',t.connectionId||(_dt&&_dt.connectionId)||'local','task',t.calendarRef||(_dt&&_dt.calendarRef)||'',!!todoFormEditId);})()}
        <div class="review-field" style="grid-column:1/-1"><label>Notiz</label><textarea id="todoNewDescription" rows="2" oninput="window.__autoGrowNotiz(this)">${esc(t.description||'')}</textarea></div>
        ${recurrencePickerHTML('todoNew',rule)}
      </div>
      <div class="review-field"><label>Anlagen</label>${attachmentsHTML}</div>
      <div class="button-row todo-editor-actions"><button type="button" class="btn" onclick="window.__todoSaveForm()">${todoFormEditId?'Änderungen speichern':formLabel+' speichern'}</button><button type="button" class="btn secondary" onclick="window.__todoCancelForm()">Abbrechen</button></div>
    </div>`;
  if(todoWorkActive()||todoMobileActive())todoMobileAdoptForm(t,formLabel);
  autoGrowNotiz(document.getElementById('todoNewDescription'));
}
window.__todoCancelForm=function(){
  if(calDesktopActive()&&calDesktop.todoId)return calDesktopLeave(()=>calDesktopTodoDetail(calDesktop.todoId));
  if((todoWorkActive()||todoMobileActive())&&todoMobile.form)return todoMobileCancel();
  todoFormEditId=null;
  const f=document.getElementById('todoFullNewForm'),token=f&&f.dataset.gdpLinkedToken||'';
  if(token&&typeof window.__goalDecisionPlanningCancelLinkedAction==='function')window.__goalDecisionPlanningCancelLinkedAction('task',token);
  if(f){delete f.dataset.gdpLinkedToken;delete f.dataset.itemType;f.innerHTML=''}
  document.getElementById('modal')?.classList.remove('todo-mobile-form-open');
  const title=document.getElementById('modalTitle');if(title)title.textContent='Aufgaben';
};
window.__todoSaveForm=async function(){
  const title=(document.getElementById('todoNewTitle').value||'').trim();
  if(!title){toast('Bitte einen Titel angeben.');document.getElementById('todoNewTitle').focus();document.getElementById('todoNewTitle').reportValidity();return}
  const dueDate=document.getElementById('todoNewDue').value;
  const startDate=document.getElementById('todoNewStart').value;
  const linkedToken=!todoFormEditId?(document.getElementById('todoFullNewForm')?.dataset.gdpLinkedToken||''):'';
  const linkedMeta=linkedToken&&typeof window.__goalDecisionPlanningGetLinkedAction==='function'
    ?window.__goalDecisionPlanningGetLinkedAction('task',linkedToken)
    :null;
  const todoForm=document.getElementById('todoFullNewForm');
  const itemType=String(linkedMeta?.itemType||todoForm?.dataset.itemType||'task');
  const itemLabel=itemType==='followup'?'Wiedervorlage':(itemType==='deadline'?'Frist':'Aufgabe');
  const payload={title,description:document.getElementById('todoNewDescription').value||'',dueAt:dueDate?composeLocalIso(dueDate,'00:00'):'',startAt:startDate?composeLocalIso(startDate,'00:00'):'',priority:document.getElementById('todoNewPriority').value||'normal',recurrenceRule:recurrenceRuleFromForm('todoNew'),caseId:selectedCaseId('todoNewCaseLabel'),caseLabel:document.getElementById('todoNewCaseLabel').value||'',connectionId:document.getElementById('todoNewConnection')?.value,calendarRef:document.getElementById('todoNewCalendar')?.value||''};
  if(itemType)payload.itemType=itemType;
  if(linkedMeta)Object.assign(payload,{sourceModule:linkedMeta.sourceModule,sourceId:linkedMeta.sourceId,sourceType:linkedMeta.sourceType,sourceRef:linkedMeta.sourceRef,linkedActionKind:linkedMeta.actionKind||linkedMeta.followupKind,followupKind:linkedMeta.followupKind});
  if((todoWorkActive()||todoMobileActive())&&todoMobile.form)return todoMobileSave(payload,linkedMeta,itemLabel);
  if(calDesktopActive()&&calDesktop.todoId)return calDesktopTodoSave(payload);
  return planLegacySave('todo',payload,linkedMeta,{itemType,label:itemLabel});
};
window.__todoDoSync=async function(){
  toast('Aufgaben werden synchronisiert …');
  try{await todoSync();toast('Aufgaben synchronisiert.');await window.openTodoFullView()}
  catch(err){toast(err.message||'Synchronisierung fehlgeschlagen.')}
};
window.__todoImportIcs=async function(input){
  const file=input.files&&input.files[0];
  if(!file)return;
  try{
    const text=await file.text();
    const comps=parseIcsComponents(text).filter(c=>c.type==='VTODO');
    let count=0;
    for(const comp of comps){
      const t=componentToTodo(comp);
      if(!t.title)continue;
      await todoCreate(t);
      count++;
    }
    toast(`${count} Aufgabe(n) importiert.`);
    input.value='';
    await window.openTodoFullView();
    scheduleMiniRender();
  }catch(error){toast(error.message||'ICS-Datei konnte nicht importiert werden.')}
};
// Export beruecksichtigt den aktuell aktiven Fall-Filter (todoFullFilter) - bewusst NICHT den
// "Erledigte anzeigen"-Sichtbarkeits-Filter (todoFullShowDone), da ein Export vollstaendig sein
// soll statt nur den gerade sichtbaren Ausschnitt widerzuspiegeln (STATUS:COMPLETED bildet den
// erledigt-Zustand im ICS ohnehin korrekt ab).
window.__todoExportIcs=async function(){
  const items=(await todoItems()).filter(t=>todoItemType(t)==='task'&&itemMatchesCase(t,todoFullFilter));
  if(!items.length){toast('Keine Aufgaben zum Exportieren vorhanden.');return}
  const ics=buildIcsCalendar(items.map(todoToIcsLines),'Betreuungsbüro Aufgaben');
  let fname='';try{if(typeof window.__fnTplName==='function')fname=window.__fnTplName('aufgabenIcs',{});}catch(_e){}
  downloadText((fname||`${fileTimestamp()} Aufgaben`)+'.ics',ics,'text/calendar');
  toast(`${items.length} Aufgabe(n) als ICS exportiert.`);
};
// Nutzerwunsch: EINZELNE Termine/Aufgaben als ICS exportieren (zusaetzlich zum Gesamt-Export der
// Werkzeugleiste) - exakt dieselbe Serialisierung, nur mit genau einer Komponente. Der
// Wiederimport laeuft ueber die bestehenden "ICS importieren"-Buttons beider Vollansichten
// (der Import-Parser liest jede ICS-Datei unabhaengig davon, ob sie 1 oder N Eintraege enthaelt).
function icsSafeFileName(title,fallback){
  return (String(title||'').replace(/[^\wäöüÄÖÜß-]+/g,'_').replace(/^_+|_+$/g,'').slice(0,40))||fallback;
}
window.__calendarExportSingleIcs=async function(id){
  const events=await calEventsRaw();
  const ev=events.find(e=>String(e.id)===String(id));
  if(!ev){toast('Termin nicht gefunden.');return}
  let fname='';try{if(typeof window.__fnTplName==='function')fname=window.__fnTplName('terminIcs',{TITEL:ev.title||'Termin'});}catch(_e){}
  downloadText((fname||`Termin_${yymmdd()}_${icsSafeFileName(ev.title,'Termin')}`)+'.ics',buildIcsCalendar([eventToIcsLines(ev)],'Betreuungsbüro Kalender'),'text/calendar');
  toast('Termin als ICS exportiert.');
};
window.__todoExportSingleIcs=async function(id){
  const items=await todoItems();
  const t=items.find(x=>String(x.id)===String(id));
  if(!t){toast('Aufgabe nicht gefunden.');return}
  let fname='';try{if(typeof window.__fnTplName==='function')fname=window.__fnTplName('aufgabeIcs',{TITEL:t.title||'Aufgabe'});}catch(_e){}
  downloadText((fname||`Aufgabe_${yymmdd()}_${icsSafeFileName(t.title,'Aufgabe')}`)+'.ics',buildIcsCalendar([todoToIcsLines(t)],'Betreuungsbüro Aufgaben'),'text/calendar');
  toast('Aufgabe als ICS exportiert.');
};

/* ===== Sidebar-Indikatoren (gleiches "periodischer Refresh"-Muster wie
   refreshStammdatenExcelSyncIndicator/v15780-group-indicator-aggregation) ===== */
async function refreshCalendarTodoIndicators(){
  try{
    const now=new Date();
    const events=await calEvents();
    const todayCount=events.filter(e=>isSameLocalDay(e.startAt,now)).length;
    document.querySelectorAll('[data-calendar-today-count]').forEach(el=>{
      // Wie beim Aufgaben-Indikator (siehe unten): im neutralen Zustand einen "•" statt eines
      // leeren Strings setzen, sonst bleibt der Kreis sichtbar leer - anders als bei Aufgaben/
      // Einstellungen/KI-Direktverbindung, deren Indikatoren im neutralen Zustand alle einen Punkt
      // zeigen.
      el.textContent=todayCount?String(todayCount):'•';
      el.title=todayCount?`${todayCount} Termin(e) heute`:'Keine Termine heute';
    });
    const todos=(await todoItems()).filter(t=>todoItemType(t)==='task');
    const openTodos=todos.filter(t=>!t.done);
    const overdueCount=openTodos.filter(t=>t.dueAt&&new Date(t.dueAt)<now).length;
    // Nutzerwunsch: der Indikator soll nicht nur rot/neutral kennen, sondern auch gruen die Anzahl
    // der offenen (noch nicht verfristeten) Aufgaben zeigen - neutral nur, wenn ueberhaupt keine
    // Aufgabe offen ist. Sobald mindestens eine ueberfaellig ist, schlaegt der Indikator auf rot
    // um und zeigt die Anzahl der ueberfaelligen (nicht mehr der offenen) Aufgaben.
    document.querySelectorAll('[data-todo-overdue-count]').forEach(el=>{
      if(overdueCount){el.className='ai-status-indicator error';el.textContent=String(overdueCount);el.title=`${overdueCount} überfällige Aufgabe(n)`}
      else if(openTodos.length){el.className='ai-status-indicator verified';el.textContent=String(openTodos.length);el.title=`${openTodos.length} offene Aufgabe(n)`}
      else{el.className='ai-status-indicator';el.textContent='•';el.title='Keine offenen Aufgaben.'}
    });
  }catch(_e){/* still ok - Indikatoren bleiben einfach beim letzten Stand */}
}
window.__refreshCalendarTodoIndicators=refreshCalendarTodoIndicators;

// Nutzerfeedback (echter Bug): "Speichere ich einen Kalendereintrag oder eine Aufgabe, wird diese
// nicht direkt angezeigt, sondern ich muss erst etwas anderes drücken/die Seite aktualisieren."
// Root Cause: die volle Kalender-/Aufgabenansicht (openCalendarFullView/openTodoFullView) hat sich
// nach jedem Speichern/Loeschen/Verschieben zwar selbst korrekt neu geladen, aber alle
// Mutations-Handler riefen danach nur refreshCalendarTodoIndicators() auf (aktualisiert NUR die
// kleinen Zaehler-Badges) - NIE renderCalendarMini()/renderTodoMini() (die eigentlichen Listen im
// Sidebar-Mini-Widget). Die Mini-Widgets aktualisierten sich dadurch ausschliesslich ueber den
// 60-Sekunden-Timer oder einen Klick-Nudge auf die Kalender-/Aufgaben-Gruppenkopfzeile weiter unten -
// nach einem Speichern direkt in der vollen Ansicht blieb das Sidebar-Widget bis dahin sichtbar
// veraltet. Fix: alle Mutations-Handler rufen jetzt scheduleMiniRender() statt nur
// refreshCalendarTodoIndicators() auf - deckt beides ab (kurzes Debounce, damit mehrere schnelle
// Aufrufe nicht mehrfach rendern).
let miniRenderScheduled=false;
function scheduleMiniRender(){
  if(miniRenderScheduled)return;
  miniRenderScheduled=true;
  setTimeout(()=>{miniRenderScheduled=false;renderCalendarMini();renderTodoMini();refreshCalendarTodoIndicators()},50);
}
window.scheduleMiniRender=scheduleMiniRender;
setInterval(scheduleMiniRender,60000);
document.addEventListener('click',(ev)=>{
  if(ev.target.closest('[data-calendar-menu]')||ev.target.closest('[data-todo-menu]'))setTimeout(scheduleMiniRender,150);
},true);
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',scheduleMiniRender,{once:true});
else scheduleMiniRender();
window.addEventListener('appLoginReady',scheduleMiniRender);

/* Ruecksprung vom Google-/Microsoft-OAuth-Einwilligungsbildschirm (Plan Abschnitt AE) - der
   Redirect landet als normale Top-Level-Navigation mit Query-Parametern auf der Startseite, da es
   keine Popup-basierte Umsetzung ist (einfacher, funktioniert auch bei aktivem Popup-Blocker).
   Oeffnet bei Erfolg direkt das Admin-Panel im Kalender-Tab und startet die Kalenderauswahl fuer
   die soeben autorisierte Verbindung. */
function handleCalendarOAuthReturn(){
  const params=new URLSearchParams(window.location.search);
  const connected=params.get('calendarConnected'),error=params.get('calendarOauthError');
  if(!connected&&!error)return;
  window.history.replaceState({},'',window.location.pathname);
  if(error){toast('Kalender-Autorisierung fehlgeschlagen: '+error);return}
  toast('Kalenderverbindung autorisiert. Bitte jetzt Kalender/Aufgabenliste auswählen.');
  /* Online in den Kalender-Bereich des Einstellungsmenues; sonst (Lokal-Modus) wie bisher ins
     Admin-Panel. Beide Wege enden im selben caldav-Baustein und rufen danach pickCalendars. */
  const nachher=()=>setTimeout(()=>{if(typeof window.__adminPanel?.pickCalendars==='function')window.__adminPanel.pickCalendars(connected)},400);
  if(!window.__adSnapshotId&&window.openEinstellungenApp){
    Promise.resolve(window.openEinstellungenApp('kalender')).then(nachher,nachher);
  }else if(window.__adminPanel&&typeof window.__adminPanel.open==='function'){
    window.__adminPanel.open().then(()=>{
      if(typeof window.__adminPanel.switchTab==='function')return window.__adminPanel.switchTab('caldav');
    }).then(nachher);
  }
}
window.addEventListener('appLoginReady',handleCalendarOAuthReturn);

})();
