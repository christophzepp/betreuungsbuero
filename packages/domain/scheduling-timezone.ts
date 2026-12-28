import {scheduleInvalid,type ScheduleValue} from '@betreuungsbuero/contracts/scheduling';
const cache=new Map<string,string[]>();
const basic=(n:number)=>new Date(n).toISOString().replace(/[-:]/g,'').slice(0,15);
function offsetText(n:number){const sign=n<0?'-':'+';let secs=Math.abs(n)/1000;const h=Math.floor(secs/3600);secs-=h*3600;const m=Math.floor(secs/60),s=secs-m*60;return sign+String(h).padStart(2,'0')+String(m).padStart(2,'0')+(s?String(s).padStart(2,'0'):'');}
export function timezoneComponent(v:ScheduleValue){
 const first=Number(v.startDate.slice(0,4)),r=v.recurrence,span=r?.count?Math.ceil(r.count*r.interval*(r.freq==='yearly'?4:r.freq==='monthly'?4/12:r.freq==='weekly'?14/365:2/365)):8,last=r?.until?Number(r.until.slice(0,4))+1:first+Math.max(2,span+1),unbounded=!!r&&!r.count&&!r.until;
 if(first<1901||last>9998||last-first>100)throw scheduleInvalid('Externer Zeitzonenexport unterstützt höchstens 100 Jahre ab 1901.');
 const key=[v.timeZone,first,last,unbounded].join('|'),previous=cache.get(key);if(previous)return [...previous];
 const f=new Intl.DateTimeFormat('en-CA',{timeZone:v.timeZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}),offset=(n:number)=>{const p=Object.fromEntries(f.formatToParts(n).map(x=>[x.type,x.value]));return Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}Z`)-n;};
 const start=Date.parse(`${first-1}-01-01T00:00:00Z`),end=Date.parse(`${last+1}-01-01T00:00:00Z`),initial=offset(start),transitions:{at:number;from:number;to:number;local:string}[]=[];let old=initial;
 for(let n=start+86400000;n<=end;n+=86400000){const next=offset(n);if(next!==old){let lo=n-86400000,hi=n;while(hi-lo>1000){const mid=Math.floor((lo+hi)/2000)*1000;if(offset(mid)===old)lo=mid;else hi=mid;}transitions.push({at:hi,from:old,to:next,local:basic(hi+old)});old=next;}}
 const lines=['BEGIN:VTIMEZONE','TZID:'+v.timeZone,'BEGIN:STANDARD','DTSTART:'+basic(start),'TZOFFSETFROM:'+offsetText(initial),'TZOFFSETTO:'+offsetText(initial),'END:STANDARD'];
 const groups=new Map<string,typeof transitions>();for(const t of transitions){const k=t.from+':'+t.to;if(!groups.has(k))groups.set(k,[]);groups.get(k)!.push(t);}
 for(const group of groups.values()){
  const component=(items:typeof transitions,rule='')=>{if(!items.length)return;const t=items[0],kind=t.to>t.from?'DAYLIGHT':'STANDARD';lines.push('BEGIN:'+kind,'DTSTART:'+t.local,'TZOFFSETFROM:'+offsetText(t.from),'TZOFFSETTO:'+offsetText(t.to));if(rule)lines.push('RRULE:'+rule);else if(items.length>1)lines.push('RDATE:'+items.slice(1).map(t=>t.local).join(','));lines.push('END:'+kind);};
  if(!unbounded){component(group);continue;}
  const latest=group.filter(t=>Number(t.local.slice(0,4))>=last-3);
  const pattern=(t:typeof group[number])=>{const y=+t.local.slice(0,4),m=+t.local.slice(4,6),d=+t.local.slice(6,8),date=new Date(`${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}T00:00:00Z`),nth=new Date(date.getTime()+7*86400000).getUTCMonth()!==m-1?-1:Math.ceil(d/7);return `FREQ=YEARLY;BYMONTH=${m};BYDAY=${nth}${['SU','MO','TU','WE','TH','FR','SA'][date.getUTCDay()]}`;};
  if(latest.length!==4||new Set(latest.map(t=>t.local.slice(0,4))).size!==4||new Set(latest.map(t=>pattern(t)+t.local.slice(9))).size!==1)throw scheduleInvalid('Die Zeitzonenregel ist nicht unbegrenzt darstellbar. Ein ausdrückliches Serienende wählen.');
  component(group.slice(0,-1));component(group.slice(-1),pattern(group.at(-1)!));
 }
 lines.push('END:VTIMEZONE');if(cache.size>40)cache.clear();cache.set(key,lines);return [...lines];
}
