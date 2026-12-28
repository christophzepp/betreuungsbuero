import {defaultDeadlineWarnings,deadlineWarnings,holidayRegions,scheduleInvalid,type ScheduleValue,type ScheduleQuery} from '@betreuungsbuero/contracts/scheduling';
import {Fault} from '@betreuungsbuero/contracts';
import type {Scheduling} from '@betreuungsbuero/application/scheduling';
import {esc,field,choice,hidden} from './scheduling-fields.ts';

export const options=['warnings','leadDays','warnTime','workingDays','holidays','critical','eventReminder','region','recipients','substituteFrom','substituteThrough'];
export function warningFields(v:ScheduleValue,creating:boolean){
 const plan=v.warnings??defaultDeadlineWarnings();
 const enabled=v.warnings||creating&&v.reminderMinutes===null?'yes':'no';
 return (creating?choice('eventReminder','Bei neuen Terminen ohne Minutenvorlauf','auto',[
  ['auto','Automatisch um 09 Uhr'],
  ['off','Keine automatische Erinnerung']
 ])+'<p>Automatisch bedeutet bei ganztägigen Terminen am Vortag um 09 Uhr, sonst am selben Tag um 09 Uhr, spätestens zum Beginn.</p>':'')+`<details${v.kind==='deadline'?' open':''}><summary>Fristwarnungen und Büroarbeitstage</summary>
 <p>Nur für die Eintragsart Frist. Die Warnungen beziehen sich auf die Fälligkeit. Ein einzelner Minutenvorlauf hat Vorrang.</p>
 ${choice('warnings','Warnplan',enabled,[['yes','Aktiv'],['no','Aus']])}
 ${field('leadDays','Tage vorher, durch Komma getrennt (0 = Fälligkeit)',plan.days.join(', '))}
 ${field('warnTime','Warnzeit',plan.time,'time')}
 ${field('workingDays','Büroarbeitstage (Montag = 1 bis Sonntag = 7)',plan.workingDays.join(', '))}
 ${choice('region','Feiertagsregion',plan.region??'',[['','Nur manuell eingetragene freie Tage'],...Object.entries(holidayRegions)])}
 ${field('holidays','Zusätzliche freie Tage (JJJJ-MM-TT, durch Komma getrennt)',plan.holidays.join(', '))}
 <p>Landesweite Feiertage ergänzen die freien Tage. Örtliche Sondertage bitte eintragen. An arbeitsfreien Vorwarntagen kommt der letzte Büroarbeitstag davor hinzu. Die Fälligkeit bleibt unverändert.</p>
 ${choice('recipients','Warnempfänger',plan.recipients??(v.warnings?'legacy':'assigned'),[
   ['assigned','Zuständige Person und aktive Vertretung'],...(v.warnings&&!plan.recipients?[['legacy','Bisherige berechtigte Abonnenten'] as [string,string]]:[])])}
 <p>Bei gemeinsamen Fallfristen gilt die aktuelle Zuständigkeit der Akte. Zuerst zählt der Betreuer, dann der Eigentümer, sonst die Person, die die Frist angelegt hat. Private Fristen bleiben persönlich. Beide Datumsfelder leer lassen, solange die eingetragene Vertretung durchgehend gilt.</p>
 ${field('substituteFrom','Vertretung von',plan.substituteFrom??'','date')}
 ${field('substituteThrough','Vertretung bis einschließlich',plan.substituteThrough??'','date')}
 <p>Bei hoher Priorität empfiehlt sich die Kennzeichnung „kritisch“. Kritische Warnungen laufen zusätzlich über den eingerichteten E-Mail-Dienst. Ein eigener Handy-Push ist noch nicht verfügbar.</p>
 ${choice('critical','Kritische Frist',plan.critical?'yes':'no',[['no','Nein'],['yes','Ja']])}</details>`;
}

export function readWarnings(f:URLSearchParams,v:ScheduleValue){
 if(v.reminderMinutes!==null)return;
 if(v.kind==='event'&&f.get('eventReminder')==='auto'){
  if(v.allDay){v.reminderMinutes=1440;if(!v.reminderTime)v.reminderTime='09:00';}
  else{
   const [hours,minutes]=v.startTime.split(':').map(Number);
   v.reminderMinutes=Math.max(0,hours*60+minutes-540);
  }
 }
 if(v.kind!=='deadline'||f.get('warnings')!=='yes')return;
 const parts=(key:string)=>(f.get(key)??'').trim().split(',').map(d=>d.trim());
 const list=(key:string)=>parts(key).map(d=>{
  if(!/^\d{1,3}$/.test(d))throw scheduleInvalid('Ganze Tage durch Komma getrennt angeben.');
  return Number(d);
 });
 if(!['yes','no'].includes(f.get('critical')??''))throw scheduleInvalid();
 const recipients=f.get('recipients'),from=f.get('substituteFrom'),through=f.get('substituteThrough');
 if(recipients!==null&&!['assigned','legacy'].includes(recipients))throw scheduleInvalid();
 if((from||through)&&(!from||!through||from>through||recipients!=='assigned'))
  throw scheduleInvalid('Für die Vertretung beide Datumsfelder in aufsteigender Reihenfolge angeben oder beide leer lassen.');
 v.warnings=deadlineWarnings({days:list('leadDays'),workingDays:list('workingDays'),time:f.get('warnTime'),
  ...(f.get('region')?{region:f.get('region')}:{}),...(recipients==='assigned'?{recipients}:{}),
  ...(from&&through?{substituteFrom:from,substituteThrough:through}:{}),
  holidays:f.get('holidays')?.trim()?parts('holidays'):[],critical:f.get('critical')==='yes'});
}

type Page=Awaited<ReturnType<Scheduling['read']>>;
type Command=(id:string,action:string,extra?:string)=>string;
export function deadlinePanel(page:Page,o:Page['occurrences'][number],actor:string|null,command:Command,today:string){
 if(o.value.kind==='followup'&&o.dueAt)return '<p><time datetime="'+esc(o.dueAt)+'"><strong>Fällig um '+esc(o.value.endTime)+' Uhr</strong> · '+esc(o.value.timeZone)+'</time></p>';
 if(o.value.kind!=='deadline')return '';
 const e=page.entries.find(e=>e.id===o.id)!;
 const due=o.value.status==='open'&&o.value.endDate&&o.value.endDate<=today;
 const format=new Intl.DateTimeFormat('de-DE',{timeZone:o.value.timeZone||'UTC',dateStyle:'medium',timeStyle:'short'});
 const warnings=o.warnings?.map(at=>{
  const people=page.warningAcks?.filter(a=>a.id===o.id&&a.day===o.day&&a.at===at).map(a=>a.actor)??[];
  const acknowledge=e.canWrite&&!people.some(a=>a===actor)?command(e.id,'ackWarning',hidden('day',o.day)+hidden('at',at))+'<button>Diese Warnung bestätigen</button></form>':'';
  return `<li><time datetime="${esc(at)}">${esc(format.format(new Date(at)))}</time>${people.length?' · Bestätigt durch '+esc(people.join(', ')):''}${acknowledge}</li>`;
 }).join('');
 const mark=e.canWrite?command(e.id,'officeDeadline',hidden('enabled',!e.officeDeadline))+
  '<button>'+(e.officeDeadline?'Aus Bürofristen entfernen':'Für Bürofristen markieren')+'</button></form>':'';
 return `<span id="frist-${esc(o.id)}-${esc(o.day)}"></span>`+(due?'<strong>'+(o.value.endDate<today||o.dueAt&&o.dueAt<new Date().toISOString()?'Überfällig':'Heute fällig')+'</strong> ':'')+
  (o.dueAt?'<p><time datetime="'+esc(o.dueAt)+'"><strong>Fällig um '+esc(o.value.endTime)+' Uhr</strong> · '+esc(o.value.timeZone)+'</time></p>':'')+
  (o.value.warnings?.region?'<p>Feiertagsregion · '+esc(holidayRegions[o.value.warnings.region])+'</p>':'')+
  (o.value.warnings?.recipients?'<p>Warnungen für Zuständige und Vertretung'+(o.value.warnings.substituteFrom?' · Vertretung vom '+esc(o.value.warnings.substituteFrom)+' bis '+esc(o.value.warnings.substituteThrough):'')+'</p>':'')+
  (o.value.warnings?.critical?'<strong>Kritisch</strong> ':'')+(e.officeDeadline?'<strong>Bürofrist</strong>':'')+mark+
  (warnings?'<p>Fristwarnungen · '+esc(o.value.timeZone)+'</p><ul>'+warnings+'</ul>':'');
}
export async function dailyOverview(page:Page,base:URLSearchParams,query:ScheduleQuery,read:(q:ScheduleQuery)=>Promise<Page>){
 if(query.kind==='event')return '';
 const grouped=new Map<string,Record<string,number>>();
 const labels={deadline:'Fristen',task:'Aufgaben',followup:'Wiedervorlagen'};
 let after='',pages=0;
 // Counts refer to the selected date range. Paging the list must not split
 // one civil day into different totals or silently change the office filter.
 do{
  const current=after===query.after?page:await read({...query,after});
  if(current.revision!==page.revision||++pages>1000||current.next&&current.next<=after)
   throw new Fault(409,'SCHEDULING_CONFLICT','Tagesübersicht erneut öffnen.');
  const officeIds=base.has('office')?new Set(current.entries.filter(e=>e.officeDeadline).map(e=>e.id)):null;
  for(const o of current.occurrences){
   const v=o.value,day=v.endDate||v.startDate;
   if(v.kind==='event'||v.status!=='open'||!day||officeIds&&!officeIds.has(o.id))continue;
   if(day<query.from||day>query.through)continue;
   const counts=grouped.get(day)??{};
   counts[v.kind]=(counts[v.kind]??0)+1;
   grouped.set(day,counts);
  }
  after=current.next??'';
 }while(after);
 const rows=[...grouped.keys()].sort().map(day=>{
  const links=Object.entries(labels).flatMap(([kind,label])=>{
   const n=grouped.get(day)![kind];
   if(!n)return [];
   const q=new URLSearchParams(base);q.set('from',day);q.set('through',day);q.set('kind',kind);
   return [`<a href="?${esc(q)}">${n} ${label}</a>`];
  });
  return `<li>${esc(day)} · ${links.join(' · ')}</li>`;
 });
 return rows.length?'<h2>Offene Einträge im Zeitraum</h2><ul>'+rows.join('')+'</ul>':'';
}
// Display only. Never change the stored title or any provider payload.
export function calendarText(value:Pick<ScheduleValue,'kind'|'caseId'|'title'>,names?:Map<string,string>){
 const name=names?.get(value.caseId);
 const kind={event:'Termin',deadline:'Frist',task:'Aufgabe',followup:'Wiedervorlage'}[value.kind];
 const title=name&&!value.title.startsWith('['+name+'] ')?'['+name+'] '+value.title:value.title;
 return {title,heading:name?'Fall '+name+' · '+kind:''};
}
export function warningSummary(summary:Awaited<ReturnType<Scheduling['attention']>>,compact=false){
 const {rows,overdue,due,advance,critical,issues,today,office,caseId,offset}=summary;
 if(!rows.length&&!issues&&!offset)return '';
 const base=new URLSearchParams({kind:'deadline'});
 if(caseId)base.set('caseId',caseId);
 if(office)base.set('office','1');
 const more=(n:number,name:string)=>`<a href="/organisation?${esc(base)}&amp;warningsAfter=${n}">${name}</a>`;
 const visible=rows.slice(0,compact?5:30);
 const lines=visible.map(item=>{
  const params=new URLSearchParams(base);params.set('from',item.due);params.set('through',item.due);
  if(item.after)params.set('after',item.after);
  const role=item.role==='deputy'?' · Vertretung':item.role==='responsible'?' · Zuständig':'';
  const text=calendarText({...item,kind:'deadline'},summary.names);
  return `<li>${item.critical?'<strong>Kritisch</strong> · ':''}<a href="/organisation?${esc(params)}#frist-${esc(item.id)}-${esc(item.day)}">${esc(text.title)}</a> · ${item.elapsed||item.due<today?'Überfällig seit':item.due===today?'Heute fällig':'Vorwarnung für'} ${esc(item.due)}${item.dueTime?' um '+esc(item.dueTime)+' Uhr · '+esc(item.timeZone):''}${role}</li>`;
 });
 const totals=`<strong>${overdue} überfällig · ${due} heute fällig</strong> · ${advance} Vorwarnungen · ${critical} kritisch`;
 const caution=issues?'<p role="alert">Zeitangaben prüfen. Warnungen sind möglicherweise unvollständig.</p>':'';
 const details=`<ul>${lines.join('')}</ul>${offset?more(offset-30,'Zurück zu früheren Warnungen'):''}
 ${overdue+due+advance>visible.length+offset?more(compact?0:offset+30,'Weitere Fristwarnungen'):''}`;
 if(compact)return `<aside aria-label="Fristwarnungen"><details><summary>Fristwarnungen heute · ${totals}</summary>${details}</details>${caution}</aside>`;
 return `<section aria-label="Fristwarnungen"><h2>Fristwarnungen heute</h2><p>${totals}</p>${details}${caution}</section>`;
}
