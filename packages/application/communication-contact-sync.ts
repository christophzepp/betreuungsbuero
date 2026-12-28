import {communicationValue,type CommunicationValue} from '@betreuungsbuero/contracts/communication';
import {exportContactVcard,importContactVcard} from '@betreuungsbuero/contracts/communication-vcard';
export type CardRemote={href:string;etag:string;vcard:string};
const same=(a:unknown,b:unknown):boolean=>{if(a===b)return true;if(!a||!b||typeof a!=='object'||typeof b!=='object')return false;if(Array.isArray(a)||Array.isArray(b))return Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((x,i)=>same(x,b[i]));const x=a as Record<string,unknown>,y=b as Record<string,unknown>;return Object.keys(x).length===Object.keys(y).length&&Object.keys(x).every(k=>Object.hasOwn(y,k)&&same(x[k],y[k]));};
export function contactSync(local:CommunicationValue,baseline:string,remote:CardRemote){
 const base=importContactVcard(baseline),next=importContactVcard(remote.vcard),conflicts:string[]=[],value=structuredClone(local);
 for(const key of new Set(['$title',...Object.keys(base.data),...Object.keys(local.data),...Object.keys(next.data)])){const title=key==='$title',a=title?base.title:base.data[key],l=title?local.title:local.data[key],r=title?next.title:next.data[key];if(!same(l,a)&&!same(r,a)&&!same(l,r)){conflicts.push(key);continue;}const chosen=!same(r,a)?r:l;if(title)value.title=chosen;else if(chosen===undefined)delete value.data[key];else value.data[key]=structuredClone(chosen);}
 const valid=communicationValue(value),write=!same({...next,caseId:valid.caseId,visibility:valid.visibility},valid);
 const known=/^(?:[^:;]+\.)?(?:BEGIN|END|VERSION|FN|N|ORG|EMAIL|TEL|ADR|NOTE|CATEGORIES|PHOTO|LOGO|X-BETREUUNGSBUERO-COMMUNICATION|X-BETREUUNGSBUERO-DATA)(?:;|:)/i,retained=remote.vcard.replace(/\r\n[ \t]/g,'').split(/\r?\n/).filter(line=>line&&!known.test(line)),vcard=exportContactVcard(valid).replace('END:VCARD\r\n',(retained.length?retained.join('\r\n')+'\r\n':'')+'END:VCARD\r\n');
 return {...remote,value:valid,conflicts,writeVcard:write?vcard:''};
}
