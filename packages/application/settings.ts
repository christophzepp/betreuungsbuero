import type {IdentityHistoryReader} from './identity-history.ts';
import {settingsWorkbookOutput} from './identity-workbook.ts';import type {IdentityWorkbook} from '@betreuungsbuero/contracts/identity-workbook';
import {selectedSettings} from './settings-export.ts';
import {Fault} from '@betreuungsbuero/contracts';
import {keys,scheduleId} from '@betreuungsbuero/contracts/scheduling';
import {identityId,type IdentityReceipt} from '@betreuungsbuero/contracts/identity';
import {settingsValue,exportChoices,type SettingsPage,type SettingsKind} from '@betreuungsbuero/contracts/settings';
export interface SettingsRepository extends IdentityHistoryReader{read(actor:string):Promise<SettingsPage>;change(actor:string,command:Record<string,unknown>):Promise<IdentityReceipt>;logo(actor:string):Promise<{mime:string;sha256:string;data:string}|null>;}
export function settings(repo:SettingsRepository,logoValue:(mime:string,data:string)=>{mime:string;data:string;sha256:string},renderWorkbook?:(m:IdentityWorkbook)=>Promise<Uint8Array>){
 return {async originalWorkbook(actor:string,groups:unknown,includeHistory=false){if(!renderWorkbook)throw new Fault(503,'SECRET_UNAVAILABLE','Die Arbeitsmappenausgabe ist nicht eingerichtet.');return settingsWorkbookOutput({read:a=>repo.read(identityId(a)),exportSelected:(a,f)=>selectedSettings(repo,a,f),fieldHistory:repo.fieldHistory},actor,groups,renderWorkbook,includeHistory);},exportSelected:(actor:string,fields:string[])=>selectedSettings(repo,actor,fields),read:(a:string)=>repo.read(identityId(a)),logo:(a:string)=>repo.logo(identityId(a)),
  async change(actor:string,input:unknown){keys(input,['scope','kind','value','mutationId','expectedRevision']);identityId(input.scope);scheduleId(input.mutationId);if(!Number.isSafeInteger(input.expectedRevision)||Number(input.expectedRevision)<1)throw new Fault(422,'INVALID_INPUT','Revisionsnummer prüfen.');let value=input.value;
   if(input.kind==='logo'){if(value!==null){keys(value,['mime','data']);if(typeof value.mime!=='string'||typeof value.data!=='string')throw new Fault(422,'INVALID_INPUT','Logo prüfen.');value=logoValue(value.mime,value.data);}}else value=settingsValue(String(input.kind),value);
   return repo.change(identityId(actor),{...input,value});
  },
  async export(actor:string,fields:string[]){const p=await repo.read(identityId(actor));if(!Array.isArray(fields)||new Set(fields).size!==fields.length||fields.some(f=>!exportChoices.includes(f as typeof exportChoices[number])||!p.policy.exportFields.includes(f)))throw new Fault(403,'WRITE_FORBIDDEN','Diese Felder sind nicht für den Export freigegeben.');const values:Record<string,unknown>={};for(const f of fields)values[f]=f==='logo'?await repo.logo(actor):f==='officeProfile'?p.profile:p[f as 'theme'|'timeZone'|'letterhead'];return {schemaVersion:1,kind:'office-settings',fields:[...fields],values};},
  async offline(actor:string,device:{approved:boolean;type:string}|null){const p=await repo.read(actor),hours=Math.min(p.policy.offlineHours,p.technicalOfflineHours),allowed=p.canOffline&&hours>0&&!!device?.approved&&(device.type==='office'||p.policy.deviceRule==='approved-private');return {grantedUntil:new Date(Date.now()+(allowed?hours:0)*3600000).toISOString(),allowed,hours:allowed?hours:0,revision:p.revision,reason:!p.canOffline?'Außendienstrecht fehlt':!device?.approved?'Gerätefreigabe ausstehend':hours===0?'Keine geprüfte Offlinefrist eingerichtet':!allowed?'Privatgerät nach Büroregel gesperrt':'Freigegeben',policy:p.policy,technicalOfflineHours:p.technicalOfflineHours,technicalOfflineEvidence:p.technicalOfflineEvidence};},
 };
}
export type Settings=ReturnType<typeof settings>;
