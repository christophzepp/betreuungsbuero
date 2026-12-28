import {Fault} from './errors.ts';
import {officeProfileFields,letterheadFields,timeZone} from './settings.ts';
const profileLabels=['Büroname','Anrede','Vorname','Nachname','Straße','Postleitzahl','Ort','Land','Telefon','Mobil','E-Mail','Fax','Website','Steuernummer','Umsatzsteuer-ID'];
const letterLabels=['Überschrift','Kopfband','Absenderzeile','Informationsblock','Fußzeile','Fortsetzungsseite'];
export const portableSettingsChoices:[string,string][]=[
 ...officeProfileFields.map((f,i)=>['officeProfile.'+f,'Büroprofil: '+profileLabels[i]] as [string,string]),
 ...letterheadFields.map((f,i)=>['letterhead.'+f,'Briefkopf: '+letterLabels[i]] as [string,string]),
 ['theme.preference','Darstellung: Farbschema'],['theme.scheduleEnabled','Darstellung: Zeitsteuerung'],['theme.lightFrom','Darstellung: Hell ab'],['theme.darkFrom','Darstellung: Dunkel ab'],['timeZone','Zeitzone'],['logo','Bürologo'],
];
export type PortableSettings={schemaVersion:2;kind:'portable-settings';fields:string[];values:Record<string,unknown>};
const invalid=()=>new Fault(422,'INVALID_INPUT','Die Einstellungsdatei enthält ungültige oder nicht freigegebene Felder.');
export function portableLogoBytes(logo:{mime:string;data:string}){
 const b=Uint8Array.from(atob(logo.data),c=>c.charCodeAt(0)),v=new DataView(b.buffer);let w=0,h=0;
 if(b.length>1048576)throw invalid();
 if(logo.mime==='image/png'&&b.length>=33&&[137,80,78,71,13,10,26,10].every((x,i)=>b[i]===x)&&String.fromCharCode(...b.subarray(12,16))==='IHDR'){w=v.getUint32(16);h=v.getUint32(20);}
 else if(logo.mime==='image/jpeg'&&b.length>=4&&b[0]===255&&b[1]===216){let i=2;while(i+4<=b.length){if(b[i++]!==255)throw invalid();const marker=b[i++];if(marker===217||marker===218)break;const n=v.getUint16(i);if(n<2||i+n>b.length)throw invalid();if([192,193,194].includes(marker)){if(n<8)throw invalid();h=v.getUint16(i+3);w=v.getUint16(i+5);break;}i+=n;}}
 if(w<1||h<1||w>4096||h>4096)throw invalid();return b;
}
export function parsePortableSettings(input:unknown):PortableSettings {
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).sort().join(',')!=='fields,kind,schemaVersion,values')throw invalid();
 const p=input as PortableSettings;
 if(p.schemaVersion!==2||p.kind!=='portable-settings'||!Array.isArray(p.fields)||p.fields.length>portableSettingsChoices.length||new Set(p.fields).size!==p.fields.length||p.fields.some(k=>!portableSettingsChoices.some(([key])=>key===k))||!p.values||typeof p.values!=='object'||Array.isArray(p.values)||Object.keys(p.values).sort().join(',')!==[...p.fields].sort().join(','))throw invalid();
 for(const key of p.fields){const value=p.values[key];
  if(key.startsWith('officeProfile.')||key.startsWith('letterhead.')){if(typeof value!=='string'||value.length>(key.startsWith('letterhead.')?10000:1000)||value.includes('\0'))throw invalid();}
  else if(key==='theme.preference'){if(typeof value!=='string'||!['light','dark','system'].includes(value))throw invalid();}
  else if(key==='theme.scheduleEnabled'){if(typeof value!=='boolean')throw invalid();}
  else if(key==='theme.lightFrom'||key==='theme.darkFrom'){if(typeof value!=='string'||!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value))throw invalid();}
  else if(key==='timeZone')timeZone(value);
  else if(key==='logo'&&value!==null){const v=value as {mime:string;sha256:string;data:string};if(!v||typeof v!=='object'||Object.keys(v).sort().join(',')!=='data,mime,sha256'||!['image/png','image/jpeg'].includes(v.mime)||!/^([a-f0-9]{64})$/.test(v.sha256)||typeof v.data!=='string'||v.data.length>1398104||!v.data.length||!/^([A-Za-z0-9+/]{4})*([A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(v.data))throw invalid();}
 }
 if(typeof p.values['theme.lightFrom']==='string'&&p.values['theme.lightFrom']===p.values['theme.darkFrom'])throw invalid();
 return p;
}
