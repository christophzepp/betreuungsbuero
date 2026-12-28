import {careAreas,careInvalid} from './care.ts';
import {validDay} from './values.ts';
export const summaryAreas=['gesundheit','wohnen','faehigkeiten','wuensche'] as const;
export type SummaryQuery={area:typeof summaryAreas[number];from:string;to:string};
export type CareSummary={caseId:string;title:string;revision:number;query:SummaryQuery;sections:{id:string;label:string;entries:{entry:string;fields:{label:string;value:string}[];dateUncertain:boolean}[]}[]};
export function summaryQuery(q:URLSearchParams):SummaryQuery{
 if([...q.keys()].some(k=>!['area','from','to'].includes(k)||q.getAll(k).length!==1))throw careInvalid();
 const area=q.get('area')??'gesundheit',from=q.get('from')??'',to=q.get('to')??'';
 if(!summaryAreas.some(x=>x===area)||from&&!validDay(from)||to&&!validDay(to)||from&&to&&from>to)throw careInvalid('Bitte Bereich und Berichtszeitraum prüfen.');
 return {area:area as SummaryQuery['area'],from,to};
}
export const summaryLabel=(area:SummaryQuery['area'])=>careAreas[area];
