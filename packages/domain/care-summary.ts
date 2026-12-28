import {careSection,careDisplay,type CareValue} from '@betreuungsbuero/contracts/care';
import {validDay} from '@betreuungsbuero/contracts/values';
import type {SummaryQuery,CareSummary} from '@betreuungsbuero/contracts/care-summary';
export function summaryEntries(section:string,rows:{entry:string;values:Record<string,unknown>}[],query:SummaryQuery):CareSummary['sections'][number]['entries']{
 const spec=careSection(section),periods:Record<string,[string,string]>={appointments:['from','to'],hospital:['from','to'],procedures:['from','to'],diagnoses:['since',''],planning:['eventDate',''],'linked-tasks':['startDate','dueDate'],'linked-deadlines':['dueDate',''],'linked-calendar':['date',''],
 'housing-security':['entryDate','endDate'],accessibility:['entryDate','endDate'],'housing-problems':['entryDate','endDate'],'housing-support':['entryDate','endDate']};
 return rows.flatMap(row=>{const values=row.values;
  if(values.active===false||values.includeInReports===false)return [];
  const period=periods[section];let dateUncertain=false;
  if(period){const a=values[period[0]],b=period[1]?(values[period[1]]||(['appointments','hospital','procedures'].includes(section)?a:'')):a,from=validDay(a)?a:'',to=validDay(b)?b:'';
   dateUncertain=!!a&&!from||!!b&&!to||!a&&!b;
   // Unknown historical dates remain visible for review instead of being guessed or silently excluded.
   if(!dateUncertain&&(query.to&&from&&from>query.to||query.from&&to&&to<query.from))return [];
  }
  const fields=spec.fields.filter(f=>!['active','includeInReports'].includes(f.key)).flatMap(f=>{
   const value=values[f.key];if(value===null||value===undefined||value===''||Array.isArray(value)&&!value.length)return [];
   return [{label:f.label,value:typeof value==='boolean'?(value?'Ja':'Nein'):careDisplay(value as CareValue)}];
  });
  return fields.length?[{entry:row.entry,fields,dateUncertain}]:[];
 });
}
