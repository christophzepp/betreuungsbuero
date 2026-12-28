import {Fault} from './errors.ts';
import {validDay} from './values.ts';
export const holidayRegions={
 DE:'Deutschland · bundesweit',BW:'Baden-Württemberg',BY:'Bayern',BE:'Berlin',BB:'Brandenburg',
 HB:'Bremen',HH:'Hamburg',HE:'Hessen',MV:'Mecklenburg-Vorpommern',NI:'Niedersachsen',
 NW:'Nordrhein-Westfalen',RP:'Rheinland-Pfalz',SL:'Saarland',SN:'Sachsen',ST:'Sachsen-Anhalt',
 SH:'Schleswig-Holstein',TH:'Thüringen'
};
export type DeadlineWarnings={
 days:number[];
 time:string;
 workingDays:number[];
 holidays:string[];
 critical:boolean;
 region?:keyof typeof holidayRegions;
 recipients?:'assigned';
 substituteFrom?:string;
 substituteThrough?:string;
};
export function defaultDeadlineWarnings():DeadlineWarnings{
 return {days:[7,1,0],time:'08:00',workingDays:[1,2,3,4,5],holidays:[],critical:false};
}
export function deadlineWarnings(input:unknown):DeadlineWarnings{
 const v=input as DeadlineWarnings;
 const numbers=(a:unknown,min:number,max:number,count:number)=>Array.isArray(a)&&a.length>0&&a.length<=count
  &&new Set(a).size===a.length&&a.every(d=>Number.isSafeInteger(d)&&d>=min&&d<=max);
 if(!v||typeof v!=='object'||Object.keys(v).some(k=>!['critical','days','holidays','time','workingDays','region','recipients','substituteFrom','substituteThrough'].includes(k))
  ||Object.hasOwn(v,'region')&&(typeof v.region!=='string'||!Object.hasOwn(holidayRegions,v.region))
  ||Object.hasOwn(v,'recipients')&&v.recipients!=='assigned'
  ||(Object.hasOwn(v,'substituteFrom')||Object.hasOwn(v,'substituteThrough'))&&
     (v.recipients!=='assigned'||!validDay(v.substituteFrom)||!validDay(v.substituteThrough)||v.substituteFrom>v.substituteThrough)
  ||typeof v.critical!=='boolean'||typeof v.time!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(v.time)
  ||!numbers(v.days,0,365,12)||!numbers(v.workingDays,1,7,7)
  ||!Array.isArray(v.holidays)||v.holidays.length>366||!v.holidays.every(validDay)||new Set(v.holidays).size!==v.holidays.length)
  throw new Fault(422,'INVALID_INPUT','Fristwarnungen prüfen. Bis zu zwölf verschiedene Vorlauftage von 0 bis 365, Uhrzeit, Büroarbeitstage von 1 bis 7 und freie Tage als Datum angeben.');
 return structuredClone(v);
}
