import {extensionClient} from '@betreuungsbuero/contracts/integration-client';
import {careSection,type CarePage} from '@betreuungsbuero/contracts/care';
import {uuidPattern} from '@betreuungsbuero/contracts/values';
import type {CasePage} from '@betreuungsbuero/contracts/cases';
export function extensionOrigin(value:string){const u=new URL(value);if(u.protocol!=='https:'||u.username||u.password||u.pathname!=='/'||u.search||u.hash)throw Error('Bitte nur die HTTPS-Adresse Ihres Büros angeben.');return u.origin;}
export function readOnlyExtension(origin:string,token:string,request:typeof fetch=fetch){const base=extensionOrigin(origin),client=extensionClient(base,token,request);return {
 async connect(){const c=await client.capabilities();if(c.channel!=='extension'||!Array.isArray(c.scopes)||!c.scopes.includes('cases:read')||!Array.isArray(c.operations)||!c.operations.includes('cases.list')||!c.operations.includes('care.read'))throw Error('Ein Browsererweiterungszugang mit Fallleserecht ist erforderlich.');return c;},
 async cases(q:string,cursor=''):Promise<CasePage>{const p=await client.cases({q,cursor,state:'all',limit:'25'});if(!p||!Array.isArray(p.items)||p.items.length>25||p.items.some((r:any)=>!uuidPattern.test(r.caseId)||typeof r.title!=='string')||p.next!==null&&typeof p.next!=='string')throw Error('Fallliste nicht bestätigt.');return p;},
 async section(caseId:string,section:string,entry='',cursor=''):Promise<CarePage>{if(!uuidPattern.test(caseId))throw Error('Fallkennung prüfen.');careSection(section);const p=await client.call({operation:'care.read',input:{caseId,section,...(entry?{entry}:{}),...(cursor?{cursor}:{})}});if(!p||p.caseId!==caseId||p.section!==section||!Number.isSafeInteger(p.revision)||!Array.isArray(p.items)||p.items.length>100||p.next!==null&&typeof p.next!=='string')throw Error('Abschnitt nicht bestätigt.');return p;},
 link:(caseId:string,section:string)=>{if(!uuidPattern.test(caseId))throw Error('Fallkennung prüfen.');careSection(section);return base+'/faelle/'+caseId+'/betreuung/'+encodeURIComponent(section);}
};}
