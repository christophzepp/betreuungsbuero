import {keys,scheduleText} from './scheduling.ts';
import {identityInvalid} from './identity.ts';
export const officeProfileFields=['companyName','salutation','firstName','lastName','street','postalCode','city','country','phone','mobile','email','fax','website','taxNumber','vatId'] as const;
export const letterheadFields=['heading','band','senderLine','information','footer','continuation'] as const;
export type SettingsProfile=Record<typeof officeProfileFields[number],string>;
export type Letterhead=Record<typeof letterheadFields[number],string>;
export type Theme={preference:'system'|'light'|'dark';scheduleEnabled:boolean;lightFrom:string;darkFrom:string};
export type OfficePolicy={offlineHours:number;deviceRule:'office-only'|'approved-private';backupRule:'optional'|'required';backupHours:number;retention:{backups:number|null;documentVersions:number|null;audit:number|null;offlineCopies:number|null};operatingProfile:'single-external-backup'|'enhanced';operatingEvidence:string;offlineEvidence:string;exportFields:string[]};
export const exportChoices=['officeProfile','letterhead','theme','timeZone','logo'] as const;
export const defaultTheme:Theme={preference:'system',scheduleEnabled:false,lightFrom:'07:00',darkFrom:'19:00'};
export const defaultPolicy:OfficePolicy={offlineHours:0,deviceRule:'office-only',backupRule:'optional',backupHours:24,retention:{backups:null,documentVersions:null,audit:null,offlineCopies:null},operatingProfile:'single-external-backup',operatingEvidence:'',offlineEvidence:'',exportFields:[]};
export const blankOfficeProfile=()=>Object.fromEntries(officeProfileFields.map(k=>[k,''])) as SettingsProfile;
export const blankLetterhead=()=>Object.fromEntries(letterheadFields.map(k=>[k,''])) as Letterhead;
export function timeZone(value:unknown){if(typeof value!=='string'||value.length>100)throw identityInvalid();try{new Intl.DateTimeFormat('de-DE',{timeZone:value}).format();}catch{throw identityInvalid('Gültige IANA-Zeitzone angeben.');}return value;}
export function settingsValue(kind:string,value:unknown){
 if(kind==='profile'||kind==='letterhead'){const fields=kind==='profile'?officeProfileFields:letterheadFields;keys(value,[...fields]);for(const k of fields)scheduleText(value[k],kind==='letterhead'?10000:1000);return value;}
 if(kind==='timeZone'){keys(value,['timeZone']);timeZone(value.timeZone);return value;}
 if(kind==='theme'){keys(value,['preference','scheduleEnabled','lightFrom','darkFrom']);if(!['system','light','dark'].includes(String(value.preference))||typeof value.scheduleEnabled!=='boolean'||![value.lightFrom,value.darkFrom].every(v=>typeof v==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v))||value.lightFrom===value.darkFrom)throw identityInvalid('Darstellung und unterschiedliche Umschaltzeiten prüfen.');return value;}
 if(kind==='policy'){keys(value,['offlineHours','deviceRule','backupRule','backupHours','retention','operatingProfile','operatingEvidence','offlineEvidence','exportFields']);const p=value as OfficePolicy;
  if(!Number.isInteger(p.offlineHours)||p.offlineHours<0||p.offlineHours>2160||!Number.isInteger(p.backupHours)||p.backupHours<1||p.backupHours>2160||!['office-only','approved-private'].includes(p.deviceRule)||!['optional','required'].includes(p.backupRule)||!['single-external-backup','enhanced'].includes(p.operatingProfile))throw identityInvalid('Büroregeln liegen außerhalb des Formatvertrags (maximal 90 Tage).');
  keys(p.retention,['backups','documentVersions','audit','offlineCopies']);for(const v of Object.values(p.retention))if(v!==null&&(!Number.isInteger(v)||v<1||v>36500))throw identityInvalid('Aufbewahrung leer lassen oder 1–36500 Tage angeben.');
  scheduleText(p.operatingEvidence,2000);scheduleText(p.offlineEvidence,2000);if(!Array.isArray(p.exportFields)||new Set(p.exportFields).size!==p.exportFields.length||p.exportFields.some(f=>!exportChoices.includes(f as typeof exportChoices[number])))throw identityInvalid('Exportauswahl prüfen.');return p;
 }throw identityInvalid('Unbekannter Einstellungsbereich.');
}
export type SettingsKind='profile'|'letterhead'|'timeZone'|'theme'|'policy';
export type SettingsPage={canOffline:boolean;revision:number;profile:SettingsProfile;letterhead:Letterhead;timeZone:string;theme:Theme;policy:OfficePolicy;logo:{sha256:string;mime:string;bytes:number}|null;installationId:string;environment:'production'|'demo';technicalOfflineHours:number;technicalOfflineEvidence:string};
export function effectiveTheme(theme:Theme,zone:string,now=new Date()){if(!theme.scheduleEnabled)return theme.preference;const hour=new Intl.DateTimeFormat('en-GB',{timeZone:zone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(now);const light=theme.lightFrom<theme.darkFrom?hour>=theme.lightFrom&&hour<theme.darkFrom:hour>=theme.lightFrom||hour<theme.darkFrom;return light?'light':'dark';}
