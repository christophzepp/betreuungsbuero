import {randomUUID} from 'node:crypto';
import type {ScheduleEntry,ScheduleSlot} from '@betreuungsbuero/contracts/scheduling';
import type {SchedulePage} from '@betreuungsbuero/application/scheduling';
import {scheduleInvalid} from '@betreuungsbuero/contracts/scheduling';
import {field,choice,hidden,esc} from './scheduling-fields.ts';

type Command=(id:string,action:string,extra?:string)=>string;
const fields=['startDate','startTime','timeZone','duration','disambiguation','confirmed'];
export const blockFields={reserveTime:[...fields,'sourceId','parentId'],moveTime:fields,releaseTime:['confirmed']};
export function blockForm(e:ScheduleEntry,page:SchedulePage,command:Command,today:string){
 const v=e.value,moving=e.timeBlock;
 if(!e.canWrite||e.deleted||v.recurrence||(!moving&&(v.kind==='event'||v.status!=='open')))return '';
 const calendars=page.sources.filter(s=>s.kind==='event'&&s.enabled&&s.selected&&s.writable);
 const defaultId=page.defaults.event||calendars.find(s=>s.provider==='local')?.id||'';
 const destination=moving?'':choice('sourceId','Kalender für Bearbeitungszeit',defaultId,[
  ['','Kalender auswählen'],...calendars.map(s=>[s.id,`${s.provider} · ${s.account} · ${s.name} · ${s.remote}`] as [string,string])]);
 const duration=moving?(Date.parse(v.endDate+'T'+v.endTime+':00Z')-Date.parse(v.startDate+'T'+v.startTime+':00Z'))/60000:30;
 const original=e.blockParent?`<p><a href="?entry=${esc(e.blockParent)}">Verknüpften Eintrag öffnen</a></p>`:'';
 const confirmation=(button:string)=>`<label><input type="checkbox" required name="confirmed" value="true"> Diese Änderung bestätigen</label><button>${button}</button></form></details>`;
 const release=moving?`<details><summary>Zeit freigeben</summary>${command(e.id,'releaseTime')}<p>Nur diesen Zeitblock entfernen. Die zugehörige Aufgabe oder Frist bleibt erhalten.</p>${confirmation('Zeitblock freigeben')}`:'';
 if(!moving&&!calendars.length)return '<p>Zum Blockieren von Zeit einen beschreibbaren Kalender aktivieren.</p>';
 return `${original}<details><summary>${moving?'Zeitblock verschieben':'Zeit blocken'}</summary>
 ${moving?command(e.id,'moveTime'):command(randomUUID(),'reserveTime',hidden('parentId',e.id))}
 <p>Die Fälligkeit bleibt unverändert. Der separate Termin heißt „Bearbeitungszeit“. Eine externe Übertragung erfolgt erst nach gesondertem Versand.</p>
 ${destination}${field('startDate','Arbeitstag',moving?v.startDate:today,'date')}${field('startTime','Uhrzeit',moving?v.startTime:'09:00','time')}
 ${field('duration','Dauer in Minuten',duration,'number')}${field('timeZone','IANA-Zeitzone',v.timeZone||'Europe/Berlin')}
 ${choice('disambiguation','Doppelte Ortszeit',moving?v.disambiguation:'reject',[['reject','Vor dem Speichern klären'],['earlier','Frühere Uhrzeit'],['later','Spätere Uhrzeit']])}
 ${confirmation(moving?'Zeitblock verschieben':'Zeitblock anlegen')}${release}`;
}
export function readBlock(f:URLSearchParams,command:Record<string,unknown>,slot:(day:string,time:string,duration:number,zone:string,disambiguation:ScheduleSlot['disambiguation'])=>ScheduleSlot){
 if(f.get('confirmed')!=='true')throw scheduleInvalid('Bitte die Änderung des Zeitblocks ausdrücklich bestätigen.');
 command.confirmed=true;
 if(command.action==='releaseTime')return;
 if(command.action==='reserveTime'){command.parentId=f.get('parentId');command.sourceId=f.get('sourceId');}
 if(!/^\d{1,4}$/.test(f.get('duration')??''))throw scheduleInvalid('Ganze Minuten für die Bearbeitungszeit angeben.');
 command.slot=slot(f.get('startDate')??'',f.get('startTime')??'',Number(f.get('duration')),f.get('timeZone')??'',f.get('disambiguation') as ScheduleSlot['disambiguation']);
}
