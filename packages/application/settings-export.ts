import {Fault} from '@betreuungsbuero/contracts';
import {identityId} from '@betreuungsbuero/contracts/identity';
import {portableSettingsChoices,parsePortableSettings} from '@betreuungsbuero/contracts/portable-settings';
import type {SettingsPage} from '@betreuungsbuero/contracts/settings';
type Source={read(actor:string):Promise<SettingsPage>;logo(actor:string):Promise<{mime:string;sha256:string;data:string}|null>};
export async function selectedSettings(repo:Source,actor:string,fields:string[]){
 identityId(actor);const before=await repo.read(actor);
 if(!Array.isArray(fields)||new Set(fields).size!==fields.length||fields.some(f=>!portableSettingsChoices.some(([k])=>k===f)||!before.policy.exportFields.includes(f.split('.')[0])))throw new Fault(403,'WRITE_FORBIDDEN','Diese Einstellungsfelder sind nicht für den Export freigegeben.');
 const logo=fields.includes('logo')?await repo.logo(actor):null,values:Record<string,unknown>={};
 for(const field of fields){const [group,key]=field.split('.');values[field]=group==='logo'?logo:group==='timeZone'?before.timeZone:group==='officeProfile'?before.profile[key as keyof typeof before.profile]:group==='letterhead'?before.letterhead[key as keyof typeof before.letterhead]:before.theme[key as keyof typeof before.theme];}
 const result=parsePortableSettings({schemaVersion:2,kind:'portable-settings',fields:[...fields],values});
 const after=await repo.read(actor),currentLogo=fields.includes('logo')?await repo.logo(actor):null;
 if(JSON.stringify(before)!==JSON.stringify(after)||JSON.stringify(logo)!==JSON.stringify(currentLogo))throw new Fault(409,'RESULT_UNCONFIRMED','Einstellungen oder Exportfreigabe haben sich geändert. Bitte die Auswahl erneut prüfen.');
 return result;
}
