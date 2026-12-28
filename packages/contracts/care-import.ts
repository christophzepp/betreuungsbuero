import {uuidPattern,validInstant} from './values.ts';
import {careInvalid} from './care.ts';
export type CareImportMapping={version:1;sourceIdentity:string;cases:{legacyId:string;runtimeId:string;documentation:{legacyId:string;runtimeId:string}[]}[];actors:{legacyId:string;local:string|null;online:string|null}[]};
export type CareImportCase={legacyId:string;runtimeId:string;title:string;fileNumber:string;archivedAt:string|null;data:Record<string,unknown>;raw:Record<string,unknown>;documentation:{legacyId:string;runtimeId:string;data:Record<string,unknown>}[];reports:{section:string;data:Record<string,unknown>}[];grants:{actor:string;write:boolean}[]};
export type CareImportPlan={version:1;sourceIdentity:string;mappingIdentity:string;cases:CareImportCase[];managers:string[];sourceRows:{table:string;ordinal:number;values:Record<string,unknown>}[]};
const exact=(v:unknown,keys:string)=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===keys;
const id=(v:unknown)=>typeof v==='string'&&v.length>0&&v.length<=500&&!v.includes('\0');
export function parseCareImportMapping(v:unknown):CareImportMapping{
 if(!exact(v,'actors,cases,sourceIdentity,version'))throw careInvalid('Die Übernahmezuordnung hat ein unbekanntes Format.');const m=v as CareImportMapping;
 if(m.version!==1||!/^[a-f0-9]{64}$/.test(m.sourceIdentity)||!Array.isArray(m.cases)||!m.cases.length||m.cases.length>10000||!Array.isArray(m.actors)||m.actors.length>10000)throw careInvalid();
 const cases=new Set<string>(),runtime=new Set<string>(),users=new Set<string>(),actors=new Set<string>();
 for(const c of m.cases){if(!exact(c,'documentation,legacyId,runtimeId')||!id(c.legacyId)||cases.has(c.legacyId)||!uuidPattern.test(c.runtimeId)||c.runtimeId!==c.runtimeId.toLowerCase()||runtime.has(c.runtimeId)||!Array.isArray(c.documentation)||c.documentation.length>100000)throw careInvalid('Fallzuordnungen müssen vollständig und eindeutig sein.');cases.add(c.legacyId);runtime.add(c.runtimeId);const old=new Set<string>(),next=new Set<string>();
  for(const d of c.documentation){if(!exact(d,'legacyId,runtimeId')||!id(d.legacyId)||old.has(d.legacyId)||!uuidPattern.test(d.runtimeId)||d.runtimeId!==d.runtimeId.toLowerCase()||next.has(d.runtimeId))throw careInvalid('Dokumentationszuordnungen müssen eindeutig sein.');old.add(d.legacyId);next.add(d.runtimeId);}
 }
 for(const a of m.actors){if(!exact(a,'legacyId,local,online')||!id(a.legacyId)||users.has(a.legacyId))throw careInvalid();users.add(a.legacyId);for(const actor of [a.local,a.online])if(actor!==null){if(!id(actor)||actors.has(actor))throw careInvalid('Lokale und Online-Identitäten müssen getrennt und eindeutig zugeordnet sein.');actors.add(actor);}}
 return structuredClone(m);
}
export function sqliteArchiveInstant(value:unknown):string|null{
 if(value===null||value===undefined||value==='')return null;
 if(typeof value==='string'&&validInstant(value))return value;
 // v0.7 cases/routes.js writes archived_at with SQLite datetime('now'), explicitly UTC.
 if(typeof value==='string'&&/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value)){const iso=value.replace(' ','T')+'.000Z';if(validInstant(iso))return iso;}
 throw careInvalid('Der ursprüngliche Archivzeitpunkt ist nicht eindeutig lesbar.');
}
