import {validDay} from '@betreuungsbuero/contracts/values';import {LegacySheetEditor} from './legacy-sheet-editor.ts';import {LegacyDateStyles} from './legacy-date-styles.ts';
export const officeWorkbookCents=(value:string)=>{if(!/^-?\d+\.\d{2}$/.test(value))throw Error('OFFICE_WORKBOOK_AMOUNT');return BigInt(value.replace('.',''));};
export const officeWorkbookDecimal=(n:bigint)=>{const abs=n<0n?-n:n;return (n<0n?'-':'')+(abs/100n)+'.'+String(abs%100n).padStart(2,'0');};
export function officeWorkbookValues(dates:LegacyDateStyles){
 const text=(w:LegacySheetEditor,r:number,c:number,v:unknown)=>w.set(r,c,v===undefined||v===null?'':String(v));
 const money=(w:LegacySheetEditor,r:number,c:number,v:unknown)=>{const s=String(v??''),numeric=/^-?\d+\.\d{2}$/.test(s)&&s.replace(/[-.]/g,'').replace(/^0+/,'').length<=15;w.set(r,c,s,numeric,numeric?dates.money(w.styleAt(r,c)):undefined);};
 const day=(w:LegacySheetEditor,r:number,c:number,v:unknown)=>{if(typeof v==='string'&&validDay(v)&&v>='1900-01-01'){const n=(Date.parse(v+'T00:00:00Z')-Date.UTC(1899,11,31))/86400000+(v>='1900-03-01'?1:0);w.set(r,c,String(n),true,dates.date(w.styleAt(r,c)));}else text(w,r,c,v);};return {text,money,day};
}
