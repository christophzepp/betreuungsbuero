import {identityInvalid,profileFields,permissionKeys} from './identity.ts';
import {officeProfileFields,letterheadFields} from './settings.ts';
export type IdentityFieldHistory={revision:number;actor:string;action:string;target:string;at:string;fields:Record<string,unknown>;omittedUnknownFields:number};
const bad=()=>identityInvalid('Ein früherer Verwaltungsstand ist nicht eindeutig lesbar. Es wird kein unvollständiger Verlauf ausgegeben.');
export function identityHistoryFields(action:string,target:string,raw:unknown){
 let unknown=0;const object=(v:unknown):Record<string,unknown>=>{if(!v||typeof v!=='object'||Array.isArray(v))throw bad();return v as Record<string,unknown>;};
 function pick(v:unknown,allowed:readonly string[],type:'string'|'boolean'|'theme'='string'){const input=object(v),out:Record<string,unknown>={};for(const key of Object.keys(input)){if(!allowed.includes(key)){unknown++;continue;}const value=input[key],boolean=type==='boolean'||type==='theme'&&key==='scheduleEnabled';if(typeof value!==(boolean?'boolean':'string')||typeof value==='string'&&(value.length>10000||value.includes('\0')))throw bad();out[key]=value;}return out;}
 let fields:Record<string,unknown>;
 if(action==='selfProfile')fields={profile:pick(raw,profileFields)};
 else if(action==='user'){
  const v=object(raw);fields={};for(const key of Object.keys(v)){if(['username','displayName'].includes(key))Object.assign(fields,pick({[key]:v[key]},[key]));else if(['active','onlineAllowed','administrator'].includes(key))Object.assign(fields,pick({[key]:v[key]},[key],'boolean'));else if(key==='profile')fields.profile=pick(v.profile,profileFields);else if(key==='permissions')fields.permissions=pick(v.permissions,permissionKeys,'boolean');else unknown++;}
 }else if(action==='settings'){
  const kind=target.slice(target.lastIndexOf(':')+1);if(kind==='profile')fields=pick(raw,officeProfileFields);else if(kind==='letterhead')fields=pick(raw,letterheadFields);else if(kind==='theme')fields=pick(raw,['preference','scheduleEnabled','lightFrom','darkFrom'],'theme');else if(kind==='timeZone')fields=pick(raw,['timeZone']);else if(kind==='logo'){
   if(raw===null)fields={removed:true};else{fields=pick(raw,['mime','sha256']);if(typeof fields.mime!=='string'||!['image/png','image/jpeg'].includes(fields.mime)||typeof fields.sha256!=='string'||!/^[a-f0-9]{64}$/.test(fields.sha256))throw bad();fields.historicalBytesAvailable=false;}
  }else throw bad();
 }else throw bad();
 return {fields,omittedUnknownFields:unknown};
}
