import {Fault} from '@betreuungsbuero/contracts';
import {bankWindow,validIban} from '@betreuungsbuero/contracts/finance-bank';
import {financeInvalid} from '@betreuungsbuero/contracts/finance';
import {paymentDraft} from '@betreuungsbuero/contracts/finance-payment';
import {checkBatch,paymentTotal} from '@betreuungsbuero/contracts/finance-orders';
import {validDay} from '@betreuungsbuero/contracts/values';
import type {Challenge,FintsRequest,FintsView,Schedule,Standing} from './fints-ports.ts';

export const malformed=()=>new Fault(502,'BANK_RESPONSE_INVALID','Die Bankantwort war unvollständig oder nicht eindeutig.');
export const denied=()=>new Fault(403,'WRITE_FORBIDDEN','Für diesen Bankvorgang fehlt die Berechtigung.');
export const conflict=()=>new Fault(409,'FINANCE_CONFLICT','Kontozuordnung, Auftrag oder Dialog ist nicht mehr aktuell. Bitte den Bankstand prüfen.');
export const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin'}).format(new Date());
type Form=Record<string,string>;
export function keys(f:Form,allowed:string[]){
  if(Object.keys(f).some(k=>!allowed.includes(k)||typeof f[k]!=='string'||f[k].length>2000||/[\0\u202a-\u202e\u2066-\u2069]/u.test(f[k])))throw financeInvalid();
}
function text(value:unknown,max:number):value is string {
  return typeof value==='string'&&value.length<=max&&!/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(value);
}
function validSchedule(s:Schedule) {
  return ['M','W'].includes(s.unit)&&Number.isInteger(s.interval)&&s.interval>=1&&s.interval<=99&&
    Number.isInteger(s.day)&&s.day>=1&&s.day<=(s.unit==='M'?31:7)&&validDay(s.first)&&
    (s.last===''||validDay(s.last)&&s.last>=s.first);
}
export function standingList(rows?:Standing[]){
  if(!Array.isArray(rows)||rows.length>1000)throw malformed();
  const ids=new Set<string>();
  for(const s of rows){
    if(!s||!text(s.id,200)||!s.id.trim()||ids.has(s.id)||!text(s.name,200)||!text(s.purpose,500)||
       !text(s.bic,11)||!validIban(s.iban)||!text(s.amount,18)||!/^\d+\.\d{2}$/.test(s.amount)||!validSchedule(s))throw malformed();
    ids.add(s.id);
  }
  return rows;
}
export function prompt(c:Challenge):Challenge{
  if(!['method','medium','tan','push','vop','send'].includes(c.kind)||typeof c.message!=='string'||c.message.length>8000||
     /[\0\u202a-\u202e\u2066-\u2069]/u.test(c.message))throw malformed();
  if(['method','medium'].includes(c.kind)&&(!Array.isArray(c.options)||c.kind==='method'&&c.options.length<1||c.options.length>100||
     c.options.some(o=>!o||!text(o.value,256)||!o.value||!text(o.label,512))))throw malformed();
  if(c.image!==undefined&&(typeof c.image!=='string'||c.image.length>1000000||!/^data:image\/(?:png|jpeg|gif);base64,[a-zA-Z0-9+/]+=*$/.test(c.image)))throw malformed();
  if(c.flicker!==undefined&&!text(c.flicker,2000))throw malformed();
  return {type:'challenge',kind:c.kind,message:c.message,...(c.options?{options:c.options.map(({value,label})=>({value,label}))}:{}),
    ...(c.image?{image:c.image}:{}),...(c.flicker?{flicker:c.flicker}:{})};
}
export function answerValid(c:Challenge,value:string){
  if(!text(value,256)||!value.trim())return false;
  if(c.kind==='medium'&&!c.options?.length)return value.length<=32;
  if(c.kind==='method'||c.kind==='medium'||c.kind==='reconcile')return c.options?.some(o=>o.value===value);
  if(c.kind==='tan')return /^[a-zA-Z0-9]{1,64}$/.test(value);
  return value==='yes';
}

export function prepare(f:Form,v:FintsView,original?:Standing):FintsRequest{
  const action=f.action as FintsRequest['action'];
  const write=['transfer','create','edit','delete'].includes(action);
  if(write&&!v.canPay)throw denied();
  if(!write&&!['connect','sync','list'].includes(action))throw financeInvalid();
  if((action==='connect')===v.bound)throw conflict();
  if(write&&action!=='transfer'&&v.pending.length)throw conflict();
  const edit=action==='edit'||action==='delete';
  const payment=action==='create'||action==='edit';
  keys(f,['action','revision','userId','customerId','pin',...(action==='sync'?['from','through']:[]),
    ...(action==='transfer'?['orderId']:[]),...(edit?['listToken','originalId']:[]),
    ...(payment?['debtorName','name','iban','bic','amount','purpose','unit','interval','day','first','last']:[])]);
  if(!text(f.userId,100)||!f.userId.trim()||!text(f.customerId??'',100)||!text(f.pin,99)||!f.pin||/[^\x00-\xff]/u.test(f.pin+f.userId+(f.customerId??'')))throw financeInvalid('Bitte die Bankkennung und PIN prüfen.');
  const request:FintsRequest={action,iban:v.iban,blz:v.blz,userId:f.userId.trim(),customerId:f.customerId?.trim()??'',pin:f.pin};
  if(action==='sync'){
    const w=bankWindow({from:f.from,through:f.through});
    Object.assign(request,w);
  }
  if(action==='transfer'){
    // The form only identifies the order. The approved record determines its type and all items.
    if(v.batch){
      checkBatch(f.orderId,v.batch);
      return {...request,action:'batch',batchId:f.orderId,payments:v.batch};
    }
    if(!v.transfer||v.transfer.date<today())throw financeInvalid('Bitte einen freigegebenen Einzelauftrag mit aktuellem oder zukünftigem Datum wählen.');
    request.payment=v.transfer;
  }
  if(edit){
    if(!original||original.id!==f.originalId)throw conflict();
    request.original=original;
  }
  if(payment){
    const schedule:Schedule={unit:f.unit as Schedule['unit'],interval:Number(f.interval),day:Number(f.day),first:f.first,last:f.last??''};
    if(!/^\d{1,2}$/.test(f.day)||!/^\d{1,2}$/.test(f.interval)||!validSchedule(schedule)||schedule.first<today()&&schedule.first!==original?.first)
      throw financeInvalid('Rhythmus, Ausführungstag und Laufzeit des Dauerauftrags prüfen.');
    const startDay=new Date(schedule.first+'T00:00:00Z');
    if((schedule.unit==='W'?(startDay.getUTCDay()||7):startDay.getUTCDate())!==schedule.day&&
       !(original&&original.first===schedule.first&&original.day===schedule.day&&original.unit===schedule.unit))
      throw financeInvalid('Das erste Ausführungsdatum passt nicht zum gewählten Ausführungstag.');
    const amount=(f.amount??'').trim().replace(',','.').replace(/^(\d+)$/,'$1.00').replace(/\.(\d)$/,'.$10');
    request.payment=paymentDraft({id:crypto.randomUUID(),date:f.first,name:f.name?.trim(),iban:f.iban,bic:f.bic??'',amount,purpose:f.purpose??'',
      debtorName:f.debtorName?.trim(),debtorIban:v.iban,debtorBic:''},true);
    request.schedule=schedule;
  }
  return request;
}
export const descriptions={connect:'Konto verbinden',sync:'Umsätze abrufen',list:'Daueraufträge abrufen',transfer:'Überweisung',batch:'SEPA-Sammelüberweisung',
  create:'Dauerauftrag anlegen',edit:'Dauerauftrag ändern',delete:'Dauerauftrag löschen'};
function cycle(s:Schedule){return ' · alle '+s.interval+(s.unit==='M'?' Monat(e), Monatstag ':' Woche(n), Wochentag (Mo = 1) ')+s.day+' · ab '+s.first+(s.last?' bis '+s.last:' ohne Enddatum');}
export function summary(r:FintsRequest){
  const p=r.payment,o=r.original;
  const detail=(a:Pick<Standing,'amount'|'iban'|'name'|'purpose'|'bic'>)=>[a.name,a.iban,a.bic,a.amount+' EUR',a.purpose].filter(Boolean).join(' · ');
  if(r.action==='batch'&&r.payments){
    const items=r.payments;
    return [descriptions.batch+' · '+items.length+' Zahlungen · Gesamtbetrag '+paymentTotal(items),
      items[0].debtorName+' · '+r.iban+' · '+items[0].date,'Auftrag '+r.batchId,
      ...items.map((item,i)=>(i+1)+'. '+detail(item))].join('\n');
  }
  return [descriptions[r.action]+' · Konto '+r.iban,r.from&&r.from+' bis '+r.through,
    o&&'Bisher · '+o.id+' · '+detail(o)+cycle(o),p&&(o?'Neu · ':'')+detail(p)+(r.schedule?cycle(r.schedule):' · '+p.date)].filter(Boolean).join('\n');
}
