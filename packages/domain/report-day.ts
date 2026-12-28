import {day} from './care-report-common.ts';
export const reportDay=(r:Record<string,unknown>)=>documentationDay(r.occurredAt===undefined||r.occurredAt===null||r.occurredAt===''?r.date:r.occurredAt);
export function documentationDay(raw:unknown){
 if(typeof raw!=='string')return '';
 const s=raw.trim(),parts=/^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
 if(parts)return day([parts[1],parts[2].padStart(2,'0'),parts[3].padStart(2,'0')].join('-'));
 // Preserve the written calendar day. Converting to UTC could cross a period boundary.
 if(s.includes('T')&&!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,9})?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)?$/.test(s))return '';
 return day(s);
}
