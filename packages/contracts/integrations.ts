import {Fault,uuidPattern} from './health-note.ts';
import {keys,scheduleId,scheduleText} from './scheduling.ts';
export const integrationVersion='1';
export const integrationChannels=['api','extension','sp-plugin','mcp','webdav'] as const;
export const integrationScopes=['cases:read','cases:write','documents:read','documents:write','finance:read','finance:write','schedule:read','schedule:write'] as const;
export type IntegrationGrant={id:string;actor:string;channel:typeof integrationChannels[number];label:string;scopes:string[];caseIds:string[];allCases:boolean;office:boolean;origins:string[];expiresAt:string;revoked:boolean;revision:number};
export type IntegrationIssue={id:string;actor:string;channel:IntegrationGrant['channel'];label:string;scopes:string[];caseIds:string[];allCases:boolean;office:boolean;origins:string[];days:number};
export const integrationInvalid=()=>new Fault(422,'INVALID_INPUT','Schnittstellenvertrag und Freigaben prüfen.');
export function integrationIssue(v:unknown):IntegrationIssue{keys(v,['id','actor','channel','label','scopes','caseIds','allCases','office','origins','days']);scheduleId(v.id);scheduleText(v.actor,200);scheduleText(v.label,200);if(!v.actor||!v.label||!integrationChannels.includes(v.channel as any)||typeof v.allCases!=='boolean'||typeof v.office!=='boolean'||!Number.isInteger(v.days)||Number(v.days)<1||Number(v.days)>90)throw integrationInvalid();for(const key of ['scopes','caseIds','origins'])if(!Array.isArray(v[key])||v[key].length>1000||new Set(v[key]).size!==v[key].length)throw integrationInvalid();if((v.scopes as unknown[]).some(x=>!integrationScopes.includes(x as any))||!(v.scopes as unknown[]).length)throw integrationInvalid();(v.caseIds as unknown[]).forEach(scheduleId);for(const origin of v.origins as string[]){if(typeof origin!=='string'||origin==='null')throw integrationInvalid();let u:URL;try{u=new URL(origin);}catch{throw integrationInvalid();}if(!['https:','chrome-extension:','moz-extension:'].includes(u.protocol)||u.username||u.password||u.search||u.hash||u.pathname!=='/'&&u.pathname!=='')throw integrationInvalid();if(origin.replace(/\/$/,'')!==u.protocol+'//'+u.host)throw integrationInvalid();}return {...structuredClone(v),id:scheduleId(v.id),caseIds:(v.caseIds as string[]).map(scheduleId),origins:(v.origins as string[]).map(s=>s.replace(/\/$/,''))} as IntegrationIssue;}
export const integrationOperations={
 'cases.list':{scope:'cases:read',write:false},'cases.read':{scope:'cases:read',write:false},
 'care.read':{scope:'cases:read',write:false},'care.change':{scope:'cases:write',write:true},
 'health.read':{scope:'cases:read',write:false},'health.change':{scope:'cases:write',write:true},
 'documentation.change':{scope:'cases:write',write:true},
 'schedule.read':{scope:'schedule:read',write:false},'schedule.change':{scope:'schedule:write',write:true},
 'finance.read':{scope:'finance:read',write:false},'finance.change':{scope:'finance:write',write:true},
 'files.read':{scope:'documents:read',write:false},'files.change':{scope:'documents:write',write:true},
 'files.reserve':{scope:'documents:write',write:true},'files.finalize':{scope:'documents:write',write:true},
 'receipt':{scope:'',write:false}
} as const;
export type IntegrationCall={operation:keyof typeof integrationOperations;input:Record<string,any>};
export function integrationCall(v:unknown):IntegrationCall{keys(v,['operation','input']);if(typeof v.operation!=='string'||!Object.hasOwn(integrationOperations,v.operation)||!v.input||typeof v.input!=='object'||Array.isArray(v.input)||JSON.stringify(v.input).length>1000000)throw integrationInvalid();return structuredClone(v) as IntegrationCall;}
export function integrationCase(grant:IntegrationGrant,id:unknown){if(id==='office'&&grant.office)return;if(typeof id!=='string'||!uuidPattern.test(id)||!grant.allCases&&!grant.caseIds.includes(id))throw new Fault(403,'WRITE_FORBIDDEN','Dieser Schnittstellenzugang ist für das Ziel nicht freigegeben.');}
