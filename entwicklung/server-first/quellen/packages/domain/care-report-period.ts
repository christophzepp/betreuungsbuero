import {validDay} from '@betreuungsbuero/contracts/values';
import {documentationDay} from './report-day.ts';

// A proposal never changes a saved period. Use the office's civil day and
// complete dates, independent of host timezone, UTC offset or billing dates.
export type ReportPeriod={from:string;to:string;reason:string};
const onYear=(md:string,y:number)=>{
 const value=y+'-'+md;
 return validDay(value)?value:md==='02-29'&&validDay(y+'-02-28')?y+'-02-28':'';
};
function parse(part:string){
 if(/^\d{1,2}\.\d{1,2}\.?$/.test(part)){
  const day=documentationDay(part.replace(/\.$/,'')+'.2000');
  return day?{day:'',md:day.slice(5)}:null;
 }
 const day=documentationDay(part);
 return day?{day,md:day.slice(5)}:null;
}
function yearRange(rule:string,anchor:string,start:string){
 if(/^[1-9]\d{3}$/.test(rule))return {from:rule+'-01-01',to:rule+'-12-31'};
 const m=rule.match(/^(\d{4}-\d\d?-\d\d?|\d\d?\.\d\d?\.?(?:\d{4})?)\s*(?:[-–—]|bis)\s*(\d{4}-\d\d?-\d\d?|\d\d?\.\d\d?\.?(?:\d{4})?)$/i);
 if(rule&&!m)return;
 const a=m?parse(m[1]):start?{day:'',md:start.slice(5)}:null,b=m?parse(m[2]):null;
 if(!a||m&&!b)return;
 const rollover=b&&a.md>b.md?1:0;
 const year=(day:string)=>Number(day.slice(0,4));
 if(b&&(a.day||b.day))return {from:a.day||onYear(a.md,year(b.day)-rollover),to:b.day||onYear(b.md,year(a.day)+rollover)};
 const y=year(anchor)-(onYear(a.md,year(anchor))>anchor?1:0);
 const from=onYear(a.md,y);
 if(b&&!(a.md==='03-01'&&b.md==='02-28'))return {from,to:onYear(b.md,y+rollover)};
 const next=onYear(a.md,y+1);
 if(!next)return;
 return {from,to:new Date(Date.parse(next)-86400000).toISOString().slice(0,10)};
}
export function reportPeriod(section:string,care:Record<string,unknown>,today:string):ReportPeriod|undefined{
 if(!validDay(today)||!['report-annual_assets','report-annual_noassets','report-initial','report-closing'].includes(section))return;
 const [start,takeover,end]=['startDate','takeoverDate','endDate'].map(k=>care[k]);
 for(const value of [start,takeover,end])if(value!=null&&value!==''&&(!documentationDay(value)||String(value).includes('T')))return;
 const from=[documentationDay(start),documentationDay(takeover)].sort().at(-1)!;
 const last=documentationDay(end);
 if(last&&from>last)return;
 const stop=last&&last<today?last:today;
 if(section==='report-initial')return from&&stop>=from?{from,to:stop,reason:'Beginn oder spätere Übernahme bis zum heutigen Tag oder früheren Betreuungsende'}:undefined;
 if(section==='report-closing')return from&&last?{from,to:last,reason:'Gesamte Betreuung ab Beginn oder Übernahme. Bitte den Anschluss an den letzten versandten Bericht prüfen.'}:undefined;
 if(care.reportPeriod!=null&&typeof care.reportPeriod!=='string')return;
 const rule=String(care.reportPeriod??'').trim();
 const span=yearRange(rule,stop<from?from:stop,from);
 if(!span?.from||!span.to)return;
 const begin=span.from<from?from:span.from,to=last&&span.to>last?last:span.to;
 if(begin>to)return;
 return {from:begin,to,reason:rule?'Berichtszeitraum laut Stammdaten, begrenzt auf die Betreuung':'Betreuungsjahr ab Beginn oder späterer Übernahme'};
}
