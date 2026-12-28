import {careSection,validCareValue,type CareCommand,type CareValue} from '@betreuungsbuero/contracts/care';
import {at,object,text,type Stored,type Derived} from './care-values.ts';
// Source-backed compatibility fields: update only empty or still-equivalent targets.
// A historical difference and every explicit manual override remain authoritative.
export function careAliases(data:Stored,c:CareCommand,next:Stored):Derived[]{
 if(c.action==='remove')return [];
 const spec=careSection(c.section),container=at(data,spec.path),before=object(spec.list?(Array.isArray(container)?container[Number(c.entry)]:null):container),changes:Record<string,CareValue>={};
 const destination=c.section==='person-legacy'?'person':c.section==='person'?'person-legacy':c.section;
 const target=(key:string,value:unknown,prior:unknown)=>{
  const current=before[key],origin=object(object(before.__sfCareOrigins)[key]);
  const definition=careSection(destination).fields.find(f=>f.key===key)??spec.fields.find(f=>f.key===key);
  if(definition&&validCareValue(definition,value)&&!(key in c.changes)&&origin.source!=='manual'&&(current===undefined||current===null||current===''||JSON.stringify(current)===JSON.stringify(prior)||origin.source==='stammdaten'&&JSON.stringify(origin.value)===JSON.stringify(current))&&JSON.stringify(current)!==JSON.stringify(value))changes[key]=value;
 };
 if(['person','person-legacy'].includes(c.section)){
  const pairs=[['streetOnly','street'],['houseNumber','house'],['postalCode','postal']];
  for(const [modern,old] of pairs){const from=c.section==='person'?modern:old,to=c.section==='person'?old:modern;if(from in c.changes)target(to,next[from],before[from]);}
 }
 if(['person','person-legacy'].includes(c.section)){
  const addressKeys=['streetOnly','street','houseNumber','house','houseLetter','postalCode','postal','city','postbox','foreignCity','country'];
  const address=(v:Stored,changed=false)=>{const pick=(a:string,b:string)=>text(changed&&b in c.changes?v[b]:v[a]??v[b]);return [[pick('streetOnly','street'),[pick('houseNumber','house'),text(v.houseLetter)].filter(Boolean).join('')].filter(Boolean).join(' ')||(v.postbox?`Postfach ${text(v.postbox)}`:''),[pick('postalCode','postal'),text(v.city)].filter(Boolean).join(' '),text(v.foreignCity),text(v.country)].filter(Boolean).join(', ');};
  if(addressKeys.some(k=>k in c.changes))target('address',address(next,true),address(before));
 }
 if(c.section==='person'){
  for(const k of ['landline','mobile','fax'])if(`${k}Area` in c.changes||`${k}Number` in c.changes){
   const join=(v:Stored)=>[v[k+'Area'],v[k+'Number']].map(text).map(s=>s.trim()).filter(Boolean).join(' ');
   // Combined fields belong to this section, unlike the address aliases.
   const value=join(next),old=join(before),origin=object(object(before.__sfCareOrigins)[k]);
   if(!(k in c.changes)&&origin.source!=='manual'&&(!before[k]||before[k]===old)&&value!==before[k])changes[k]=value;
  }
  if(['landline','mobile','landlineArea','landlineNumber','mobileArea','mobileNumber'].some(k=>k in c.changes))target('phone',(changes.landline??next.landline)||(changes.mobile??next.mobile)||'',before.landline||before.mobile||'');
 }
 if(c.section==='health-master'&&'marks' in c.changes&&Array.isArray(next.marks))target('marksText',next.marks.join(', '),Array.isArray(before.marks)?before.marks.join(', '):undefined);
 // Split outputs by actual owning section; never write a path through the wrong catalogue.
 const grouped=new Map<string,Record<string,CareValue>>();
 for(const [key,value] of Object.entries(changes)){const owner=careSection(destination).fields.some(f=>f.key===key)?destination:c.section;if(!grouped.has(owner))grouped.set(owner,{});grouped.get(owner)![key]=value;}
 return [...grouped].map(([section,values])=>({section,entry:spec.list?c.entry:'',action:'change',changes:values,source:'stammdaten'}));
}
