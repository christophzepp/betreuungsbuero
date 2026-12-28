import {expectationTypes,verdicts,type CenterAccount,type CenterOrder,type Expectation,type MonitorFilter} from '@betreuungsbuero/contracts/banking-center';
import {validDay} from '@betreuungsbuero/contracts/values';
import {orderDate} from '@betreuungsbuero/contracts/finance-orders';
import {cents,decimal,debtTotals} from './finance-ledger.ts';

export const topics={stale:'Abruf prüfen',risk:'Deckung',benefit:'Sozialleistung',pension:'Rente',rent:'Miete',energy:'Strom',
 other:'Weitere Zahlung',debt:'Schuldenrate',approval:'Freigabe',status:'Zahlungsstatus',report:'Rechnungslegung',gap:'Datenlücke'};
type Notice={topic:keyof typeof topics;text:string};
const day=(s:string)=>Math.floor(Date.parse(s+'T00:00:00Z')/86400000);
const iso=(n:number)=>new Date(n*86400000).toISOString().slice(0,10);
const eur=(n:bigint)=>decimal(n).replace('.',',')+' €';
function monthDay(month:string,n:number){while(n>28&&!validDay(month+'-'+n))n--;return month+'-'+String(n).padStart(2,'0');}
const date=(s:string)=>s.split('-').reverse().join('.');
type Span={from:string;through:string};
function subtract(ranges:Span[],window:Span){
 return ranges.flatMap(r=>{
   if(r.through<window.from||r.from>window.through)return [r];
   const rest:Span[]=[];
   if(r.from<window.from)rest.push({from:r.from,through:iso(day(window.from)-1)});
   if(r.through>window.through)rest.push({from:iso(day(window.through)+1),through:r.through});
   return rest;
 });
}
// Coverage describes queried dates only. Empty responses are not proof of completeness.
export function uncovered(a:CenterAccount,from:string,through:string){
 let missing:Span[]=[{from,through}];
 for(const e of a.events){
   const b=e.item;
   if(e.kind!=='sync'||!b.from||!b.through)continue;
   let good:Span[]=[{from:b.from,through:b.through}];
   for(const gap of b.gaps??[])good=subtract(good,gap);
   for(const r of good)missing=subtract(missing,r);
   if(!missing.length)break;
 }
 return missing;
}
type Entry=CenterAccount['recent'][number];
const text=(t:Entry)=>(t.counterparty+' '+t.purpose).toLocaleLowerCase('de');
const signals=[
 ['pension',/rentenservice|rentenversicherung|\brente\b|altersrente/i],
 ['benefit',/jobcenter|sozialamt|grundsicherung|bürgergeld|sozialhilfe|pflegegeld|wohngeld|arbeitsagentur/i],
 ['rent',/\bmiete\b|kaltmiete|warmmiete|mietzahlung|wohnungsmiete/i],
 ['energy',/strom|energieabschlag|elektrizität/i]
] as const;
function incoming(kind:string){return kind==='benefit'||kind==='pension';}
function matches(t:Entry,rule:Expectation){
 const value=cents(t.amount);
 return value!==null&&value!==0n&&incoming(rule.kind)===(value>0n)&&
  (!rule.amount||cents(rule.amount)===(value>0n?value:-value))&&text(t).includes(rule.match.toLocaleLowerCase('de'));
}
function infer(a:CenterAccount,month:string){
 const past=iso(day(month+'-01')-1).slice(0,7),before=iso(day(past+'-01')-1).slice(0,7);
 const found=new Map<string,Expectation>();
 for(const t of a.recent){
   if(!t.bookingDate.startsWith(past)||!t.counterparty.trim())continue;
   const kind=signals.find(([k,re])=>incoming(k)===!t.amount.startsWith('-')&&re.test(text(t)))?.[0];
   if(!kind)continue;
   const key=kind+'|'+t.counterparty;
   const item:Expectation={id:'',match:t.counterparty,amount:'',start:month,kind,due:Number(t.bookingDate.slice(-2))};
   const earlier=a.recent.filter(e=>e.bookingDate.startsWith(before)&&matches(e,item));
   if(earlier.length===1&&a.recent.filter(e=>e.bookingDate.startsWith(past)&&matches(e,item)).length===1){
     item.due=Math.max(item.due,Number(earlier[0].bookingDate.slice(-2)));found.set(key,item);
   }
 }
 return [...found.values()];
}
export function expectations(a:CenterAccount){
 const removed=new Set(a.events.filter(e=>e.kind==='remove').map(e=>e.item.id));
 return a.events.flatMap(e=>e.kind==='expect'&&e.item.expectation&&!removed.has(e.item.expectation.id)?[e.item.expectation]:[]);
}
function missingPayments(a:CenterAccount,now:string,notify:(n:Notice)=>void){
 const month=now.slice(0,7),first=month+'-01',manual=expectations(a),used=new Set<string>();
 const automatic=infer(a,month).filter(r=>!manual.some(m=>m.kind===r.kind&&r.match.toLowerCase().includes(m.match.toLowerCase())));
 for(const rule of [...manual,...automatic]){
   const due=monthDay(month,rule.due);
   if(rule.start>month||due>now)continue;
   const hit=a.recent.find(t=>!used.has(t.id)&&t.bookingDate>=first&&t.bookingDate<=now&&matches(t,rule));
   if(hit){used.add(hit.id);continue;}
   const incomplete=uncovered(a,first,now).length>0;
   notify({topic:rule.kind,text:(rule.id?'':'Aus zwei Vormonaten abgeleitet · ')+expectationTypes[rule.kind]+' für '+rule.match+
     ' zum '+date(due)+(rule.amount?' über '+eur(cents(rule.amount)!):'')+
     (incomplete?' · Abruf unvollständig, Zahlung offen zur Prüfung.':' · Im laufenden Monat kein passender Umsatz gefunden.')});
 }
}
export function installments(debts:Record<string,unknown>[],today:string):string[]{
 const warnings:string[]=[];
 for(const d of debts){
   if(d?.status!=='ratenzahlung')continue;
   const name=String(d.glaeubiger||'Gläubiger');
   try{
    const first=String(d.ratenbeginn??''),rate=cents(d.ratenhoehe),t=debtTotals(d);
    if(t.rest===0n)continue;
    if(!validDay(first)||!rate||rate<=0n||t.rest===null||t.claim===null)throw Error();
    if(first>today)continue;
    const when=(n:number)=>orderDate(first,String(d.ratenintervall),n);
    let lo=0,hi=10000;
    while(lo<hi){const mid=Math.floor((lo+hi+1)/2),dt=when(mid);if(dt&&dt<=today)lo=mid;else hi=mid-1;}
    if(lo===10000)throw Error();
    const total=BigInt(lo+1)*rate,basis=cents(d.basisGezahlt,true);
    if(basis===null||basis<0n)throw Error();
    const paid=(Array.isArray(d.payments)?d.payments:[]).reduce((sum:bigint,p)=>{
     if(!validDay(p.datum)||cents(p.betrag)===null)throw Error();
     return sum+(p.datum<=today?cents(p.betrag)!:0n);
    },0n);
    const open=(total<t.claim-basis?total:t.claim-basis)-paid;
    if(open>0n)warnings.push(name+' · Bis '+date(when(lo))+' fehlen '+eur(open)+' an zugeordneten Raten. Kontobewegungen prüfen.');
   }catch{warnings.push(name+' · Zahlungsplan und Restschuld manuell prüfen.');}
 }
 return warnings;
}
export function paymentStatus(a:CenterAccount,o:CenterOrder,today:string){
 const proof=a.events.find(e=>e.kind==='decision'&&e.item.id===o.id)?.item.proof;
 const due=o.payments[0].date<=today;
 const state=o.state==='unknown'?'unknown':proof&&proof.status!=='clear'?proof.status:
  o.booking?.exact?'executed':o.state==='approved'&&due?'due':o.state;
 const labels={draft:'Freigabe offen',approved:'Freigegeben',due:'Fällig zum Versand',submitted:'Übermittelt',
  settled:'Klärung dokumentiert',unknown:'Bankstatus unklar',cancelled:'Storniert',...verdicts};
 const matching=a.recent.find(t=>t.amount===o.payments[0].amount&&t.bookingDate>=o.payments[0].date&&
   /rücküberweisung|rückgabe|retoure|rückzahlung|rücklastschrift/i.test(text(t))&&
   (t.counterparty.toLowerCase()===o.payments[0].name.toLowerCase()||t.purpose.includes('SF'+o.payments[0].id.replaceAll('-',''))));
 return {state,caption:labels[state],proof,due,possibleReturn:!!matching&&o.payments.length===1&&['submitted','unknown','settled'].includes(o.state)};
}
export function analyze(a:CenterAccount,f:MonitorFilter,showDebt=true){
 const notes:Notice[]=[],note=(topic:Notice['topic'],text:string)=>notes.push({topic,text});
 const last=a.events.find(e=>e.kind==='sync'),month=f.today.slice(0,7);
 const latest=last?new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin'}).format(new Date(last.at)):'';
 const limit=iso(day(f.today)-f.days+1);
 const gaps=uncovered(a,limit,f.today);
 const current=!(gaps.length===1&&gaps[0].from===limit&&gaps[0].through===f.today);
 if(!last||day(f.today)-day(latest)>=f.days||!current)
  note('stale',!last?'Noch kein protokollierter FinTS-Abruf.':'Letzten Abruf und aktuelle Buchungstage prüfen.');
 const missing=uncovered(a,f.from,f.through);
 const check=a.events.find(e=>e.kind==='verify'&&e.item.from===f.from&&e.item.through===f.through);
 const difference=check?cents(check.item.opening)!+cents(a.movement)!-cents(check.item.closing)!:undefined;
 if(difference!==undefined&&difference!==0n)note('gap','Saldo laut Buchungen weicht um '+eur(difference)+' vom Auszug ab.');
 if(missing.length)note('gap','Kein vollständiger Abruf für '+missing.slice(0,3).map(s=>date(s.from)+' – '+date(s.through)).join(', ')+
   (missing.length>3?' und weitere Abschnitte':'')+'. Dateiimporte und Auszüge abgleichen.');
 if(!a.office&&!a.report&&(missing.length||difference!==0n||a.periodCount===0))
   note('report',!a.periodCount?'Keine Buchungen im Berichtszeitraum. Auszug und Kontobestand prüfen.':
     'Für die Rechnungslegung fehlen abgerufene Zeiträume oder ein stimmiger Saldenabgleich.');
 if(showDebt)for(const text of installments(a.debts,f.today))note('debt',text);
 if(a.pending)note('status','Unbestätigter Dauerauftrag. Bankstatus vor weiteren Änderungen klären.');
 let outgoing=0n;
 const orders=a.orders.map(o=>{
   const p=paymentStatus(a,o,f.today),first=o.payments[0],name=(o.payments.length>1?'Sammelauftrag':first.name);
   if(['draft','approved'].includes(o.state)){
    note('approval',name+' · '+date(first.date)+' · '+(o.state==='draft'?(p.due?'Fällig, Freigabe offen':'Freigabe offen'):p.due?'Versand fällig':'Freigegeben, Versand offen'));
   }
   if(['unknown','returned','rejected'].includes(p.state)||p.possibleReturn&&p.state!=='returned')
     note('status',name+' · '+(p.possibleReturn&&p.state!=='returned'?'Mögliche Rückgabe prüfen':p.caption));
   if(['draft','approved','due','submitted','unknown'].includes(p.state)&&day(first.date)<=day(f.today)+7){
     for(const t of o.payments)outgoing+=cents(t.amount)??0n;
   }
   return {order:o,...p};
 });
 const balance=cents(a.balance),floor=cents(f.floor)??0n;
 if(balance!==null&&(balance<floor||outgoing>0n&&balance-outgoing<floor))
    note('risk',(outgoing>0n?'Nach Abzug von '+eur(outgoing)+' für offene Aufträge bis in sieben Tagen verbleiben rechnerisch '+eur(balance-outgoing):
     'Der Saldo von '+eur(balance)+' liegt unter dem Kontopuffer von '+eur(floor))+
      '. Saldo vom '+(validDay(a.day)?date(a.day):'unbekannten Stichtag')+' prüfen.');
 missingPayments(a,f.today,n=>notes.push(n));
 return {notes,orders,missing,latest,difference,check,month};
}
