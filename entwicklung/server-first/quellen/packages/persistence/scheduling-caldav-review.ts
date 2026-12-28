import {scheduleInvalid,scheduleValue,type ScheduleValue,type ScheduleEntry} from '@betreuungsbuero/contracts/scheduling';
import {validDay,validInstant} from '@betreuungsbuero/contracts/values';
import {dayAdd,scheduleInstants,deadlineInstant,zoned} from '@betreuungsbuero/domain/scheduling-time';
import {scheduleIcal} from '@betreuungsbuero/domain/scheduling-ical';

const unsupported=()=>scheduleInvalid('Der CalDAV-Eintrag hat eine andere Zuordnung oder enthält zusätzliche Angaben wie Gäste, Serien oder abweichende Warnungen. Bitte direkt beim Anbieter prüfen.');
function plain(raw:string){
 let s='';
 for(let i=0;i<raw.length;i++){
  if(raw[i]!=='\\'){s+=raw[i];continue;}
  const ch=raw[++i];
  if(ch==='n'||ch==='N')s+='\n';
  else if(ch==='\\'||ch===';'||ch===',')s+=ch;
  else throw unsupported();
 }
 return s;
}
function date(raw:string){
 const iso=raw.replace(/^(\d{4})(\d\d)(\d\d)$/,'$1-$2-$3');
 if(raw.length!==8||!validDay(iso))throw unsupported();
 return iso;
}
function utc(raw:string){
 const iso=raw.replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/,'$1-$2-$3T$4:$5:$6.000Z');
 if(raw.length!==16||!validInstant(iso))throw unsupported();
 return iso;
}
// Accept exactly one component of the expected type. In particular do not treat
// another VEVENT, a local-time override or an invitation as a normal update.
function parse(raw:string,event:boolean){
 if(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(raw))throw unsupported();
 const lines=raw.replace(/\r?\n[ \t]/g,'').split(/\r?\n/);
 if(lines.at(-1)==='')lines.pop();
 if(lines.length>64||lines.shift()!=='BEGIN:VCALENDAR'||lines.pop()!=='END:VCALENDAR')throw unsupported();
 const name=event?'VEVENT':'VTODO',start=lines.indexOf('BEGIN:'+name);
 if(start<1||lines.pop()!=='END:'+name)throw unsupported();
 const fields=new Map<string,string>(),alarms:string[]=[];
 const allowed=['UID','SUMMARY','DESCRIPTION','LOCATION','URL','STATUS','CLASS','DTSTAMP','LAST-MODIFIED','CREATED',
  'DTSTART;VALUE=DATE',...(event?['DTEND;VALUE=DATE','DTSTART','DTEND']:['DUE;VALUE=DATE','DUE','DTSTART','COMPLETED','PERCENT-COMPLETE'])];
 for(let i=0;i<lines.length;i++){
  const line=lines[i];if(i===start)continue;
  if(i>start&&line==='BEGIN:VALARM'){alarms.push(...lines.slice(i));break;}
  const colon=line.indexOf(':'),key=line.slice(0,colon);
  if(colon<1||fields.has(key)||!(i<start?['VERSION','PRODID','CALSCALE']:allowed).includes(key))throw unsupported();
  fields.set(key,line.slice(colon+1));
 }
 if(fields.get('VERSION')!=='2.0'||(fields.get('CALSCALE')??'GREGORIAN')!=='GREGORIAN')throw unsupported();
 for(const key of ['CREATED','LAST-MODIFIED','DTSTAMP','COMPLETED'])if(fields.has(key))utc(fields.get(key)!);
 return {fields,alarms};
}
function civil(zone:string){
 if(!zone)throw unsupported();
 const fmt=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
 return (iso:string)=>{
  const p=Object.fromEntries(fmt.formatToParts(new Date(iso)).map(x=>[x.type,x.value]));
  return {day:p.year.padStart(4,'0')+'-'+p.month+'-'+p.day,time:p.hour+':'+p.minute};
 };
}
function timedDeadline(current:ScheduleValue,fields:Map<string,string>){
 if(current.kind!=='deadline'||fields.has('DTSTART;VALUE=DATE')||fields.has('DUE;VALUE=DATE'))throw unsupported();
 const end=utc(fields.get('DUE')!),local=civil(current.timeZone),last=local(end);
 // The exporter omits same-day starts. Preserve an existing civil anchor on round trip.
 let startDate=current.startDate===current.endDate?last.day:'';
 if(fields.has('DTSTART')){
  const start=utc(fields.get('DTSTART')!);
  startDate=local(start).day;
  if(startDate>=last.day||zoned(startDate,'00:00',current.timeZone,'earlier')!==start)throw unsupported();
 }
 for(const disambiguation of new Set([current.disambiguation,'reject','earlier','later'] as const)){
  const value=scheduleValue({...current,startDate,endDate:last.day,endTime:last.time,disambiguation});
  try{if(deadlineInstant(value)===end)return value;}catch{}
 }
 throw unsupported();
}
function timed(current:ScheduleValue,a:string,b:string){
 const start=utc(a),end=utc(b);
 if(start>=end||!start.endsWith(':00.000Z')||!end.endsWith(':00.000Z'))throw unsupported();
 const local=civil(current.timeZone);
 const first=local(start),last=local(end);
 for(const disambiguation of new Set([current.disambiguation,'reject','earlier','later'] as const)){
  const value=scheduleValue({...current,allDay:false,startDate:first.day,endDate:last.day,startTime:first.time,endTime:last.time,disambiguation});
  try{const times=scheduleInstants(value);if(times.start===start&&times.end===end)return value;}catch{}
 }
 throw unsupported();
}
export function caldavReviewValue(entry:ScheduleEntry,raw:string){
 const current=entry.value,event=current.kind==='event';
 if(entry.deleted||current.recurrence||Object.keys(entry.exceptions).length)throw unsupported();
 const {fields,alarms}=parse(raw,event);
 if(plain(fields.get('UID')??'')!==(entry.externalUid||entry.id+'@betreuungsbuero')||
  fields.get('CLASS')!==(current.visibility==='private'?'PRIVATE':'PUBLIC')||(fields.get('URL')??'')!==current.url)throw unsupported();
 const status=fields.get('STATUS');
 const observed=status==='CANCELLED'?'cancelled':event?(status==='CONFIRMED'&&current.status!=='done'?'open':null):
  status==='COMPLETED'?'done':status==='NEEDS-ACTION'?'open':null;
 if(!observed||fields.has('COMPLETED')&&observed!=='done'||
  fields.has('PERCENT-COMPLETE')&&fields.get('PERCENT-COMPLETE')!==(observed==='done'?'100':'0'))throw unsupported();
 const common:ScheduleValue={...current,title:plain(fields.get('SUMMARY')??''),description:plain(fields.get('DESCRIPTION')??''),
  location:plain(fields.get('LOCATION')??''),status:observed};
 let value:ScheduleValue;
 // The local single follow-up owns its due time. Never coerce an external day,
 // changed instant, extra start or newly timed external task into a local edit.
 if(common.kind==='followup'&&common.endTime){
  if(fields.get('DUE')===undefined||utc(fields.get('DUE')!)!==deadlineInstant(common)||
     fields.has('DUE;VALUE=DATE')||fields.has('DTSTART;VALUE=DATE'))throw unsupported();
  const start=common.startDate&&common.startDate<common.endDate?zoned(common.startDate,'00:00',common.timeZone,'earlier'):null;
  if((fields.has('DTSTART')?utc(fields.get('DTSTART')!):null)!==start)throw unsupported();
  value=scheduleValue(common);
 }else if(fields.has('DUE'))value=timedDeadline(common,fields);
 else if(fields.has('DTSTART')||fields.has('DTEND')){
  if(!event)throw unsupported();
  if(fields.has('DTSTART;VALUE=DATE')||fields.has('DTEND;VALUE=DATE'))throw unsupported();
  value=timed(common,fields.get('DTSTART')??'',fields.get('DTEND')??'');
 }else{
  const a=fields.get('DTSTART;VALUE=DATE'),b=fields.get(event?'DTEND;VALUE=DATE':'DUE;VALUE=DATE');
  value=scheduleValue({...common,allDay:true,startDate:a===undefined?'':date(a),endDate:b===undefined?'':event?dayAdd(date(b),-1):date(b),startTime:'',endTime:''});
 }
 // Reminders are not editable through a provider review. Require an exact
 // round trip, including ACTION, trigger and text, before allowing either choice.
 const expected=parse(scheduleIcal({...entry,value}),event);
 if(expected.alarms.join('\n')!==alarms.join('\n'))throw unsupported();
 return value;
}

// A strong version alone does not establish that a mapped legacy UID belongs
// to this item or that the object is safe to overwrite as a whole.
export function caldavIdentity(entry:ScheduleEntry,raw:string){
 const event=entry.value.kind==='event'?'VEVENT':'VTODO',uid=entry.externalUid||entry.id+'@betreuungsbuero';
 const lines=raw.replace(/\r?\n[ \t]/g,'').split(/\r?\n/);
 let objects=0,identities=0,masters=0,active=false,identified=false,detached=false;
 for(const line of lines){
  if(/^(?:ATTENDEE|ORGANIZER|METHOD|ATTACH|SCHEDULE-AGENT|CONFERENCE|REQUEST-STATUS)(?:;|:)/i.test(line))return false;
  if(/^BEGIN:V(?:EVENT|TODO|JOURNAL|FREEBUSY)$/i.test(line)){
   if(active||line!=='BEGIN:'+event)return false;
   objects++;active=true;identified=false;detached=false;
  }
  if(/^UID(?:;|:)/i.test(line)){
   if(!active||identified||!line.startsWith('UID:')||plain(line.slice(4))!==uid)return false;
   identities++;identified=true;
  }
  if(/^RECURRENCE-ID(?:;|:)/i.test(line))detached=true;
  if(line==='END:'+event){
   if(!active||!identified)return false;
   if(!detached)masters++;
   active=false;
  }
 }
 return !active&&objects===identities&&masters===1;
}
