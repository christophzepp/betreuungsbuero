import {officeFields,officeKind,officeInvalid,type OfficeValue} from './office.ts';
import {remunerationInput} from './office-remuneration.ts';
export type OfficeFieldHistoryEntry={revision:number;actor:string;action:string;at:string;owner:string;state:string;deleted:boolean;number:string;total:string;value:OfficeValue;omittedUnknownFields:number};
// Preserve present known fields exactly. Missing old fields stay absent; unknown
// raw keys are counted but neither their names nor their contents are exported.
export function officeHistoryValue(input:unknown){
 if(!input||typeof input!=='object'||Array.isArray(input))throw officeInvalid('Gespeicherte Büroverlaufswerte sind nicht lesbar.');
 const source=input as Record<string,unknown>,kind=officeKind(source.kind),value:OfficeValue={kind};let omittedUnknownFields=0;
 const scalar=(v:unknown)=>{if(typeof v!=='string')throw officeInvalid('Ein früheres Bürofeld benötigt eine ausdrückliche Formatzuordnung.');return v;};
 const project=(v:unknown,keys:string[])=>{if(!v||typeof v!=='object'||Array.isArray(v))throw officeInvalid('Frühere Büropositionen sind nicht lesbar.');const result:Record<string,string>={};for(const [key,field]of Object.entries(v)){if(keys.includes(key))result[key]=scalar(field);else omittedUnknownFields++;}return result;};
 const fields=officeFields[kind].map(f=>f.key),extras=kind==='invoice'?['lines','calculation']:kind==='qualification'?['trainings']:[];
 for(const [key,v]of Object.entries(source)){if(key==='kind')continue;if(fields.includes(key)){value[key]=scalar(v);continue;}if(!extras.includes(key)){omittedUnknownFields++;continue;}
  if(key==='calculation'){value[key]=v===null?null:remunerationInput(v);continue;}
  if(!Array.isArray(v)||v.length>10000)throw officeInvalid('Der frühere Büropositionsverlauf überschreitet die unterstützte Größe.');
  value[key]=v.map(row=>project(row,key==='lines'?['description','quantity','unitPrice']:['title','day','institution','hours','note']));
 }
 return {value,omittedUnknownFields};
}
