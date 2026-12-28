import {validDay} from './values.ts';
import {invalid} from './cases.ts';
export type ChronicleQuery={from:string;to:string;cursor:string};
export type ChroniclePage={items:{id:string;at:string;actor:string;kind:string;action:string;title:string;href:string}[];next:string|null};
export function chronicleQuery(q:URLSearchParams):ChronicleQuery{if([...q.keys()].some(k=>!['from','to','cursor'].includes(k)||q.getAll(k).length!==1))throw invalid();const v={from:q.get('from')??'',to:q.get('to')??'',cursor:q.get('cursor')??''};if(v.from&&!validDay(v.from)||v.to&&!validDay(v.to)||v.from&&v.to&&v.from>v.to||v.cursor.length>2000)throw invalid();return v;}
