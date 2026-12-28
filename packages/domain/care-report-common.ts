import {Fault} from '@betreuungsbuero/contracts';
import {validDay} from '@betreuungsbuero/contracts/values';
import {object,type Stored} from './care-derived.ts';
export {object,type Stored};
export const text=(v:unknown)=>typeof v==='string'?v.trim():typeof v==='number'&&Number.isFinite(v)?String(v):'';
export const norm=(v:unknown)=>text(v).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('de-DE');
export function record(v:unknown):Stored{if(v===undefined)return {};if(!v||typeof v!=='object'||Array.isArray(v))throw new Fault(503,'CARE_DATA_UNSUPPORTED','Ein Fachabschnitt hat ein unbekanntes Format. Die Berichtsvorbereitung wurde nicht übernommen.');return v as Stored;}
export function list(v:unknown):Stored[]{if(v===undefined)return [];if(!Array.isArray(v))throw new Fault(503,'CARE_DATA_UNSUPPORTED','Eine Fachliste hat ein unbekanntes Format.');if(v.length>500)throw new Fault(422,'REPORT_LIMIT','Eine Fachliste fehlt oder überschreitet die geprüfte Größe. Bitte den Bestand prüfen.');return v.map(record);}
export const lines=(values:unknown[])=>[...new Map(values.map(text).filter(Boolean).map(v=>[norm(v),v])).values()].join('\n');
export const join=(values:unknown[],separator=' · ')=>values.map(text).filter(Boolean).join(separator);
export function day(v:unknown){const s=text(v);if(validDay(s as unknown))return s;const m=/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(s),date=m?`${m[3]}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`:s.match(/^\d{4}-\d{2}-\d{2}T/)?.[0].slice(0,10);return validDay(date)?date:'';}
export function inPeriod(v:unknown,from:string,to:string,end?:unknown){const a=day(v),b=end===undefined?a:day(end);return (!from||!b||b>=from)&&(!to||!a||a<=to);}
export function address(p:Stored){return join([p.institution,join([p.street||p.streetOnly,join([p.houseNumber||p.house,p.houseLetter],'')],' '),p.postbox?`Postfach ${text(p.postbox).replace(/^Postfach\s*/i,'')}`:'',join([p.postalCode||p.postal,p.city],' '),p.foreignCity||p.foreignAddress,p.country],', ');}
export function reportSlot(data:Stored,key:string):unknown{if(key.startsWith('meta.'))return record(data.meta)[key.slice(5)];const [id,sub='value']=key.split('.');return record(record(data.fields)[id])[sub];}
export function proposalProtected(data:Stored,key:string){const value=reportSlot(data,key),cell=key.startsWith('meta.')?{}:record(record(data.fields)[key.split('.')[0]]),origin=record(record(data.__sfCareOrigins)[key]);
 return origin.source==='manual'||cell.source==='manual'||cell.cleared===true||cell.reviewed===true||!!text(value)&&!(origin.source==='care-report'&&JSON.stringify(origin.value)===JSON.stringify(value))||value!==undefined&&value!==null&&typeof value!=='string'&&typeof value!=='number';
}
